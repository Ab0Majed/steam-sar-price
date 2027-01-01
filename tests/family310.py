from pathlib import Path
import json,re
from lupa.lua54 import LuaRuntime,lua_type
lua=LuaRuntime()
g=lua.globals()
state={}
requests=[]
def unwrap(x):
 if lua_type(x)!='table':return x
 d={k:unwrap(v) for k,v in x.items()}
 return list(d.values()) if d and 1 in d else d
def post(url,opt):
 assert opt.method=='POST' and opt.headers.apikey=='test' and opt.headers['Content-Type']=='application/json'
 payload=opt.data
 p=json.loads(payload)['p']
 if url.endswith('/sar_family_auto'):
  assert p['account']=='76561198000000001' and 'library' not in p
  if p['op']=='leave':return lua.table(status=200,body='{"left":true}')
  assert p['group']=='124' and len(p['roster'])==2
  assert p['op']=='connect' or p['token']=='auto-session'
  return lua.table(status=200,body='{"me":"member","automatic":true,"token":"auto-session","games":[]}')
 assert 'account' not in p and 'library' not in p
 requests.append(p)
 result=dict(me='member1',members=[dict(name='Saad',id='member1')],games=[])
 if p['op']=='create':result['token']='private'
 else:
  assert p['token']=='private'
  result['games']=[dict(app='12200',title='Bully',votes=[dict(id='member2',name='Turki',at='today')])]
 return lua.table(status=200,body=json.dumps(result))
def get(url,*args):
 if 'appdetails' in url:
  assert 'cc=ua' in url
  return lua.table(status=200,body='{"12200":{"data":{"price_overview":{"currency":"UAH","final":12000,"discount_percent":50}}}}')
g.get,g.post,g.encode=get,post,lambda x:json.dumps(unwrap(x))
g.save,g.read=state.__setitem__,state.get
lua.execute("""
now=1700000000
os.time=function()return now end
package.loaded.http={get=get,request=post}
package.loaded.logger={warn=function()end,info=function()end}
package.loaded.utils={read_file=function()end,get_backend_path=function()return 'plugin/backend' end}
package.loaded.fs={parent_path=function()return 'plugin' end}
package.loaded.json={encode=encode}
package.loaded.millennium={config={get=read,set=save}}
""")
code=re.sub('local club = .*','local club = {url="https://example.invalid",key="test"}',Path('backend/main.lua').read_text('utf8'),count=1)
lua.execute(code)
g.getRates=lambda:'{"rates":{"UAH":12,"SAR":1}}'
def call(op):return json.loads(g.familyRequests(json.dumps(dict(op=op,cc='ua',to='SAR',name='Saad'))))
assert call('status')['error']=='loading'
g.setFamily('{"account":"123","apps":{},"total":2}')
assert not call('status')['enabled'] and not requests
assert 'token' not in call('create')
assert call('list')['prices']['12200']['value']==10
notices=json.loads(g.pollAlerts())
assert len(notices)==2 and 'Turki' in notices[0]['club']
g.setFamily('{"account":"123","apps":{"12200":"Friend"},"total":2}')
g.now+=125
g.pollAlerts()
assert requests[-1]['op']=='done'
call('pause')
n=len(requests)
g.now+=180
g.pollAlerts()
assert len(requests)==n
g.setFamily('{"account":"234","apps":{},"total":2}')
assert not call('status')['joined']
print('PASS account isolation, session, notifications, UAH to SAR, family completion, pause')

sid='76561198000000001'
g.setFamily(json.dumps(dict(account=sid,apps={},steam=dict(group='124',roster=[sid,'76561198000000002'],name='A'))))
assert call('status')['steam']
call('create')
r=json.loads(g.familyRequests(json.dumps(dict(op='connect',verifier='x'*64,code='a'*36))))
assert r['automatic'] and 'token' not in r
assert call('list')['automatic']
g.setFamily(json.dumps(dict(account=sid,apps={})))
assert call('list')['error']=='roster'
assert call('disconnect')['left']
assert not call('status')['automatic'] and call('status')['joined']
print('PASS automatic Steam board and restore manual membership')
