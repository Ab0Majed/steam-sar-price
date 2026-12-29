local conf,files={},{}
local mode,sha='normal',string.rep('a',40)
local code='const pluginName="sar-price";'..string.rep(' ',100)
local nextfiles={
  ['installer/Dist/index.js']=code,
  ['installer/Dist/webkit.js']=code,
  ['backend/main.lua']='local VERSION = "9.9.9" -- future test release in memory only',
  ['plugin.json']='{"name":"sar-price","backendType":"lua","version":"9.9.9"}'
}
local clock=1750000000
os.time=function()return clock end
package.loaded.logger={warn=function()end,info=function()end}
package.loaded.millennium={config={get=function(k)return conf[k] end,set=function(k,v)conf[k]=v end}}
package.loaded.fs={parent_path=function()return 'plugin' end}
package.loaded.utils={
 get_backend_path=function()return 'plugin/backend' end,
 read_file=function(path)return files[path] end,
 write_file=function(path,v)
    if mode=='writefail' and path=='plugin/backend/main.lua' and v~='old' then return false end
    files[path]=v
    return true
 end}
package.loaded.json={encode=function(v)
 if v.since then return string.format('{"low":%d,"since":%d,"at":%d}',v.low,v.since,v.at) end
 return v
end}
local hits=0
package.loaded.http={get=function(url)
 local function ok(body)return {status=200,body=body} end
 if url=='https://raw.githubusercontent.com/Ab0Majed/steam-sar-data/main/india/v1/108.json' then
   hits=hits+1
   if mode=='offline' then return nil end
   return ok('{"620":[8700,123,456]}')
 end
 if url:find('releases/latest',1,true) then return ok('{"tag_name":"v9.9.9","draft":false,"prerelease":false}') end
 if url:find('/commits/v9.9.9',1,true) then return ok('{"sha":"'..sha..'"}') end
 if url:find('/git/trees/'..sha,1,true) then
  local tree={}
  for name,body in pairs(nextfiles) do tree[#tree+1]=string.format('{"path":"%s","mode":"100644","type":"blob","size":%d}',name,#body) end
  return ok('{"truncated":false,"tree":['..table.concat(tree,',')..']}')
 end
 local base='https://raw.githubusercontent.com/Ab0Majed/steam-sar-price/'..sha..'/'
 assert(url:sub(1,#base)==base,url)
 if mode=='partial' then return ok('partial') end
 return ok(nextfiles[url:sub(#base+1)])
end}
local function reset()
 files={['plugin/plugin.json']='{"name":"sar-price"}',['plugin/backend/main.lua']='old',['plugin/.millennium/Dist/index.js']='old',['plugin/.millennium/Dist/webkit.js']='old'}
 dofile('backend/main.lua')
end
reset()
assert(getTrackerHost()=='Ab0Majed/steam-sar-data')
assert(not getUpdate().auto)
conf.disableAutoUpdate=false
assert(not getUpdate().auto)
local notice=pollAlerts()
assert(type(notice)=='table' and notice[1].update=='9.9.9')
assert(not getUpdate().ready and files['plugin/backend/main.lua']=='old')
assert(pollAlerts()=='')
reset()
local payload='{"id":"620","currency":"INR","cc":"in","final":10200}'
assert(priceHistory(payload).low==8700)
assert(priceHistory(payload).low==8700 and hits==1)
clock=clock+1900
mode='offline'
assert(priceHistory(payload).shared.stale and hits==2)
assert(setTrackerHost('') and getTrackerHost()=='')
assert(not priceHistory(payload).shared)
assert(setTrackerHost('127.0.0.1:8765') and getTrackerHost()=='127.0.0.1:8765')
for _,m in ipairs({'partial','writefail','manual','normal'}) do
 reset()
 mode=m
 setAutoUpdate(mode~='manual')
 local notices=pollAlerts()
 if m=='normal' then
    assert(getUpdate().ready and files['plugin/backend/main.lua']==nextfiles['backend/main.lua'])
    assert(notices=='')
 else
    assert(not getUpdate().ready)
    assert(files['plugin/.millennium/Dist/index.js']=='old' and files['plugin/backend/main.lua']=='old')
 end
end
print('Automatic prices, offline cache, disconnect, pinned release, rollback, partial file, opt-out OK')


local function observe(amount,cc)
 return priceHistory(string.format('{"id":"7","currency":"USD","cc":"%s","final":%d}',cc or 'us',amount))
end
assert(observe(100).first)
local repeatPrice=observe(100)
assert(not repeatPrice.first and repeatPrice.low==100 and repeatPrice.high==100)
assert(observe(150).low==100)
reset()
assert(observe(100).high==150 and observe(100,'ca').high==100)
conf.low_us_USD_7=200
conf.high_us_USD_7=nil
assert(observe(100).high==200)
package.loaded.http.get=function()return nil end
for _,read in ipairs({function()return nil,'error' end,function()end,function()return false end,function()return 'bad' end}) do
 package.loaded.millennium.config.get=read
 reset()
 getRates()
 local result=observe(99)
 assert(result.low==99 and result.high==99 and not result.manual and not getUpdate().auto)
end
print('Default notification, repeated prices, actual drop, region isolation, failed settings OK')
