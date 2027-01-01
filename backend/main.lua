local logger     = require("logger")
local millennium = require("millennium")
local http       = require("http")
local cjson      = require("json") -- for encode only; see "Reading JSON"
local fs         = require("fs")
local utils      = require("utils")

local VERSION = "4.0.0" -- keep in step with plugin.json and installer/setup.iss
local REPO = "Ab0Majed/steam-sar-price"

-- Reading JSON -------------------------------------------------------------------------------------
-- In Millennium's Windows runtime an error raised by Lua or by a native module (bad JSON included)
-- ends the whole plugin process, pcall or not. So this file never relies on pcall: text that may be
-- wrong is read here, where wrong text gives nil, and every value is checked before it is used.

local ESCAPES = { ['"'] = '"', ["\\"] = "\\", ["/"] = "/", b = "\b", f = "\f", n = "\n", r = "\r", t = "\t" }

local function utf8_char(c)
    if c < 0x80 then return string.char(c) end
    if c < 0x800 then return string.char(0xC0 + math.floor(c / 0x40), 0x80 + c % 0x40) end
    if c < 0x10000 then
        return string.char(0xE0 + math.floor(c / 0x1000), 0x80 + math.floor(c / 0x40) % 0x40, 0x80 + c % 0x40)
    end
    return string.char(0xF0 + math.floor(c / 0x40000), 0x80 + math.floor(c / 0x1000) % 0x40,
        0x80 + math.floor(c / 0x40) % 0x40, 0x80 + c % 0x40)
end

-- `at` is just after the opening quote. Returns the string and the position after the closing one.
local function read_string(s, at)
    local out = {}
    while true do
        local stop = s:find('["\\]', at)
        if not stop then return nil end
        out[#out + 1] = s:sub(at, stop - 1)
        if s:sub(stop, stop) == '"' then return table.concat(out), stop + 1 end
        local e = s:sub(stop + 1, stop + 1)
        at = stop + 2
        if e == "u" then
            local hex = s:match("^%x%x%x%x", at)
            if not hex then return nil end
            local code = tonumber(hex, 16)
            at = at + 4
            if code >= 0xD800 and code <= 0xDBFF then -- first half of a pair
                local low = s:match("^\\u([dD][c-fC-F]%x%x)", at)
                if low then
                    code = 0x10000 + (code - 0xD800) * 0x400 + tonumber(low, 16) - 0xDC00
                    at = at + 6
                end
            end
            if code >= 0xD800 and code <= 0xDFFF then code = 0xFFFD end
            out[#out + 1] = utf8_char(code)
        elseif ESCAPES[e] then
            out[#out + 1] = ESCAPES[e]
        else
            return nil
        end
    end
end

-- Returns the value and the position after it, or nil and nil. JSON's null comes back as false.
local function read_value(s, at, depth)
    at = s:find("[^ \t\r\n]", at)
    if not at or depth > 60 then return nil end
    local c = s:sub(at, at)
    if c == '"' then return read_string(s, at + 1) end
    if c == "{" or c == "[" then
        local out, close, n = {}, c == "{" and "}" or "]", 0
        at = s:find("[^ \t\r\n]", at + 1)
        if not at then return nil end
        if s:sub(at, at) == close then return out, at + 1 end
        while true do
            local key
            if c == "{" then
                at = s:find("[^ \t\r\n]", at)
                if not at or s:sub(at, at) ~= '"' then return nil end
                key, at = read_string(s, at + 1)
                at = at and s:match("^[ \t\r\n]*:()", at)
                if not at then return nil end
            else
                n = n + 1
                key = n
            end
            local value
            value, at = read_value(s, at, depth + 1)
            if not at then return nil end
            out[key] = value
            local mark, after = s:match("^[ \t\r\n]*([,%]}])()", at)
            if mark == close then return out, after end
            if mark ~= "," then return nil end
            at = after
        end
    end
    if s:sub(at, at + 3) == "true" then return true, at + 4 end
    if s:sub(at, at + 4) == "false" then return false, at + 5 end
    if s:sub(at, at + 3) == "null" then return false, at + 4 end
    local digits = s:match("^%-?%d+%.?%d*[eE]?[+-]?%d*", at)
    local number = digits and tonumber(digits)
    if not number or number ~= number or number >= 1e300 or number <= -1e300 then return nil end
    return number, at + #digits
end

--- The table in this JSON text, or nil when it is anything else.
local function decode(text)
    if type(text) ~= "string" then return nil end
    local value, after = read_value(text, 1, 0)
    if type(value) ~= "table" or not after or text:find("[^ \t\r\n]", after) then return nil end
    return value
end

local function table_or(value, other)
    if type(value) == "table" then return value end
    return other
end

--- At most `max` bytes, never ending in the middle of a letter.
local function shorten(s, max)
    if #s <= max then return s end
    while max > 0 and s:byte(max + 1) >= 0x80 and s:byte(max + 1) < 0xC0 do max = max - 1 end
    return s:sub(1, max)
end

-- Keep exactly one return value. A missing setting can return nothing or
-- nil plus an error, which must never become tonumber's optional base.
local function numericSetting(key, minValue, maxValue)
    local raw = millennium.config.get(key)
    if type(raw) ~= "string" and type(raw) ~= "number" then return nil end
    local n = tonumber(raw)
    if n and n >= minValue and n <= maxValue and n % 1 == 0 then return n end
    return nil
end

local MAX_AGE = 6 * 60 * 60 -- refresh rates every 6 hours

-- Both sources give "how many X is 1 SAR". No key and no account data is sent.
local SOURCES = {
    { url = "https://open.er-api.com/v6/latest/SAR",
      pick = function(d) return d.rates end },
    { url = "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/sar.json",
      pick = function(d) return d.sar end },
}

local cached = nil -- JSON string
local cached_at = 0

local function fetch(source)
    local res, err = http.get(source.url, { timeout = 8 })
    if not res or res.status ~= 200 then
        return nil, err or (res and "HTTP " .. tostring(res.status))
    end
    local data = decode(res.body)
    local table_ = data and source.pick(data)
    if type(table_) ~= "table" then return nil, "unexpected response" end

    local rates = {}
    for code, v in pairs(table_) do
        if type(code) == "string" and #code == 3 and type(v) == "number" and v > 1e-12 and v < 1e12 then rates[code:upper()] = v end
    end
    if not rates.INR then return nil, "INR missing" end
    return rates
end

---@ffi
--- Units of each currency per 1 SAR, as JSON: {"at":unix,"rates":{"INR":..}}. Empty string when unavailable.
---@return string
function getRates()
    local now = os.time()
    if not cached then
        cached = millennium.config.get("rates_v2")
        cached_at = numericSetting("rates_v2_at", 0, now) or 0
        if type(cached) ~= "string" then cached, cached_at = nil, 0 end
    end
    if cached and now - cached_at < MAX_AGE then return cached end

    for _, source in ipairs(SOURCES) do
        local rates, err = fetch(source)
        if rates then
            cached, cached_at = cjson.encode({ at = now, rates = rates }), now
            millennium.config.set("rates_v2", cached)
            millennium.config.set("rates_v2_at", now)
            return cached
        end
        logger:warn("rate source failed: " .. source.url .. " - " .. tostring(err))
    end
    return cached or ""
end

---@ffi
---@return string
function getSettings()
    local region, to = millennium.config.get("region"), millennium.config.get("to")
    if type(region) ~= "string" or type(to) ~= "string" then return "{}" end
    return cjson.encode({ region = region, to = to, hide = millennium.config.get("hide") == true,
        only = millennium.config.get("only") == true, cartPair = millennium.config.get("cartPair") == true })
end

---@ffi
--- Arguments arrive in alphabetical order of their names.
---@param cartPair boolean
---@param hide boolean
---@param only boolean
---@param region string
---@param to string
---@return boolean
function saveSettings(cartPair, hide, only, region, to)
    if type(region) ~= "string" or #region > 100 or type(to) ~= "string" or not to:match("^%u%u%u$") then return false end
    millennium.config.set("region", region)
    millennium.config.set("to", to)
    millennium.config.set("hide", hide == true)
    millennium.config.set("only", only == true)
    millennium.config.set("cartPair", cartPair == true)
    return true
end

local club = { url = "https://gcrlioqkhlbhbnsceqiu.supabase.co", key = "sb_publishable_gZkvtV7YKHtDW_ypYk0RNw_WzvbLMrS" }
-- Local bridge between Steam desktop and store. No lender data goes to Supabase.
local desk={pending={}, ready={}, seq=0, notices={}}
local function sweepDesk()
    local now=os.time()
    for key,v in pairs(desk.ready) do if now>v.untilAt then desk.ready[key]=nil end end
    for i=#desk.pending,1,-1 do if now>desk.pending[i].untilAt then table.remove(desk.pending,i) end end
end
---@ffi
---@param data string
---@return string
function sarDesktop(data)
    local p=decode(data)
    if not p then return "{}" end
    if p.op=="notify" then
        if type(p.enabled)=="boolean" then
            millennium.config.set("sarLibraryAlerts",p.enabled)
            if not p.enabled then desk.notices={} end
        end
        return cjson.encode({enabled=millennium.config.get("sarLibraryAlerts")==true})
    end
    if p.op=="theme" then return millennium.config.get("sarAppearance") or "{}" end
    if p.op=="save" and type(p.value)=="string" and #p.value<700 and decode(p.value) then
        millennium.config.set("sarAppearance",p.value)
        return '{"ok":true}'
    end
    sweepDesk()
    if p.op=="tick" then
        local job=table.remove(desk.pending,1)
        return cjson.encode({job=job,theme=millennium.config.get("sarAppearance") or "{}"})
    end
    if p.op=="return" and type(p.key)=="string" and type(p.value)=="string" and #p.value<500000 then
        if desk.ready[p.key] then desk.ready[p.key].value=p.value end
    elseif p.op=="read" then
        local v=desk.ready[p.key]
        if v and v.value then desk.ready[p.key]=nil;return v.value end
    elseif p.op=="query" and type(p.app)=="string" and p.app:match("^%d+$") and #p.app<=10 and #desk.pending<8 then
        desk.seq=desk.seq+1
        local key=tostring(desk.seq)
        local choice=type(p.choice)=="string" and #p.choice<80 and p.choice or nil
        desk.ready[key]={untilAt=os.time()+25}
        desk.pending[#desk.pending+1]={app=p.app,choice=choice,key=key,untilAt=os.time()+15}
        return cjson.encode({key=key})
    end
    return "{}"
end

local family = nil -- JSON string from the Steam client's library: {"total":n,"apps":{"appid":"owner"}}

---@ffi
---@param data string
---@return boolean
function setFamily(data)
    local list = decode(data)
    if not list or type(list.apps) ~= "table" then return false end
    local count = 0
    for _ in pairs(list.apps) do count = count + 1 end
    logger:info(string.format("family list: %d shared games out of %d in the library", count, tonumber(list.total) or 0))
    local account=type(list.account)=="string" and list.account:match("^%d+$") or nil
    if club.account~=account then club.next=0;desk.notices={} end
    local old=decode(family or millennium.config.get("family"))
    if account and old and old.account==account and type(old.apps)=="table" and type(list.titles)=="table"
        and millennium.config.get("sarLibraryAlerts")==true then
        local first,n=nil,0
        for id,title in pairs(list.titles) do
            if type(id)=="string" and id:match("^%d+$") and type(title)=="string" and old.apps[id]==nil then
                n=n+1
                if not first then first={id=id,name=title,club="لعبة جديدة في الفاملي",to="SAR"} end
            end
        end
        if first then
            if n>1 then first.club="ألعاب جديدة في الفاملي · "..n end
            desk.notices[1]=first
        end
    end
    club.steam=type(list.steam)=="table" and list.steam or nil
    club.account,club.library=account,list.apps
    family = data
    millennium.config.set("family", data) -- so badges show at once after the next start
    return true
end

---@ffi
---@return string
function getFamily()
    if not family then
        local saved = millennium.config.get("family")
        if type(saved) == "string" then family = saved end
    end
    return family or ""
end

-- The exchange rates as a table, empty when there are none right now.
local function rates_table()
    local saved = decode(getRates())
    local rates = {}
    for code, v in pairs(table_or(saved and saved.rates, {})) do
        if type(v) == "number" and v > 0 then rates[code] = v end
    end
    return rates
end

-- appdetails answer for these games: { [appid] = { price_overview or false } }, or nil when it failed.
-- While a request is on its way Millennium may run other functions of this file, so anything read
-- before calling this must be looked up again afterwards.
local function fetch_prices(cc, ids)
    local res = http.get("https://store.steampowered.com/api/appdetails?filters=price_overview&cc=" .. cc .. "&appids=" .. table.concat(ids, ","), { timeout = 10 })
    local data = res and res.status == 200 and decode(res.body)
    if not data then return nil end
    local out = {}
    for _, id in ipairs(ids) do
        local app = data[id]
        if type(app) == "table" then
            local info = table_or(table_or(app.data, {}).price_overview, nil)
            if info and type(info.final) == "number" and type(info.currency) == "string" then
                out[id] = { off = type(info.discount_percent) == "number" and info.discount_percent or 0, final = info.final, currency = info.currency }
            else
                out[id] = false -- free, or not sold here
            end
        end
    end
    return out
end

local function convert(info, to, rates)
    if not rates[info.currency] or not rates[to] then return nil end
    return info.final / 100 / rates[info.currency] * rates[to]
end

local function readURL(url)
    local res = http.get(url, {timeout=8})
    if res and res.status == 200 and type(res.body) == "string" then return res.body end
end

local function historyLow(id, cc, currency, key)
    local base = "https://api.isthereanydeal.com/games/"
    local lookup = decode(readURL(base .. "lookup/v1?appid=" .. id .. "&key=" .. key))
    local gid = lookup and table_or(lookup.game, {}).id
    if type(gid) ~= "string" or not gid:match("^[%x%-]+$") then return end
    local rows = decode(readURL(base .. "history/v2?id=" .. gid .. "&country=" .. cc:upper()
        .. "&shops=61&since=2003-09-12T00%3A00%3A00Z&key=" .. key))
    local low, high
    for _, row in ipairs(rows or {}) do
        if type(row) == "table" and table_or(row.shop, {}).id == 61 then
            local p = table_or(table_or(row.deal, {}).price, {})
            if p.currency == currency and type(p.amount) == "number" and p.amount >= 0 and p.amount <= 1e10 then
                local cents = math.floor(p.amount * 100 + 0.5)
                if not low or cents < low then low = cents end
                if not high or cents > high then high = cents end
            end
        end
    end
    return low, high
end

local function validKey(key)
    return type(key) == "string" and #key <= 128 and key:match("^[%w_%-]+$")
end

---@ffi
---@return boolean
function hasHistoryKey()
    return not not validKey(millennium.config.get("itadKey"))
end

---@ffi
---@param key string
---@return boolean
function setHistoryKey(key)
    if key ~= "" and not validKey(key) then return false end
    millennium.config.set("itadKey", key)
    return true
end

-- The public price repository only supplies data. Plugin code always comes from REPO.
local PRICE_REPO = "Ab0Majed/steam-sar-data"
local regionCurrencies = {["in"]="INR", ["sa"]="SAR", ["ae"]="AED", ["kw"]="KWD", ["qa"]="QAR", ["tr"]="USD", ["ar"]="USD", ["eg"]="USD", ["us"]="USD", ["de"]="EUR", ["gb"]="GBP", ["ua"]="UAH", ["kz"]="KZT", ["ru"]="RUB", ["br"]="BRL", ["cn"]="CNY", ["jp"]="JPY", ["kr"]="KRW", ["id"]="IDR", ["my"]="MYR", ["ph"]="PHP", ["sg"]="SGD", ["th"]="THB", ["vn"]="VND", ["hk"]="HKD", ["tw"]="TWD", ["pl"]="PLN", ["ch"]="CHF", ["no"]="NOK", ["ca"]="CAD", ["au"]="AUD", ["nz"]="NZD", ["mx"]="MXN", ["cl"]="CLP", ["co"]="COP", ["pe"]="PEN", ["uy"]="UYU", ["cr"]="CRC", ["za"]="ZAR"}
local function trackerBase(host,cc)
    if type(host)=="string" and #host<=130 and host:match("^[%w%-]+/[%w_%.%-]+$") and not host:match("/%.") then
        return "https://raw.githubusercontent.com/" .. host .. "/main/" .. ((not cc or cc=="in") and "india" or cc) .. "/v1/"
    end
    if host == "127.0.0.1:8765"  then return "http://" .. host end
    if type(host) == "string" and #host <= 76 and host:match("^[a-z0-9][a-z0-9%-]*%.onrender%.com$") then
        return "https://" .. host
    end
end

---@ffi
---@return string
function getTrackerHost()
    if millennium.config.get("trackerDisabled") == true then return "" end
    local host = millennium.config.get("trackerHost")
    return trackerBase(host) and host or PRICE_REPO
end

local sharedCache = {}
---@ffi
---@param host string
---@return boolean
function setTrackerHost(host)
    if host ~= "" and not trackerBase(host) then return false end
    millennium.config.set("trackerHost",host)
    millennium.config.set("trackerDisabled",host == "")
    sharedCache = {}
    return true
end

local function sharedPrice(id,cc,currency)
    local cacheKey=cc.."_"..currency.."_"..id
    local base = trackerBase(getTrackerHost(),cc)
    if not base then return end
    local t = os.time()
    local cached = sharedCache[cacheKey]
    if cached and cached.expires > t then return cached.value end
    local github = base:find("https://raw.githubusercontent.com/",1,true)==1
    local endpoint = github and (base .. tostring(tonumber(id)%256) .. ".json") or (base .. "/api/" .. cc .. "/" .. id)
    local res = http.get(endpoint,{timeout=4})
    if base ~= trackerBase(getTrackerHost(),cc) then return end
    local data = res and res.status == 200 and decode(res.body)
    if github and data then
        local row = table_or(data[id],{})
        data = {id=id,cc=cc,currency=currency,low=row[1],first_seen=row[2],low_at=row[3]}
    end
    local value
    if data and tostring(data.id)==id and data.cc==cc and data.currency==currency
        and type(data.low)=="number" and data.low>0 and data.low<1e12
        and type(data.first_seen)=="number" and type(data.low_at)=="number"
        and data.first_seen>0 and data.first_seen<=data.low_at and data.low_at<=t+3600 then
        value = {low=data.low, since=data.first_seen, at=data.low_at}
    end
    local fresh = value ~= nil
    if getTrackerHost() == PRICE_REPO then
        local k = cc=="in" and ("india_v1_" .. id) or ("regional_v1_" .. cacheKey)
        if fresh then
            millennium.config.set(k,cjson.encode(value))
        elseif not data then
            local saved = decode(millennium.config.get(k))
            if saved and type(saved.low)=="number" and saved.low>0 and saved.low<1e12
                and type(saved.since)=="number" and type(saved.at)=="number"
                and saved.since>0 and saved.since<=saved.at and saved.at<=t+3600 then
                saved.stale=true
                value=saved
            end
        end
    end
    sharedCache[cacheKey] = {value=value,expires=t+(fresh and 1800 or 120)}
    return value
end


-- Only record prices supplied by the open store page. Keep regions separate
-- even when two countries use the same currency.
---@ffi
---@param data string
---@return string
function priceHistory(data)
    local p = decode(data)
    if not p or type(p.id) ~= "string" or #p.id > 10 or not p.id:match("^%d+$")
        or type(p.cc) ~= "string" or not p.cc:match("^%l%l$")
        or type(p.currency) ~= "string" or not p.currency:match("^%u%u%u$")
        or type(p.final) ~= "number" or p.final <= 0 or p.final > 1e12 or p.final % 1 ~= 0 then return "" end
    local name = "low_" .. p.cc .. "_" .. p.currency .. "_" .. p.id
    local prev = numericSetting(name, 1, 1e12)
    -- The old minimum is also a real observation. A second timestamp alone
    -- proves nothing about a price drop. Never count a crossed-out list price.
    local highKey = "high_" .. p.cc .. "_" .. p.currency .. "_" .. p.id
    local priorHigh = numericSetting(highKey, 1, 1e12)
    local high = math.max(priorHigh or 0, prev or 0, p.final)
    if high ~= priorHigh then millennium.config.set(highKey, high) end
    local low = math.min(prev or p.final, p.final)
    if low ~= prev then millennium.config.set(name, low) end
    local manualKey = "manual_" .. name
    if p.manual ~= nil then
        if type(p.manual) ~= "number" or p.manual < -1 or p.manual > 1e12 or p.manual%1 ~= 0 then return "" end
        millennium.config.set(manualKey, p.manual)
    end
    local manual = numericSetting(manualKey, 0, 1e12)
    local out = {low=low, first=not prev, high=high}
    if manual and manual >= 0 then
        out.manual = manual
        out.low = math.min(low, manual)
    end
    if regionCurrencies[p.cc] == p.currency and getTrackerHost() ~= "" then
        out.shared = sharedPrice(p.id,p.cc,p.currency)
        if out.shared then
            out.low = math.min(out.low,out.shared.low)
            out.high = math.max(out.high,out.shared.low)
        else
            out.sharedMissing = true
        end
    end
    local key = millennium.config.get("itadKey")
    if validKey(key) then
        local historical, highest = historyLow(p.id, p.cc, p.currency, key)
        if historical then
            out.low = math.min(out.low, historical)
            out.high = math.max(out.high, highest)
            out.itad = historical
            out.history = true
        else
            out.unavailable = true
        end
    end
    return cjson.encode(out)
end

-- Price alerts -------------------------------------------------------------------------------------
-- alerts[appid] = { name, to, cc, hit, price, off, pct | target }
--   pct:    warn when Steam's discount is at least this many percent
--   target: warn when the price in currency `to` is at most this
-- `hit` stops the same alert from repeating; it is cleared once the offer ends.

local CHECK_EVERY = 30 * 60
local RETRY_AFTER = 5 * 60
local alerts = nil
local next_check = 0
local queue = {} -- notifications waiting for the Steam client to show them

local function clubError(code) return cjson.encode({error=code}) end
local function clubConfig()
    if not club.account then return nil end
    local saved=decode(millennium.config.get("club_"..club.account)) or {}
    if saved.automatic then
        local roster=club.steam and (club.steam.group..":"..table.concat(club.steam.roster,","))
        if roster~=saved.roster then saved.roster=roster;saved.seen=nil;saved.prices=nil end
    end
    return saved
end
local function clubSave(s)
    millennium.config.set("club_"..club.account,cjson.encode(s))
end
local function clubCall(s,p)
    if club.url=="" or club.key=="" then return nil,"setup" end
    if not s.token and p.op~="connect" and p.op~="join" and p.op~="create" then return nil,"session" end
    local method="sar_family_v1"
    if s.automatic then
        if not club.steam and p.op~="leave" then return nil,"roster" end
        method="sar_family_auto"
        p.account=club.account
        if club.steam then
            p.group,p.roster,p.name=club.steam.group,club.steam.roster,club.steam.name
        end
    end
    p.token=s.token
    -- Millennium 3.10.0's post wrapper leaves the payload in slot 2.
    -- Call request directly so method, data and headers all reach the HTTP host.
    local response=http.request(club.url.."/rest/v1/rpc/"..method,{
        method="POST",data=cjson.encode({p=p}),timeout=15,follow_redirects=false,
        headers={apikey=club.key,["Content-Type"]="application/json",Accept="application/json"}
    })
    if not response or response.status~=200 then
        local status=tonumber(response and response.status) or 0
        logger:warn("Family RPC failed (HTTP "..tostring(status)..")")
        return nil,"http"..tostring(status)
    end
    local board=decode(response.body)
    if not board or board.error then return nil,(board and board.error) or "response" end
    if not board.left and (not board.me or type(board.games)~="table") then return nil,"response" end
    return board
end

local function clubSync(s,p,background)
    local account,steam=club.account,club.steam
    local board,err=clubCall(s,p)
    if account~=club.account or (s.automatic and steam~=club.steam) then return clubError("loading") end
    if err then
        if err=="session" then
            if s.automatic then clubSave(decode(millennium.config.get("sarManual_"..account)) or {}) else clubSave({}) end
        end
        return clubError(err)
    end
    if board.left then
        if s.automatic then clubSave(decode(millennium.config.get("sarManual_"..account)) or {})
        else clubSave({}) end
        return '{"left":true}' end
    if board.token then
        s.token=board.token
        board.token=nil
        s.enabled=true
        clubSave(s)
    end
    local seen,ids,finished,active={}, {},nil,{}
    local live=club.library or {}
    for _,game in ipairs(board.games) do
        local id=game.app
        if type(id)=="string" and id:match("^%d+$") and not game.completed then
            if live[id]~=nil and not finished then finished=id end
            ids[#ids+1]=id
            for _,v in ipairs(game.votes) do
                local k=id..":"..v.id
                seen[k]=v.at
                if v.id~=board.me and s.seen and s.seen[k]~=v.at then
                    queue[#queue+1]={id=id,name=game.title,club=v.name.." يبيها للفاملي",to=s.to}
                end
            end
        end
    end
    for _,id in ipairs(ids) do active[id]=true end
    for id in pairs(s.prices or {}) do if not active[id] then s.prices[id]=nil end end
    s.seen=seen
    if background and finished then
        local updated=clubCall(s,{op="done",app=finished,scope=board.scope})
        if updated then board=updated end
    end
    if #ids>0 and s.cc and (os.time()>=(s.nextPrice or 0) or p.op=="vote") then
        local prices=fetch_prices(s.cc,ids)
        if account~=club.account or (s.automatic and steam~=club.steam) then return clubError("loading") end
        s.nextPrice=os.time()+(prices and 1800 or 300)
        if prices then
            local rates=rates_table()
            s.prices=s.prices or {}
            for _,game in ipairs(board.games) do
                local id=game.app
                local info=prices[id]
                if info and not game.completed then
                    local before=s.prices[id]
                    local value=convert(info,s.to,rates)
                    if s.alerts~=false and info.off>0 and (not before or info.off>before.off) then
                        queue[#queue+1]={id=id,name=game.title,club="تخفيض على طلب للفاملي",to=s.to,price=value,off=info.off}
                    end
                    s.prices[id]={off=info.off,value=value}
                elseif info==false then s.prices[id]=nil end
            end
        end
    end
    if account~=club.account or (s.automatic and steam~=club.steam) then return clubError("loading") end
    board.prices=s.prices or {}
    board.alerts=s.alerts~=false
    board.to=s.to
    board.enabled=true
    clubSave(s)
    if background or not club.next or club.next<=os.time() then club.next=os.time()+(finished and 15 or 120) end
    return cjson.encode(board)
end

---@ffi
---@param data string
---@return string
function familyRequests(data)
    local p=decode(data)
    if not p or type(p.op)~="string" then return clubError("invalid") end
    local s=clubConfig()
    if not s then return clubError("loading") end
    if p.op=="done" and type(p.app)~="string" then return clubError("invalid") end
    if club.busy then return clubError("busy") end
    if p.op=="status" then
        return cjson.encode({enabled=s.enabled==true,joined=s.token~=nil,configured=club.url~="",steam=club.steam~=nil,automatic=s.automatic==true,auth=club.url.."/functions/v1/steam-family"})
    end
    if p.op=="ready" then
        local r=http.request(club.url.."/functions/v1/steam-family?ready=1",{method="GET",timeout=6,follow_redirects=false})
        return cjson.encode({ready=r and r.status==200 and r.body=="ready" or false})
    end
    if p.op=="connect" then
        if s.automatic or not club.steam or type(p.verifier)~="string" or #p.verifier~=64 or type(p.code)~="string" or #p.code~=36 then return clubError("verify") end
        millennium.config.set("sarManual_"..club.account,cjson.encode(s))
        s={automatic=true}
    end
    if p.op=="disconnect" and s.automatic then s.enabled=true;p.op="leave" end
    if p.op=="pause" then s.enabled=false; clubSave(s); return '{"paused":true}' end
    if p.op=="resume" then s.enabled=true;p.op="list" end
    if not s.token and p.op~="connect" and p.op~="join" and p.op~="create" then return clubError("session") end
    if s.token and (not s.enabled or p.op=="join" or p.op=="create") then return clubError("invalid") end
    if p.op=="alerts" then s.alerts=p.alerts==true;p.op="list" end
    if type(p.cc)=="string" and p.cc:match("^%l%l$") and type(p.to)=="string" and p.to:match("^%u%u%u$") then
        if s.cc~=p.cc or s.to~=p.to then s.prices=nil;s.nextPrice=0 end
        s.cc,s.to=p.cc,p.to
    end
    club.busy=true
    local result=clubSync(s,{op=p.op,scope=p.scope,app=p.app,title=p.title,note=p.note,code=p.code,verifier=p.verifier,name=p.name,member=p.member},false)
    club.busy=false
    return result
end
local function pollClub(now)
    if club.busy or not club.account or now<(club.next or 0) then return end
    club.next=now+120
    local s=clubConfig()
    if s and s.enabled and s.token then
        club.busy=true
        clubSync(s,{op="list"},true)
        club.busy=false
    end
end


local function load_alerts()
    if alerts then return alerts end
    alerts = {}
    for id, a in pairs(decode(millennium.config.get("alerts")) or {}) do
        if type(id) == "string" and id:match("^%d+$") and type(a) == "table" and type(a.name) == "string"
            and type(a.to) == "string" and type(a.cc) == "string"
            and (type(a.pct) == "number" or type(a.target) == "number") then
            if type(a.pct) ~= "number" then a.pct = nil end
            alerts[id] = a
        end
    end
    return alerts
end

local function store_alerts()
    millennium.config.set("alerts", cjson.encode(alerts))
end

local function check_region(cc, ids, rates)
    local prices = fetch_prices(cc, ids)
    if not prices then return false end

    for _, id in ipairs(ids) do
        local alert, info = alerts[id], prices[id]
        if alert and info then
            local off = info.off
            local price = convert(info, alert.to, rates)
            alert.price, alert.off = price, off
            local reached
            if alert.pct then
                reached = off >= alert.pct
            elseif price then
                reached = type(alert.target) == "number" and price <= alert.target
            else
                reached = alert.hit -- no exchange rate right now: leave it as it was
            end
            if reached then
                if not alert.hit then
                    queue[#queue + 1] = { id = id, name = alert.name, price = price, to = alert.to, off = off }
                    logger:info("price alert reached: " .. id)
                end
                alert.hit = true
            else
                alert.hit = false
            end
        end
    end
    return true
end

local function check_alerts()
    local regions = {}
    for id, alert in pairs(load_alerts()) do
        local ids = regions[alert.cc] or {}
        regions[alert.cc] = ids
        ids[#ids + 1] = id
    end
    if next(regions) == nil then return true end
    local rates = rates_table()

    local all_ok = next(rates) ~= nil -- discount alerts work without exchange rates; price alerts need a retry
    for cc, ids in pairs(regions) do
        for first = 1, #ids, 40 do
            local part = {}
            for i = first, math.min(first + 39, #ids) do part[#part + 1] = ids[i] end
            all_ok = check_region(cc, part, rates) and all_ok
        end
    end
    store_alerts()
    return all_ok
end

-- Wishlist alert ----------------------------------------------------------------------------------
-- One discount percentage for the whole wishlist. The store page hands over the wishlist's app ids.
-- wish = { pct (0 = off), to, cc, ids = {"10", ..}, hits = { [appid] = { name, off, price, told } } }
-- A game in `hits` is announced once (told); it leaves the list once its offer ends, so the next one counts.
-- One request (100 games) per call, so a long wishlist never holds the page up.

local WISH_BATCH = 100
local WISH_MAX = 3000
local wish = nil
local next_wish = 0
local sweep = nil -- { at = index of the next game, rates, failed = bool } while running

local function load_wish()
    if wish then return wish end
    local saved = decode(millennium.config.get("wish")) or {}
    wish = { pct = 0, to = "SAR", cc = "in", ids = {}, hits = {} }
    if type(saved.pct) == "number" and type(saved.to) == "string" and type(saved.cc) == "string" then
        wish.pct, wish.to, wish.cc = saved.pct, saved.to, saved.cc
    end
    for _, id in ipairs(table_or(saved.ids, {})) do
        if type(id) == "string" and id:match("^%d+$") then wish.ids[#wish.ids + 1] = id end
    end
    for id, hit in pairs(table_or(saved.hits, {})) do
        if type(id) == "string" and id:match("^%d+$") and type(hit) == "table" and type(hit.off) == "number" then
            wish.hits[id] = { off = hit.off, name = type(hit.name) == "string" and hit.name or nil,
                price = type(hit.price) == "number" and hit.price or nil, told = hit.told == true }
        end
    end
    return wish
end

local function store_wish()
    millennium.config.set("wish", cjson.encode(wish))
end

local function restart_sweep()
    sweep, next_wish = nil, 0
end

local function escape(s)
    return (s:gsub("[^%w%-_%.~]", function(c) return string.format("%%%02X", c:byte()) end))
end

-- A search hit can also be a free weekend. Only an explicit active Steam
-- Free to Keep purchase option can create a badge. Never request a license.
local giftCache = {}

local function keepDeadline(option, now)
    if type(option) ~= "table" or option.is_free_to_keep ~= true or option.recurrence_info then return end
    local price = option.final_price_in_cents
    if price ~= nil and price ~= 0 and price ~= "0" then return end
    local ends = option.free_to_keep_ends
    if type(ends) ~= "number" or ends <= now then return end
    return ends
end

local function findGifts(cc)
    local search = decode(readURL("https://store.steampowered.com/search/results/?query&start=0&count=100"
        .. "&maxprice=free&specials=1&category1=998&infinite=1&l=english&cc=" .. cc))
    if not search or (search.success ~= 1 and search.success ~= true) or type(search.results_html) ~= "string" then return end
    local ids, wanted, matches = {}, {}, {}
    for id in search.results_html:gmatch('data%-ds%-appid="([1-9]%d*)"') do
        if #id <= 10 and not wanted[id] then
            ids[#ids + 1] = '{"appid":' .. id .. '}'
            wanted[id] = true
            if #ids == 100 then break end
        end
    end
    for first = 1, #ids, 25 do
        local input = '{"ids":[' .. table.concat(ids, ",", first, math.min(first + 24, #ids))
            .. '],"context":{"language":"english","country_code":"' .. cc:upper()
            .. '"},"data_request":{"include_all_purchase_options":true,"include_best_purchase_option":true}}'
        local data = decode(readURL("https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" .. escape(input)))
        local items = data and table_or(data.response, {}).store_items
        if type(items) ~= "table" then return end
        local now = os.time()
        for _, item in ipairs(items) do
            if type(item) == "table" and item.success == 1 and item.visible == true and item.type == 0
                and item.item_type == 0 and type(item.appid) == "number" and type(item.name) == "string" then
                local id = string.format("%.0f", item.appid)
                local ends = keepDeadline(item.best_purchase_option,now)
                for _, opt in ipairs(table_or(item.purchase_options,{})) do
                    local deadline = keepDeadline(opt,now)
                    if deadline and (not ends or deadline < ends) then ends = deadline end
                end
                if wanted[id] and ends then
                    matches[#matches+1] = {id=id,name=shorten(item.name,180),ends=ends}
                    wanted[id] = nil
                end
            end
        end
    end
    table.sort(matches,function(a,b) return a.ends < b.ends end)
    return matches
end

---@ffi
---@param cc string
---@return string
function getGiveaways(cc)
    if type(cc) ~= "string" or not cc:match("^%l%l$") then return '{"state":"error","checked":0,"offers":[]}' end
    local cache = giftCache[cc] or {due=0,offers={},checked=0,state="loading"}
    giftCache[cc] = cache
    if cache.due <= os.time() then
        cache.due = os.time()+300
        cache.state = "loading"
        local results = findGifts(cc)
        if results then
            cache.offers = results
            cache.checked = os.time()
            cache.due = cache.checked+1800
            cache.state = "ok"
        else
            cache.state = "error"
        end
    end
    local live = {}
    for _, offer in ipairs(cache.offers) do
        if offer.ends > os.time() then live[#live+1] = offer end
    end
    local entries = #live == 0 and "[]" or cjson.encode(live)
    return '{"state":"' .. cache.state .. '","checked":' .. cache.checked .. ',"offers":' .. entries .. '}'
end


-- Fills in the names of these games. A game keeps its number as a name if Steam doesn't answer.
local function name_games(ids)
    for first = 1, #ids, 50 do
        local part = {}
        for i = first, math.min(first + 49, #ids) do part[#part + 1] = '{"appid":' .. ids[i] .. "}" end
        local input = '{"ids":[' .. table.concat(part, ",") .. '],"context":{"language":"english","country_code":"'
            .. wish.cc:upper() .. '"},"data_request":{}}'
        local res = http.get("https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" .. escape(input), { timeout = 10 })
        local data = res and res.status == 200 and decode(res.body) or {}
        for _, item in ipairs(table_or(table_or(data.response, {}).store_items, {})) do
            local hit = type(item) == "table" and type(item.appid) == "number" and wish.hits[string.format("%.0f", item.appid)]
            if hit and type(item.name) == "string" and item.name ~= "" then hit.name = item.name end
        end
    end
end

local function finish_sweep()
    local missing = {}
    for id, hit in pairs(wish.hits) do
        if not hit.name then missing[#missing + 1] = id end
    end
    local mine = sweep
    if #missing > 0 then name_games(missing) end
    if sweep ~= mine then return end -- the settings changed meanwhile: a new check is due

    local new = {}
    for id, hit in pairs(wish.hits) do
        if not hit.told then
            hit.told = true
            new[#new + 1] = id
        end
    end
    table.sort(new, function(a, b)
        local x, y = wish.hits[a], wish.hits[b]
        if x.off ~= y.off then return x.off > y.off end
        return tonumber(a) < tonumber(b)
    end)
    if #new > 0 then
        local first = wish.hits[new[1]]
        local names = {}
        for i = 1, math.min(3, #new) do names[i] = wish.hits[new[i]].name or ("App " .. new[i]) end
        queue[#queue + 1] = { id = new[1], name = names[1], names = names, price = first.price, off = first.off, to = wish.to, wish = #new }
        logger:info("wishlist: " .. #new .. " new games reached " .. wish.pct .. "%")
    end
    wish.checked = os.time()
    next_wish = os.time() + (sweep.failed and RETRY_AFTER or CHECK_EVERY)
    sweep = nil
    store_wish()
end

local function sweep_step()
    if not sweep then
        local rates = rates_table()
        sweep = { at = 1, failed = false, rates = rates }
    end
    local mine = sweep
    local own, ids = load_alerts(), {}
    while sweep.at <= #wish.ids and #ids < WISH_BATCH do
        local id = wish.ids[sweep.at]
        sweep.at = sweep.at + 1
        if own[id] then wish.hits[id] = nil -- it has an alert of its own, which decides
        else ids[#ids + 1] = id end
    end
    if #ids > 0 then
        local prices = fetch_prices(wish.cc, ids)
        if sweep ~= mine then return end -- the settings changed meanwhile: a new check is due
        if not prices then sweep.failed = true end -- leave these games as they were and try again soon
        for _, id in ipairs(prices and ids or {}) do
            local info = prices[id]
            if info and info.off >= wish.pct then
                local hit = wish.hits[id]
                if not hit then
                    hit = {}
                    wish.hits[id] = hit
                end
                hit.off, hit.price = info.off, convert(info, wish.to, sweep.rates)
            elseif info ~= nil then
                wish.hits[id] = nil
            end
        end
    end
    if sweep.at > #wish.ids then finish_sweep() end
end

---@ffi
--- {"pct":75,"to":"SAR","count":43,"checking":bool,"hits":{"appid":{"name","off","price"}}}
---@return string
function getWish()
    load_wish()
    return cjson.encode({ pct = wish.pct, to = wish.to or "SAR", count = #wish.ids, hits = wish.hits,
        checking = wish.pct > 0 and #wish.ids > 0 and (sweep ~= nil or next_wish == 0) })
end

---@ffi
---@param data string {"pct":0..100,"to":"SAR","cc":"in"}; pct 0 turns the alert off
---@return boolean
function saveWish(data)
    local new = decode(data)
    if not new then return false end
    local pct = new.pct
    if type(pct) ~= "number" or pct < 0 or pct > 100 or type(new.to) ~= "string" or not new.to:match("^%u%u%u$")
        or type(new.cc) ~= "string" or not new.cc:match("^%l%l$") then return false end
    load_wish()
    if wish.pct == pct and wish.to == new.to and wish.cc == new.cc then return true end
    wish.pct, wish.to, wish.cc = pct, new.to, new.cc
    if pct == 0 then wish.hits = {} end
    restart_sweep()
    store_wish()
    return true
end

---@ffi
---@param data string {"ids":["10",..]}
---@return boolean
function setWishlist(data)
    local new = decode(data)
    if not new or type(new.ids) ~= "table" then return false end
    load_wish()
    local ids, seen, had, changed = {}, {}, {}, false
    for _, id in ipairs(wish.ids) do had[id] = true end
    for _, id in ipairs(new.ids) do
        id = tostring(id)
        if #ids < WISH_MAX and #id <= 10 and id:match("^%d+$") and not seen[id] then
            seen[id] = true
            ids[#ids + 1] = id
            if not had[id] then changed = true end
        end
    end
    if not changed and #ids == #wish.ids then return true end
    for id in pairs(wish.hits) do
        if not seen[id] then wish.hits[id] = nil end
    end
    wish.ids = ids
    restart_sweep()
    store_wish()
    return true
end

-- Update check ------------------------------------------------------------------------------------
-- New stable releases are enabled on the next normal Steam launch.
local function automatic()
    -- Older releases opted everyone in. Only an explicit choice here enables it.
    return millennium.config.get("autoUpdateOptIn") == true
end

---@ffi
---@param enabled boolean
---@return boolean
function setAutoUpdate(enabled)
    if type(enabled) ~= "boolean" then return false end
    millennium.config.set("autoUpdateOptIn", enabled)
    return automatic() == enabled
end

local installing = false
local next_update_check = 0
local newer = ""      -- version on GitHub, when it is newer than this one
local newer_tag = ""  -- its tag exactly as published, e.g. "v1.9.0"
local installed = ""  -- version already written to disk, waiting for a Steam restart

local function is_newer(a, b)
    local a1, a2, a3 = a:match("^(%d+)%.(%d+)%.(%d+)$")
    local b1, b2, b3 = b:match("^(%d+)%.(%d+)%.(%d+)$")
    if not a1 or not b1 then return false end
    a1, a2, a3, b1, b2, b3 = tonumber(a1), tonumber(a2), tonumber(a3), tonumber(b1), tonumber(b2), tonumber(b3)
    if a1 ~= b1 then return a1 > b1 end
    if a2 ~= b2 then return a2 > b2 end
    return a3 > b3
end

local function get(url)
    local res = http.get(url, {
        timeout = 15,
        headers = { ["User-Agent"] = "steam-sar-price/" .. VERSION },
    })
    if res and res.status == 200 and type(res.body) == "string" then return res.body end
    return nil
end

local function check_update()
    local body = get("https://api.github.com/repos/" .. REPO .. "/releases/latest")
    if not body then return false end
    local data = decode(body)
    local tag = data and type(data.tag_name) == "string" and data.tag_name or ""
    local version = tag:match("^v?(%d+%.%d+%.%d+)$")
    if not version or not is_newer(version, VERSION) or data.draft or data.prerelease then
        newer, newer_tag = "", ""
        return true
    end
    newer, newer_tag = version, tag
    if not automatic() and millennium.config.get("update_told") ~= version then -- one notification per version
        queue[#queue + 1] = { id = "0", name = "", to = "SAR", update = version }
        millennium.config.set("update_told", version)
    end
    return true
end

-- Path in the repository -> path in the plugin folder. Only these four files are ever replaced.
local UPDATE_FILES = {
    { "installer/Dist/index.js",  ".millennium/Dist/index.js" },
    { "installer/Dist/webkit.js", ".millennium/Dist/webkit.js" },
    { "backend/main.lua",         "backend/main.lua" },
    { "plugin.json",              "plugin.json" },
}

local function read_manifest(text)
    return decode(text) or {}
end

--- Downloads and checks everything first, and only then touches the disk. Returns nil, or what went wrong.
local function install_update(background)
    if newer == "" then return "ما فيه تحديث جديد" end
    local base = fs.parent_path(utils.get_backend_path() or "")
    if read_manifest(utils.read_file(base .. "/plugin.json")).name ~= "sar-price" then return "ما لقيت مجلد الإضافة" end

    local version, tag = newer, newer_tag
    local api = "https://api.github.com/repos/" .. REPO
    local commit = decode(get(api .. "/commits/" .. tag))
    local sha = commit and commit.sha
    if type(sha) ~= "string" or #sha ~= 40 or not sha:match("^%x+$") then return "تعذر تحديد إصدار GitHub" end
    local listing = decode(get(api .. "/git/trees/" .. sha .. "?recursive=1"))
    if not listing or listing.truncated or type(listing.tree) ~= "table" then return "تعذر التحقق من قائمة ملفات الإصدار" end
    local sizes = {}
    for _, entry in ipairs(listing.tree) do
        if type(entry) == "table" and type(entry.path) == "string" and entry.type == "blob"
            and entry.mode == "100644" and type(entry.size) == "number" then
            sizes[entry.path] = entry.size
        end
    end
    local new = {}
    for i, file in ipairs(UPDATE_FILES) do
        local expected = sizes[file[1]]
        if not expected or expected < 50 or expected > 2097152 then return "حجم ملف التحديث غير متوقع" end
        new[i] = get("https://raw.githubusercontent.com/" .. REPO .. "/" .. sha .. "/" .. file[1])
        if not new[i] or #new[i] ~= expected then return "تعذر تحميل ملفات التحديث كاملة" end
    end
    local manifest = read_manifest(new[4])
    local compile = loadstring or load
    if manifest.name ~= "sar-price" or manifest.version ~= version or manifest.backendType ~= "lua"
        or not new[3]:find('local VERSION = "' .. version .. '"', 1, true)
        or new[3]:byte(1)==27 or not compile or not compile(new[3])
        or not new[1]:find('pluginName="sar-price"',1,true) or not new[2]:find('pluginName="sar-price"',1,true) then
        return "ملفات التحديث ناقصة أو رقمها غلط"
    end
    if version ~= newer or tag ~= newer_tag then return "تغيّر الإصدار أثناء التحميل" end
    if background and not automatic() then return "تم إيقاف التحديث التلقائي" end

    local old = {}
    for i, file in ipairs(UPDATE_FILES) do
        old[i] = utils.read_file(base .. "/" .. file[2])
        if not old[i] then return "تعذر قراءة ملفات الإضافة" end
    end
    for i, file in ipairs(UPDATE_FILES) do
        local path = base .. "/" .. file[2]
        if not utils.write_file(path, new[i]) or utils.read_file(path) ~= new[i] then
            for j = 1, i do utils.write_file(base .. "/" .. UPDATE_FILES[j][2], old[j]) end
            return "تعذر حفظ الملفات، ورجّعنا النسخة القديمة"
        end
    end
    installed = newer
    return nil
end

local function try_install(background)
    if installed ~= "" then return "" end
    if installing then return "جاري التحديث" end
    installing = true
    local problem = install_update(background)
    installing = false
    if problem then
        logger:warn("update to " .. newer .. " not installed")
        return problem
    end
    logger:info("updated to " .. installed .. ", restart Steam to use it")
    return ""
end

---@ffi
---@return string
function installUpdate()
    return try_install(false)
end

---@ffi
--- Asks the Steam client to restart, after the user pressed the restart button.
---@return boolean
function requestRestart()
    if installed == "" then return false end
    queue[#queue + 1] = { id = "0", name = "", to = "SAR", restart = true }
    return true
end

---@ffi
--- {"current": this version, "version": newer version or "", "ready": true once its files are in place}
---@return string
function getUpdate()
    return cjson.encode({ current = VERSION, version = newer, ready = installed ~= "", auto = automatic(), busy = installing })
end

-- The 2.6.4 updater only installs the four core files. Manage data separately.
-- Keep the snapshot tag pinned until build_index.py generates a new snapshot.
local DATA_TAG, DATA_SIZE, SUM_A, SUM_B = "v4.0.0", 5668299, 6622, 26090
-- Release number of the packaged snapshot (UTC year, month, day, hour). Set by build_index.py.
local DATA_VERSION = 2027010104
local playtimes, pendingData
local retryDataAt, loadingData = 0, false

-- Detect incomplete downloads and accidental corruption before replacing data.
local function validData(raw, size, sumA, sumB)
    if type(raw) ~= "string" or #raw ~= (size or DATA_SIZE) then return false end
    local a, b, byte = 1, 0, string.byte
    for i = 1, #raw do
        a = (a + byte(raw, i)) % 65521
        b = (b + a) % 65521
    end
    return a == (sumA or SUM_A) and b == (sumB or SUM_B)
end

-- Text checkouts can convert the LF snapshot to CRLF.
local function canonicalData(raw)
    if type(raw) == "string" and #raw > DATA_SIZE and #raw <= DATA_SIZE * 2 then
        return (raw:gsub("\r\n", "\n"))
    end
    return raw
end

-- Completion times are published separately from plugin releases. A downloaded database lives in its
-- own file, so the packaged snapshot stays available whenever the download is missing or damaged.
local DATA_REPO = "Ab0Majed/steam-playtime-data"
local DATA_SCHEMA = 1
local DATA_LIMIT = 32 * 1024 * 1024
local DATA_CHECK_EVERY, DATA_RETRY = 24 * 60 * 60, 6 * 60 * 60
local nextDataCheck = os.time() + 600 -- never during Steam startup

local function wholeNumber(value, low, high)
    return type(value) == "number" and value >= low and value <= high and value % 1 == 0
end

local function dataInfo(text)
    if type(text) ~= "string" or #text > 20000 then return nil end
    local info = decode(text)
    if type(info) ~= "table" or info.schema ~= DATA_SCHEMA
        or not wholeNumber(info.version, 2026010100, 2999123123)
        or not wholeNumber(info.size, 1000, DATA_LIMIT)
        or not wholeNumber(info.sum_a, 0, 65520) or not wholeNumber(info.sum_b, 0, 65520) then
        return nil
    end
    return info
end

-- The title section comes first and the Steam section last, and every line is complete.
local function wholeIndex(raw)
    return raw:sub(-1) == "\n" and raw:sub(1, 7) ~= "@steam:" and raw:find("\n@steam:%d+\t%a+:[%d%-]+\n$") ~= nil
end

local function livePath()
    local folder = utils.get_backend_path()
    if type(folder) ~= "string" or folder == "" then return nil end
    return folder .. "/playtimes-live.tsv"
end

local function savedInfo()
    local info = dataInfo(millennium.config.get("playtimeData"))
    if info and info.version > DATA_VERSION then return info end
    return nil
end

--- Returns true when the check finished, whether or not there was something new.
local function updateData()
    local info = dataInfo(get("https://raw.githubusercontent.com/" .. DATA_REPO .. "/main/manifest.json"))
    if not info then return false end
    local saved = savedInfo()
    if info.version <= (saved and saved.version or DATA_VERSION) then return true end
    if type(info.minimum_plugin) ~= "string" or not info.minimum_plugin:match("^%d+%.%d+%.%d+$")
        or is_newer(info.minimum_plugin, VERSION) then
        return true
    end
    -- Only a fixed revision of the data repository is accepted as the source.
    local revision = type(info.url) == "string"
        and info.url:match("^https://raw%.githubusercontent%.com/Ab0Majed/steam%-playtime%-data/(%x+)/playtimes%.tsv$")
    if not revision or #revision ~= 40 then return false end
    local path = livePath()
    if not path then return false end
    local response = http.get(info.url, { timeout = 60, headers = { ["User-Agent"] = "steam-sar-price/" .. VERSION } })
    local raw = response and response.status == 200 and response.body
    if not validData(raw, info.size, info.sum_a, info.sum_b) or not wholeIndex(raw) then
        logger:warn("Playtime update rejected. The current database stays in use.")
        return false
    end
    local old = utils.read_file(path)
    if not utils.write_file(path, raw) or utils.read_file(path) ~= raw then
        if type(old) == "string" then utils.write_file(path, old) end
        logger:warn("Playtime update could not be saved. The current database stays in use.")
        return false
    end
    millennium.config.set("playtimeData", string.format('{"schema":%d,"version":%.0f,"size":%.0f,"sum_a":%.0f,"sum_b":%.0f}',
        DATA_SCHEMA, info.version, info.size, info.sum_a, info.sum_b))
    playtimes, pendingData = nil, raw -- the next lookup reads the new records
    logger:info("Playtime database updated")
    return true
end

local function ensureData()
    if playtimes or pendingData or loadingData or os.time() < retryDataAt then return end
    local folder = utils.get_backend_path()
    if type(folder) ~= "string" or folder == "" then return end
    loadingData = true
    retryDataAt = os.time() + 300
    local saved = savedInfo()
    local live = saved and utils.read_file(folder .. "/playtimes-live.tsv")
    if saved and validData(live, saved.size, saved.sum_a, saved.sum_b) and wholeIndex(live) then
        pendingData = live
        loadingData = false
        return
    end
    local path = folder .. "/playtimes.tsv"
    local old = utils.read_file(path)
    local localData = canonicalData(old)
    if validData(localData) then
        pendingData = localData
    else
        local url = "https://raw.githubusercontent.com/" .. REPO .. "/" .. DATA_TAG .. "/backend/playtimes.tsv"
        local response = http.get(url, { timeout = 30, headers = { ["User-Agent"] = "steam-sar-price/" .. VERSION } })
        local incoming = response and response.status == 200 and canonicalData(response.body)
        if validData(incoming) then
            pendingData = incoming
            if not utils.write_file(path, pendingData) or canonicalData(utils.read_file(path)) ~= pendingData then
                if type(old) == "string" then utils.write_file(path, old) end
                logger:warn("Playtime data is available in memory only")
            end
        else
            logger:warn("Playtime data unavailable. Retrying in five minutes.")
        end
    end
    loadingData = false
end


---@ffi
--- Called every few seconds by the Steam client. Checks prices when due; returns a JSON list to show, or "".
---@return string
function pollAlerts()
    local now = os.time()
    if desk.notices[1] then queue[#queue+1]=desk.notices[1];desk.notices={} end
    pollClub(now)
    if now >= next_check then
        next_check = now + CHECK_EVERY
        if not check_alerts() then
            next_check = now + RETRY_AFTER
            logger:warn("price check failed, trying again in 5 minutes")
        end
    end
    load_wish()
    if wish.pct > 0 and #wish.ids > 0 and (sweep or now >= next_wish) then sweep_step() end
    if installed == "" and not installing and now >= next_update_check then
        next_update_check = now + 6 * 60 * 60
        if not check_update() then
            next_update_check = now + 60 * 60
        elseif newer ~= "" and automatic() then
            if try_install(true) ~= "" then next_update_check = now + 60 * 60 end
        end
    end
    if #queue == 0 and installed == "" and not installing then
        ensureData()
        if now >= nextDataCheck then
            nextDataCheck = now + DATA_RETRY
            if updateData() then nextDataCheck = now + DATA_CHECK_EVERY end
        end
    end
    if #queue == 0 then return "" end
    local out = cjson.encode(queue)
    queue = {}
    return out
end

---@ffi
---@return string
function getAlerts()
    return next(load_alerts()) == nil and "{}" or cjson.encode(alerts)
end

---@ffi
---@param data string
---@return boolean
function saveAlert(data)
    local a = decode(data)
    if not a then return false end
    if type(a.id) ~= "string" or not a.id:match("^%d+$") or type(a.name) ~= "string" then return false end
    local pct, target = nil, nil
    if type(a.pct) == "number" then
        if not (a.pct >= 1 and a.pct <= 100) then return false end
        pct = a.pct
    elseif type(a.target) == "number" and a.target > 0 and a.target < 1e9 then
        target = a.target
    else
        return false
    end
    if type(a.to) ~= "string" or not a.to:match("^%u%u%u$") or type(a.cc) ~= "string" or not a.cc:match("^%l%l$") then return false end
    load_alerts()[a.id] = { name = shorten(a.name, 200), pct = pct, target = target, to = a.to, cc = a.cc, hit = false }
    store_alerts()
    next_check = 0 -- check right away: it may already be cheap enough
    return true
end

---@ffi
---@param id string
---@return boolean
function deleteAlert(id)
    load_alerts()[tostring(id)] = nil
    if next(alerts) == nil then millennium.config.set("alerts", "{}") else store_alerts() end
    return true
end

---@ffi
---@param data string
---@return boolean
function testAlert(data)
    local a = decode(data)
    if not a then return false end
    queue[#queue + 1] = { id = tostring(a.id), name = tostring(a.name), price = 0, to = "SAR", test = true }
    return true
end

-- Fetch only Valve's public calendar, at most once per day after success.
local calendar, nextCalendar = "", 0
---@ffi
---@return string
function getSeasonalSales()
    local now = os.time()
    if now >= nextCalendar then
        nextCalendar = now + 3600
        local html = get("https://partner.steamgames.com/doc/marketing/discounts/seasonalsales?l=english")
        if html and #html < 2000000 then
            local rows = {}
            for season, year, dates in html:gmatch("<strong>(%a+) Sale (%d%d%d%d)</strong>%s*|%s*([^<]+)</h2>") do
                if #dates < 90 then rows[#rows+1] = season .. " " .. year .. " " .. dates end
            end
            if #rows > 0 then
                calendar = table.concat(rows, "\n")
                nextCalendar = now + 86400
            end
        end
    end
    return calendar
end

-- Load the compact title index only when a store game page needs it.
---@ffi
---@param title string
---@return string
function getPlaytimes(title)
    if type(title) ~= "string" or #title > 1024 then return "[]" end
    if not playtimes then
        ensureData()
        if not pendingData then return '{"retry":true}' end
        local raw = pendingData
        pendingData = nil
        playtimes = {}
        local byId = {}
        for line in raw:gmatch("[^\r\n]+") do
            local key, rows = line:match("^([^\t]+)\t(.+)$")
            if key and rows then
                if key:match("^@steam:%d+$") then
                    local kind, gid = rows:match("^(%a+):(%d+)$")
                    local row = gid and byId[gid]
                    if not row then
                        playtimes[key] = "[]"
                    elseif kind == "base" then
                        playtimes[key] = '{"base":true,"rows":[' .. row .. ']}'
                    else
                        playtimes[key] = "[" .. row .. "]"
                    end
                else
                    playtimes[key] = rows
                    for row in rows:gmatch("%[[%d%.,nul]+%]") do
                        local gid = row:match("^%[(%d+),")
                        if gid then byId[gid] = row end
                    end
                end
            end
        end
    end
    local app, name = title:match("^(%d+)\t(.*)$")
    if app then
        -- An empty review row is final. Its title is known to be ambiguous.
        local known = playtimes["@steam:" .. app]
        if known then return known end
        -- Unknown AppID: the page must confirm the release year before it shows a title match.
        local rows = name:sub(1, 1) ~= "@" and playtimes[name]
        return rows and '{"title":true,"rows":' .. rows .. '}' or "[]"
    end
    return playtimes[title] or "[]"
end

return {
    on_load = function()
        logger:info("SAR Price loaded, Millennium " .. millennium.version())
        millennium.ready()
    end,
    on_unload = function() end,
}


