import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const db=new PGlite()
await db.exec('create role anon;create role authenticated;create role service_role')
for(const path of ['setup','automatic','automatic'])await db.exec(readFileSync('family/'+path+'.sql','utf8'))
const a='76561198000000001',b='76561198000000002',c='76561198000000003'
const verifier='1'.repeat(64),hash=createHash('sha256').update(verifier).digest('hex')
async function issue(sid){
 await db.exec('set role service_role')
 const code=(await db.query('select public.sar_steam_issue($1,$2) code',[sid,hash])).rows[0].code
 await db.exec('set role anon')
 return code
}
async function call(account,token,extra={}){
 const p={account,token,op:'list',group:'1234',roster:[b,a],name:'User',...extra}
 return (await db.query('select public.sar_family_auto($1::jsonb) result',[JSON.stringify(p)])).rows[0].result
}
const auth={op:'connect',code:await issue(a),verifier}
await assert.rejects(db.query('select public.sar_steam_issue($1,$2)',[a,hash]))
assert.equal((await call(b,null,auth)).error,'verify')
assert.equal((await call(a,null,{...auth,verifier:'wrong'})).error,'verify')
const alice=await call(a,null,auth)
assert(alice.token&&alice.automatic&&!alice.code)
assert.equal((await call(a,null,auth)).error,'verify')
assert.equal((await call(a,alice.token,{op:'invite'})).error,'invalid')
assert.equal((await call(a,alice.token,{op:'vote',roster:[a,c],scope:alice.scope,app:'10',title:'Game'})).error,'changed')
await call(a,alice.token,{op:'vote',scope:alice.scope,app:'10',title:'Game'})
const bob=await call(b,null,{...auth,code:await issue(b),roster:[a,b]})
assert.equal(bob.games[0].title,'Game')
assert.equal(bob.members.length,2)
assert.equal((await call(c,null,{...auth,code:await issue(c)})).error,'roster')
assert.equal((await call(c,alice.token)).error,'session')
assert.equal((await call(a,alice.token,{roster:[a,c]})).games.length,0)
assert.equal((await call(b,bob.token,{group:'4321'})).games.length,0)
assert((await call(a,alice.token,{op:'leave'})).left)
assert.equal((await call(a,alice.token)).error,'session')
console.log('PASS verified identity, one-time redemption, shared votes, roster isolation, outsider denied, disconnect')
await db.close()
