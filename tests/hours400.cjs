const fs=require('fs'),assert=require('assert/strict'),{JSDOM}=require('../../checks/node_modules/jsdom')
const dom=new JSDOM('<div id="appHubAppName">Dying Light 2 Stay Human: Reloaded Edition</div><div id="game_area_purchase"></div>',{url:'https://store.steampowered.com/app/534380/',runScripts:'outside-only',pretendToBeVisual:true})
const w=dom.window,d=w.document,sleep=ms=>new Promise(r=>setTimeout(r,ms))
const shadow=w.Element.prototype.attachShadow
w.Element.prototype.attachShadow=function(opt){return shadow.call(this,{mode:'open'})}
w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
w.HTMLDialogElement.prototype.close=function(){this.open=false}
const style=w.getComputedStyle.bind(w);w.getComputedStyle=(el,p)=>p?{content:'none'}:style(el)

let available=false
w.MILLENNIUM_API={callable:(_,method)=>async params=>{
 if(method==='getPlaytimes'){
  assert(params.title.startsWith('534380\t'))
  return JSON.stringify(available?{base:true,rows:[[57425,2022,24.4,49.53,102.73,43.59]]}:[])
 }
 return JSON.stringify(({getFamily:{apps:{}},getSettings:{region:'الهند',to:'SAR'},getAlerts:[],getWish:{ids:[]},getGiveaways:{},familyRequests:{}})[method]??'')
}}
const original=w.setTimeout.bind(w)
w.setTimeout=(f,t,...a)=>original(f,t===30000?80:t,...a)
;(async()=>{try{
 await w.eval(fs.readFileSync('installer/Dist/webkit.js','utf8'))
 const card=()=>d.querySelector('#sar-playtimes')
 await sleep(100);assert(!card())
 available=true;await sleep(180)
 const mounted=card()
 const values=[...mounted.shadowRoot.querySelectorAll('b')].map(x=>x.textContent)
 assert.deepEqual(values,['24½ Hours','49½ Hours','102 Hours','43½ Hours'])
 await sleep(180);assert.equal(mounted,card())
 console.log('PASS 534380 empty -> live base hours, no duplicate or redraw')
}finally{w.close()}})()
