// Deploy with --no-verify-jwt. Only Valve-signed callbacks may issue login codes.
const provider='https://steamcommunity.com/openid/login'
const origin=Deno.env.get('SUPABASE_URL')!
const endpoint=origin+'/functions/v1/steam-family'
const ns='http://specs.openid.net/auth/2.0'
const redirect=(location:string)=>new Response(null,{status:302,headers:{location,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}})
Deno.serve(async req=>{
 const q=new URL(req.url).searchParams
 if(req.method==='GET'&&q.get('ready')==='1')return new Response('ready')
 const challenge=q.get('challenge')||''
 const fail=()=>new Response('Steam verification failed. Return to Steam SAR and retry.',{status:400})
 if(req.method!=='GET'||!/^[a-f0-9]{64}$/.test(challenge)||new Set(q.keys()).size!==Array.from(q.keys()).length)return fail()
 const callback=endpoint+'?challenge='+challenge
 if(!q.has('openid.mode')){
  const id=ns+'/identifier_select'
  return redirect(provider+'?'+new URLSearchParams({'openid.ns':ns,'openid.mode':'checkid_setup','openid.return_to':callback,'openid.realm':origin+'/','openid.identity':id,'openid.claimed_id':id}))
 }
 const id=q.get('openid.claimed_id')||''
 const sid=/^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/.exec(id)?.[1]
 const signed=(q.get('openid.signed')||'').split(',')
 const stamp=Date.parse((q.get('openid.response_nonce')||'').slice(0,20))
 if(!sid||q.get('openid.mode')!=='id_res'||q.get('openid.ns')!==ns||q.get('openid.identity')!==id||
  q.get('openid.op_endpoint')!==provider||q.get('openid.return_to')!==callback||
  !Number.isFinite(stamp)||Math.abs(Date.now()-stamp)>300000||
  !['identity','claimed_id','return_to','response_nonce','op_endpoint','assoc_handle'].every(k=>signed.includes(k)))return fail()
 q.delete('challenge')
 q.set('openid.mode','check_authentication')
 const check=await fetch(provider,{method:'POST',body:q,redirect:'error'})
 if(!check.ok||!/^is_valid:true\r?$/m.test(await check.text()))return fail()
 const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
 const result=await fetch(origin+'/rest/v1/rpc/sar_steam_issue',{method:'POST',redirect:'error',
  headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
  body:JSON.stringify({sid,challenge})})
 if(!result.ok)return fail()
 const code=await result.json()
 if(!/^[a-f0-9-]{36}$/.test(code))return fail()
 return redirect('https://store.steampowered.com/#sar-family='+code)
})
