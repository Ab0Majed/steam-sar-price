import json,sys
from pathlib import Path
from lupa.lua54 import LuaRuntime
root=Path(__file__).resolve().parents[1]
old=Path(sys.argv[1])
paths={'installer/Dist/index.js':'.millennium/Dist/index.js','installer/Dist/webkit.js':'.millennium/Dist/webkit.js','backend/main.lua':'backend/main.lua','plugin.json':'plugin.json'}
new={k:(root/k).read_bytes().decode() for k in paths}
files={'plugin/'+v:((old/k) if (old/k).exists() else (old/v)).read_bytes().decode() for k,v in paths.items()}
data=(root/'backend/playtimes.tsv').read_bytes().decode()
tag='v'+json.loads(new['plugin.json'])['version']
sha='a'*40
base='https://raw.githubusercontent.com/Ab0Majed/steam-sar-price/'
api='https://api.github.com/repos/Ab0Majed/steam-sar-price/'
routes={api+'releases/latest':json.dumps(dict(tag_name=tag,draft=False,prerelease=False)),api+'commits/'+tag:json.dumps(dict(sha=sha)),api+'git/trees/'+sha+'?recursive=1':json.dumps(dict(truncated=False,tree=[dict(path=k,type='blob',mode='100644',size=len(v.encode())) for k,v in new.items()]))}
routes.update({base+sha+'/'+k:v for k,v in new.items()})
tsv='plugin/backend/playtimes.tsv'
mode='missing'
hits=0
def fetch(url,*args):
    global hits
    if url==base+tag+'/backend/playtimes.tsv':
        hits+=1
        if mode=='missing':return None
        body={'partial':data[:999],'corrupt':'X'+data[1:]}.get(mode,data)
    elif url.startswith('https://raw.githubusercontent.com/Ab0Majed/steam-playtime-data/'):return None
    else:body=routes[url]
    return lua.table_from(dict(status=200,body=body))
def write(k,v):
    if mode=='writefail' and k==tsv and v==data:
        files[k]=v[:55]
        return False
    files[k]=v
    return True
def launch():
    global lua
    lua=LuaRuntime()
    g=lua.globals()
    g.fetch=fetch
    g.read=files.get
    g.write=write
    lua.execute("""
    clock=1750000000
    os.time=function()return clock end
    package.loaded.http={get=fetch}
    package.loaded.logger={info=function()end,warn=function()end}
    package.loaded.fs={parent_path=function()return 'plugin' end}
    package.loaded.millennium={config={get=function()return nil end,set=function()end}}
    package.loaded.utils={read_file=read,write_file=write,get_backend_path=function()return 'plugin/backend' end}
    package.loaded.json={encode=function(x)return x end}
    """)
    lua.execute(files['plugin/backend/main.lua'])
    return g
g=launch()
assert g.getUpdate().current==json.loads((old/'plugin.json').read_text(encoding='utf-8-sig'))['version']
assert g.pollAlerts()[1].update==tag[1:]
assert g.installUpdate()==''
assert g.requestRestart()
assert all(files['plugin/'+v]==new[k] for k,v in paths.items())
assert tsv not in files
print('Legacy notification, update and restart request passed')
g=launch()
assert g.getUpdate().current==tag[1:]
g.pollAlerts()
assert hits==1 and tsv not in files
assert json.loads(g.getPlaytimes('portal 2'))['retry'] and hits==1
for mode in ['partial','corrupt','normal']:
    g.clock+=301
    g.pollAlerts()
    if mode!='normal':assert tsv not in files
assert hits==4 and files[tsv]==data
assert json.loads(g.getPlaytimes('enshrouded'))[0][2]==30.0
print('Offline, retry, truncated and same-size corrupt files, complete download passed')
mode='missing'
g=launch()
g.pollAlerts()
assert json.loads(g.getPlaytimes('portal 2'))[0][0]==7231 and hits==4
print('Restart without a second download passed')
files[tsv]='old'
mode='writefail'
g=launch()
assert json.loads(g.getPlaytimes('enshrouded'))[0][0]==128121 and files[tsv]=='old'
print('Write failure rollback and in-memory fallback passed')

assert json.loads(g.getPlaytimes('1425110\tspace empires iv'))==[]
assert json.loads(g.getPlaytimes('3321460\tchanged name'))[0][0]==94122
assert json.loads(g.getPlaytimes('3240220\tchanged name'))['base']
files[tsv]=data.replace('\n','\r\n')
mode='missing'
before=hits
g=launch()
assert json.loads(g.getPlaytimes('620\tchanged name'))[0][0]==7231 and hits==before
print('Installment conflict, rename, base label and CRLF checks passed')

