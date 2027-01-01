const fs=require('fs'),assert=require('assert/strict'),{JSDOM}=require('../../checks/node_modules/jsdom')
const dom=new JSDOM('<div id="appHubAppName">Bully</div><div id="game_area_purchase"></div>',{url:'https://store.steampowered.com/app/12200/',runScripts:'outside-only',pretendToBeVisual:true})
const w=dom.window,d=w.document,sleep=ms=>new Promise(r=>setTimeout(r,ms))
const shadow=w.Element.prototype.attachShadow
w.Element.prototype.attachShadow=function(opt){return shadow.call(this,{mode:'open'})}
w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
w.HTMLDialogElement.prototype.close=function(){this.open=false}
const style=w.getComputedStyle.bind(w);w.getComputedStyle=(el,p)=>p?{content:'none'}:style(el)
const calls=[]
w.MILLENNIUM_API={callable:(plugin,method)=>async params=>{
 if(method==='familyRequests'){
  const p=JSON.parse(params.data);calls.push(p)
  if(p.op==='status')return '{"configured":true}'
  return JSON.stringify({me:'a',admin:true,code:'invite',members:[{id:'a',name:'Saad'}],games:p.op==='vote'?[{app:'12200',title:'Bully',n:1,votes:[{name:'Saad',id:'a',note:p.note}]}]:[]})
 }
 return JSON.stringify(({getSettings:{region:'أوكرانيا',to:'SAR'},getFamily:{apps:{}},getRates:{rates:{UAH:12,INR:25,SAR:1}},getAlerts:[],getWish:{ids:[]},getGiveaways:{}})[method]??'')
}}
;(async()=>{try{
 await w.eval(fs.readFileSync('installer/Dist/webkit.js','utf8'));await sleep(200)
 const a=d.querySelector('#sar-price-panel').shadowRoot,r=d.querySelector('#sar-club').shadowRoot
 const click=async t=>{const b=[...r.querySelectorAll('button')].find(x=>x.textContent===t);assert(b,t);b.click();await sleep(25)}
 const native=r.querySelector('iframe')
 const before=calls.length
 a.querySelector('#club button.steam-family').click()
 assert(native.closest('dialog').open)
 assert.equal(native.src,'https://store.steampowered.com/account/familymanagement?tab=requests')
 assert.equal(calls.length,before)
 native.closest('dialog').close()
 native.closest('dialog').dispatchEvent(new w.Event('close'))
 assert(!native.hasAttribute('src'))
 console.log('PASS signed-in Steam requests route without club RPC')
 a.querySelector('#club button:not(.steam-family)').click();await sleep(40)
 r.querySelector('input').value='Saad';await click('إنشاء مجموعة')
 assert(r.querySelector('input').value==='invite')
 await click('الطلبات')
 r.querySelector('input').value='<img src=x>';await click('أطلبها للفاملي')
 assert(!r.querySelector('img')&&r.textContent.includes('<img src=x>'))
 assert(calls.find(p=>p.op==='vote'&&p.cc==='ua'&&p.app==='12200'))
 await click('إلغاء طلبي')
 assert(calls.at(-1).op==='cancel')
 console.log('PASS group, invite, vote, note escaping, region, cancel')
}finally{w.close()}})()
