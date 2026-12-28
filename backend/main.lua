local logger     = require("logger")
local millennium = require("millennium")
local http       = require("http")
local cjson      = require("json")
local fs         = require("fs")
local utils      = require("utils")

local VERSION = "1.9.3" -- keep in step with plugin.json and installer/setup.iss
local REPO = "Ab0Majed/steam-sar-price"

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
    local ok, data = pcall(cjson.decode, res.body)
    local table_ = ok and type(data) == "table" and source.pick(data)
    if type(table_) ~= "table" then return nil, "unexpected response" end

    local rates = {}
    for code, v in pairs(table_) do
        if #code == 3 and type(v) == "number" and v > 0 then rates[code:upper()] = v end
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
    local ok, list = pcall(cjson.decode, data)
    if not ok or type(list) ~= "table" or type(list.apps) ~= "table" then return false end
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
    local ok, saved = pcall(cjson.decode, millennium.config.get("alerts") or "{}")
    alerts = ok and type(saved) == "table" and saved or {}
    return alerts
end

local function store_alerts()
    millennium.config.set("alerts", cjson.encode(alerts))
end

local function check_region(cc, ids, rates)
    local url = "https://store.steampowered.com/api/appdetails?filters=price_overview&cc=" .. cc .. "&appids=" .. table.concat(ids, ",")
    local res = http.get(url, { timeout = 10 })
    if not res or res.status ~= 200 then return false end
    local ok, data = pcall(cjson.decode, res.body)
    if not ok or type(data) ~= "table" then return false end

    for _, id in ipairs(ids) do
        local alert, app = alerts[id], data[id]
        local info = type(app) == "table" and type(app.data) == "table" and app.data.price_overview
        if type(info) == "table" and type(info.final) == "number" then
            local off = tonumber(info.discount_percent) or 0
            local price = nil
            if rates[info.currency] and rates[alert.to] then
                price = info.final / 100 / rates[info.currency] * rates[alert.to]
            end
            alert.price, alert.off = price, off
            local reached
            if alert.pct then
                reached = off >= alert.pct
            elseif price then
                reached = price <= alert.target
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
    local ok, decoded = pcall(cjson.decode, getRates())
    local rates = ok and type(decoded) == "table" and type(decoded.rates) == "table" and decoded.rates or {}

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
    local ok, data = pcall(cjson.decode, body)
    local tag = ok and type(data) == "table" and type(data.tag_name) == "string" and data.tag_name or ""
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
    local ok, m = pcall(cjson.decode, text or "")
    return ok and type(m) == "table" and m or {}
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
    local ok, problem = pcall(install_update)
    if not ok then
        logger:error("update failed: " .. tostring(problem))
        return "صار خطأ وقت التحديث"
    end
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
        local ok, done = pcall(check_alerts)
        if not ok or not done then
            next_check = now + RETRY_AFTER
            logger:warn("price check failed: " .. tostring(ok and "network" or done))
        end
    end
    if installed == "" and now >= next_update_check then
        next_update_check = now + 6 * 60 * 60
        local ok, done = pcall(check_update)
        if not ok or not done then next_update_check = now + 60 * 60 end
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
    local ok, a = pcall(cjson.decode, data)
    if not ok or type(a) ~= "table" then return false end
    if type(a.id) ~= "string" or not a.id:match("^%d+$") or type(a.name) ~= "string" then return false end
    local pct, target = nil, nil
    if type(a.pct) == "number" then
        if not (a.pct >= 1 and a.pct <= 100) then return false end
        pct = a.pct
    elseif type(a.target) == "number" and a.target > 0 then
        target = a.target
    else
        return false
    end
    if type(a.to) ~= "string" or not a.to:match("^%u%u%u$") or type(a.cc) ~= "string" or not a.cc:match("^%l%l$") then return false end
    load_alerts()[a.id] = { name = a.name:sub(1, 200), pct = pct, target = target, to = a.to, cc = a.cc, hit = false }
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
    local ok, a = pcall(cjson.decode, data)
    if not ok or type(a) ~= "table" then return false end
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
