"""Playtime lookup and independent database updates. Run: python tests/playtime_data.py"""
import json, zlib
from pathlib import Path
from lupa.lua54 import LuaRuntime
root = Path(__file__).resolve().parents[1]
main = (root / 'backend/main.lua').read_text(encoding='utf8')
packaged = (root / 'backend/playtimes.tsv').read_bytes().decode()
ROOT = 'https://raw.githubusercontent.com/Ab0Majed/steam-playtime-data/'
LIVE = 'plugin/backend/playtimes-live.tsv'
fresh = 'portal 2\t[[7231,2011,9.5,null,null,null,null,null,null]]\n@steam:620\tdirect:7231\n' + '@steam:1\treview:-\n' * 60
files, config, routes, requests, fail_write = {}, {}, {}, [], []

def fetch(url, *_):
    requests.append(url)
    body = routes.get(url)
    return lua.table_from(dict(status=200, body=body)) if body is not None else None
def write(path, body):
    if path in fail_write and body == fresh:
        files[path] = body[:9]
        return False
    files[path] = body
    return True
def launch():
    global lua
    lua = LuaRuntime()
    g = lua.globals()
    g.fetch, g.read, g.write, g.getc, g.setc = fetch, files.get, write, config.get, config.__setitem__
    lua.execute("""clock=1800000000
    os.time=function()return clock end
    package.loaded.http={get=fetch}
    package.loaded.logger={info=function()end,warn=function()end}
    package.loaded.fs={parent_path=function()return 'plugin' end}
    package.loaded.millennium={config={get=getc,set=setc}}
    package.loaded.utils={read_file=read,write_file=write,get_backend_path=function()return 'plugin/backend' end}
    package.loaded.json={encode=function(x)return x end}""")
    lua.execute(main)
    return g
def publish(body=fresh, version=2099010100, **change):
    c = zlib.adler32(body.encode())
    url = ROOT + 'b' * 40 + '/playtimes.tsv'
    info = dict(schema=1, version=version, size=len(body.encode()), sum_a=c & 65535, sum_b=c >> 16, url=url, minimum_plugin='3.0.1')
    info.update(change)
    routes.clear()
    routes[ROOT + 'main/manifest.json'] = json.dumps(info)
    routes[info['url']] = body
def tick(g, seconds=0):
    g.clock += seconds
    g.pollAlerts()
hours = lambda g: json.loads(g.getPlaytimes('620\tportal 2'))[0][2]

baseline = next(row[2] for line in packaged.splitlines() if line.startswith('portal 2\t') for row in json.loads(line.split('\t',1)[1]) if row[0]==7231)
assert baseline != 9.5
files['plugin/backend/playtimes.tsv'] = packaged
g = launch()
ask = lambda q: json.loads(g.getPlaytimes(q))
dying = ask('534380\tDying Light 2 Stay Human: Reloaded Edition')
assert dying['base'] and dying['rows'][0][:6]==[57425,2022,24.4,49.53,102.73,43.59]
assert ask('12200\tx')[0][0] == 1387 and ask('1174180\tx')[0][0] == 27100 and ask('3321460\tx')[0][0] == 94122
assert ask('2668510\tx')['base'] and ask('2668510\tx')['rows'][0][0] == 7676
found = ask('999999999\tportal 2')
assert found['title'] and found['rows'][0][0] == 7231, 'an unknown AppID is marked as a title match'
assert ask('999999999\tno such game') == [] and ask('999999999\t@steam:620') == []
review = next(l[7:].split('\t')[0] for l in packaged.splitlines() if l.endswith('\treview:-'))
assert ask(review + '\tportal 2') == [], 'a review row never falls back to its title'
print('Lookup by AppID, base label, review and unverified titles passed')

publish()
tick(g)
assert not any('steam-playtime-data' in u for u in requests), 'no check during startup'
tick(g, 31)
assert hours(g) == 9.5 and files[LIVE] == fresh and files['plugin/backend/playtimes.tsv'] == packaged
count = len(requests)
for _ in range(5):
    g.getPlaytimes('620\tportal 2'); tick(g, 60)
assert not [u for u in requests[count:] if 'playtime-data' in u], 'opening pages does not download'
tick(g, 301)
assert [u for u in requests[count:] if 'playtime-data' in u] == [ROOT + 'main/manifest.json'], 'unchanged data is not downloaded'
print('Delayed check, separate file, cache refresh and unchanged version passed')

routes.clear()
g = launch()
assert hours(g) == 9.5
print('Offline restart with the downloaded database passed')

files[LIVE] = 'X' + fresh[1:]
g = launch()
assert hours(g) == baseline
print('Damaged download falls back to the packaged database')

bad = {
    'checksum': dict(sum_a=1), 'size': dict(size=len(fresh) + 1), 'schema': dict(schema=2), 'fraction': dict(version=2099010100.5),
    'foreign repository': dict(url='https://raw.githubusercontent.com/someone/else/' + 'b' * 40 + '/playtimes.tsv'),
    'moving branch': dict(url=ROOT + 'main/playtimes.tsv'), 'newer plugin needed': dict(minimum_plugin='9.0.0'),
    'older data': dict(version=2026010100), 'incomplete index': dict(body=fresh[:-20]), 'no steam rows': dict(body='a\t[[1]]\n' * 300),
}
for name, change in bad.items():
    files.pop(LIVE, None); config.clear(); publish(**change)
    g = launch(); tick(g, 601)
    assert hours(g) == baseline and LIVE not in files and 'playtimeData' not in config, name
for text in ('', '[]', '{', '<html>', '{"schema":1}'):
    routes.clear(); routes[ROOT + 'main/manifest.json'] = text
    g = launch(); tick(g, 601)
    assert hours(g) == baseline
print('Rejected:', ', '.join(bad))

publish(); fail_write.append(LIVE); files[LIVE] = 'old'
g = launch(); tick(g, 601)
assert hours(g) == baseline and files[LIVE] == 'old' and 'playtimeData' not in config
fail_write.clear()
tick(g, 301)
assert hours(g) == 9.5
print('Write failure keeps the old database and is retried')

main = main.replace('local DATA_VERSION = ', 'local DATA_VERSION = 9')
g = launch()
assert hours(g) == baseline
print('A newer packaged snapshot wins over an older download')
