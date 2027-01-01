from pathlib import Path
exec(Path('tests/family310.py').read_text(encoding='utf-8-sig').split('def call(op)')[0])
def call(op,**kw):return json.loads(g.sarDesktop(json.dumps(dict(op=op,**kw))))
assert call('theme')=={}
assert call('save',value='{"enabled":true}')['ok']
key=call('query',app='12200')['key']
job=call('tick')['job']
assert job['key']==key and job['app']=='12200'
call('return',key=key,value='{"rows":[]}')
assert call('read',key=key)=={'rows':[]}
assert call('read',key=key)=={}
assert not call('notify')['enabled']
assert call('notify',enabled=True)['enabled']
def update(ids):
 assert g.setFamily(json.dumps(dict(account='123',total=len(ids),apps={str(i):'Owner' for i in ids},titles={str(i):'Game' for i in ids})))
update([1])
assert not g.pollAlerts()
update([1,2])
assert json.loads(g.pollAlerts())[0]['id']=='2'
update([1,2])
assert not g.pollAlerts()
call('notify',enabled=False)
update([1,2,3])
assert not g.pollAlerts()
print('PASS local bridge and notification baseline, additions, dedup, disable')
