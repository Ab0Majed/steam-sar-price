local logger     = require("logger")
local millennium = require("millennium")
local http       = require("http")
local cjson      = require("json") -- for encode only; see "Reading JSON"
local fs         = require("fs")
local utils      = require("utils")

local VERSION = "2.0.1" -- keep in step with plugin.json and installer/setup.iss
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
        cached_at = tonumber(millennium.config.get("rates_v2_at")) or 0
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
        only = millennium.config.get("only") == true })
end

---@ffi
--- Arguments arrive in alphabetical order of their names.
---@param hide boolean
---@param only boolean
---@param region string
---@param to string
---@return boolean
function saveSettings(hide, only, region, to)
    if type(region) ~= "string" or #region > 100 or type(to) ~= "string" or not to:match("^%u%u%u$") then return false end
    millennium.config.set("region", region)
    millennium.config.set("to", to)
    millennium.config.set("hide", hide == true)
    millennium.config.set("only", only == true)
    return true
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
-- Looks at the newest GitHub release every six hours and tells the user. Nothing is downloaded or changed
-- until the user presses the update button (installUpdate).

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
    if not version or not is_newer(version, VERSION) then
        newer, newer_tag = "", ""
        return true
    end
    newer, newer_tag = version, tag
    if millennium.config.get("update_told") ~= version then -- one notification per version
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
local function install_update()
    if newer == "" then return "ما فيه تحديث جديد" end
    local base = fs.parent_path(utils.get_backend_path() or "")
    if read_manifest(utils.read_file(base .. "/plugin.json")).name ~= "sar-price" then return "ما لقيت مجلد الإضافة" end

    local new = {}
    for i, file in ipairs(UPDATE_FILES) do
        new[i] = get("https://raw.githubusercontent.com/" .. REPO .. "/" .. newer_tag .. "/" .. file[1])
        if not new[i] or #new[i] < 50 then return "تعذر تحميل ملفات التحديث" end
    end
    local manifest = read_manifest(new[4])
    if manifest.name ~= "sar-price" or manifest.version ~= newer
        or not new[3]:find('local VERSION = "' .. newer .. '"', 1, true) or not loadstring(new[3]) then
        return "ملفات التحديث ناقصة أو رقمها غلط"
    end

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

---@ffi
--- Runs only when the user presses the update button. Returns "" on success, otherwise the reason.
---@return string
function installUpdate()
    if installed ~= "" then return "" end
    local problem = install_update()
    if problem then
        logger:warn("update to " .. newer .. " not installed")
        return problem
    end
    logger:info("updated to " .. installed .. ", restart Steam to use it")
    return ""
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
    return cjson.encode({ current = VERSION, version = newer, ready = installed ~= "" })
end

---@ffi
--- Called every few seconds by the Steam client. Checks prices when due; returns a JSON list to show, or "".
---@return string
function pollAlerts()
    local now = os.time()
    if now >= next_check then
        next_check = now + CHECK_EVERY
        if not check_alerts() then
            next_check = now + RETRY_AFTER
            logger:warn("price check failed, trying again in 5 minutes")
        end
    end
    load_wish()
    if wish.pct > 0 and #wish.ids > 0 and (sweep or now >= next_wish) then sweep_step() end
    if installed == "" and now >= next_update_check then
        next_update_check = now + 6 * 60 * 60
        if not check_update() then next_update_check = now + 60 * 60 end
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

return {
    on_load = function()
        logger:info("SAR Price loaded, Millennium " .. millennium.version())
        millennium.ready()
    end,
    on_unload = function() end,
}
