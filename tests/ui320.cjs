const fs=require('fs'),assert=require('assert/strict'),{JSDOM}=require('../../checks/node_modules/jsdom')
const dom=new JSDOM('<div id="appHubAppName">Game</div><div id="game_area_purchase"></div>',{url:'https://store.steampowered.com/app/12200/',runScripts:'outside-only',pretendToBeVisual:true})
const w=dom.window,d=w.document,sleep=ms=>new Promise(r=>setTimeout(r,ms))
d.body.insertAdjacentHTML('afterbegin',`<meta itemprop="priceCurrency" content="INR"><div id="application_config" data-config='{"COUNTRY":"IN"}'></div><div data-featuretarget="apppage-store-browse-cache" data-props='{"rgPayloads":[{"rgStoreItems":[{"appid":12200,"best_purchase_option":{"final_price_in_cents":10000}}]}]}'></div>`)
const popup=new JSDOM('<header></header><footer></footer>').window
w.g_PopupManager={GetPopups:()=>[{window:popup}]}
const bars=[popup.document.querySelector('header'),popup.document.querySelector('footer')]
bars.forEach(el=>el.getBoundingClientRect=()=>({width:1024,height:40}))
popup.document.elementsFromPoint=(x,y)=>[bars[Number(y>500)]]
const style=w.getComputedStyle.bind(w);w.getComputedStyle=(el,p)=>p?{content:'none'}:style(el)
const api=w.setTimeout.bind(w);w.setTimeout=(f,n,...args)=>api(f,n===1800?35:n===400?20:n,...args)
let job,answer,theme='{}',owner=1,change=[],notify=false
w.SP_REACT={createElement:()=>({})};w.MILLENNIUM_BACKEND_IPC={postMessage(){}}
w.App={m_CurrentUser:{strSteamID:'76561197960265740'}}
w.friendStore={m_FriendsUIFriendStore:{GetPlayer:id=>({displayname:id===1?'Turki':id===2?'Fahad':'ReZx'})}}
const dlc=(id)=>({unAppID:id,strName:'Expansion '+id})
w.SteamClient={FamilySharing:{
 GetAvailableLenders:async()=>[1,2,3].map(n=>({steamid:String(76561197960265728n+BigInt(n)),bPreferred:owner===n,vecDLC:n!==2?[dlc(111)]:[dlc(111),dlc(112)]})),
 SetPreferredLender:async(app,id)=>{change.push([app,id]);owner=id;return 1}
}}
w.MILLENNIUM_API={definePlugin:f=>f,callable:(plugin,method)=>async params=>{
 if(method==='sarDesktop'){
 const p=JSON.parse(params.data)
 if(p.op==='theme')return theme
 if(p.op==='save'){theme=p.value;return {ok:true}}
 if(p.op==='notify'){notify=p.enabled??notify;return {enabled:notify}}
 if(p.op==='query'){job={...p,key:'2'};answer=null;return {key:'2'}}
 if(p.op==='tick'){let v={job,theme};job=null;return v}
 if(p.op==='return'){answer=p.value;return {}}
 if(p.op==='read')return answer||{}
 }
 return JSON.stringify(({getSettings:{region:'الهند',to:'SAR'},getFamily:{apps:{12200:'Turki'}},getRates:{rates:{INR:25,SAR:1}},getAlerts:[],getWish:{ids:[]},getGiveaways:{},familyRequests:{}})[method]??'')
}}
;(async()=>{try{
 for(const name of ['index','webkit'])await w.eval(fs.readFileSync('installer/Dist/'+name+'.js','utf8'))
 await sleep(420)
 const panel=d.querySelector('#sar-price-panel').shadowRoot,box=panel.querySelector('#design')
 const root=d.querySelector('#sar-copies').shadowRoot
 for(const name of ['ReZx','Fahad','Turki']){
  assert(d.querySelector('#sar-family-banner')?.textContent.includes(name),'banner '+name)
  assert(d.querySelector('#sar-deal')?.shadowRoot.querySelector('aside .family')?.textContent.includes(name),'deal '+name)
 }
 root.querySelector('details').open=true
 await sleep(210)
 assert.equal(root.querySelector('b')?.textContent,'Fahad',root.querySelector('output').textContent)
 assert(root.querySelector('main').textContent.includes('عند هذا المالك فقط'))
 root.querySelector('article button').click()
 assert.equal(change.length,0)
 root.querySelector('article footer button').click()
 await sleep(160)
 assert.deepEqual(change,[[12200,2]])
 assert(root.querySelector('article strong').textContent.includes('المفضلة'))
 assert(!d.querySelector('#sar-appearance-store'))
 panel.querySelector('#b').click()
 box.querySelector('details').open=true
 const top=[...panel.querySelectorAll('details[name="sar-main"]')]
 assert.equal(top.length,6)
 for(const row of top){
  row.querySelector('summary').click()
  await sleep(25)
  assert.deepEqual(top.filter(x=>x.open),[row])
 }
 box.querySelector('summary').click()
 await sleep(30)
 const nested=box.querySelector('.brewCard details')
 nested.open=true
 await sleep(25)
 assert(nested.open&&box.querySelector('details').open)
 nested.open=false
 console.log('PASS six exclusive sections and nested disclosure')
 assert.equal(panel.querySelectorAll('.links a').length,4)
 assert(panel.querySelectorAll('.fold').length>=6)
 assert.equal(box.querySelectorAll('#name optgroup option').length,10)
 const input=box.querySelector('#name')
 const urls=[]
 w.SteamClient.URL={ExecuteSteamURL:u=>urls.push(u)}
 let installed=[]
 let prompt,downloads=0
 w.SP_REACT.createElement=(_,props)=>props
 w.MILLENNIUM_API.ConfirmModal=()=>{}
 w.MILLENNIUM_API.showModal=props=>{prompt=props;return {Close(){}}}
 w.MILLENNIUM_API.ffi=(plugin,method)=>async(...args)=>{
  assert.equal(plugin,'core')
  if(method==='Core_FindAllThemes')return installed
  if(method==='Core_IsThemeInstalled')return installed.length>0
  if(method==='Core_GetThemeFromGitPair')return installed[0]
  assert.equal(method,'Core_InstallTheme')
  assert.deepEqual(args,['SaiyajinK','Minimal-Dark-for-Steam'])
  downloads++
  installed=[{native:'minimal-dark',data:{github:{owner:'SaiyajinK',repo_name:'Minimal-Dark-for-Steam'}}}]
  return {success:true}
 }
 function choose(value){input.value=value;input.dispatchEvent(new w.Event('input',{bubbles:true}))}
 choose('F4XgbtTW4x5CJmi5DUK3')
 assert.equal(box.querySelector('#brewID').value,input.value)
 assert(box.querySelector('#preview').href.endsWith('/theme/'+input.value))
 box.querySelector('#useBrew').click();await sleep(420)
 assert.equal(urls.length,0)
 assert.equal(downloads,0)
 prompt.onCancel();await sleep(1450)
 assert.equal(downloads,0)
 assert.equal(urls.length,0)
 box.querySelector('#useBrew').click();await sleep(380)
 await prompt.onOK();await sleep(1670)
 assert.equal(downloads,1)
 assert.equal(urls.pop(),'steam://millennium/settings/themes/enable/minimal-dark')
 let copied=''
 Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async value=>{copied=value}}})
 box.querySelector('#installBrew').click();await sleep(90)
 assert.equal(copied,'F4XgbtTW4x5CJmi5DUK3')
 assert.equal(urls.pop(),'steam://millennium/settings/themes')
 installed=[{native:'minimal-dark',data:{github:{owner:'SaiyajinK',repo_name:'Minimal-Dark-for-Steam'}}}]
 box.querySelector('#useBrew').click();await sleep(420)
 assert.equal(urls.pop(),'steam://millennium/settings/themes/enable/minimal-dark')
 assert.equal(JSON.parse(theme).enabled,false)
 assert.equal(downloads,1)
 assert.equal(JSON.parse(theme).brew,input.value)
 box.querySelector('#reset').click();await sleep(90)
 assert.equal(urls.pop(),'steam://millennium/settings/themes/disable')
 console.log('PASS SteamBrew catalog, absent theme, installed activation and reset')
 const tinted=d.createElement('div')
 tinted.style.backgroundColor='rgb(12, 44, 68)'
 tinted.getBoundingClientRect=()=>({width:1200,height:440})
 d.body.append(tinted)
 const art=tinted.cloneNode()
 art.style.backgroundImage='url("cover.jpg")'
 art.getBoundingClientRect=tinted.getBoundingClientRect
 d.body.append(art)
 let probes=0,passes=0
 d.elementsFromPoint=(x,y)=>{if(y===w.innerHeight*.2&&x===w.innerWidth*.35)passes++;probes++;return [art,tinted]}
 const chat=new JSDOM('<div class="FriendsListContent"><div class="friendsListSectionTitle"><div class="socialSearchContainer"></div></div><div class="friendlistListContainer"><span>friend</span></div><div class="chatRoomListContainer"></div></div>').window
 w.g_PopupManager.GetPopups=()=>[{window:popup},{window:chat}]
 choose('Custom')
 await sleep(140)
 assert.equal(JSON.parse(theme).name,'Custom')
 assert(!tinted.hasAttribute('data-sar-tint'))
 assert(d.querySelector('#sar-appearance-store').textContent.includes('.tab_row_item'))
 assert(!art.hasAttribute('data-sar-tint'))
 const chromeCSS=popup.document.querySelector('#sar-appearance-desktop').textContent
 for(const selector of ['.PageListColumn','.mSrabfQ3MsQ-','.kwxrGJQL5-4-','.mF7P-GaWW84-::before'])
  assert(chromeCSS.split('}').some(rule=>rule.includes('.MillenniumSettings')&&rule.includes(selector)))
 assert(!d.querySelector('#sar-appearance-store').textContent.includes('.MillenniumSettings'))
 assert(chromeCSS.includes('.VqBHOVNze5M- ._36OzmTZ5Kwo-')&&chromeCSS.includes('.h6ztqgqtW-M-'))
 const fold=chat.document.querySelector('[data-sar-fold]')
 assert(fold)
 fold.click();assert(chat.document.querySelector('[data-sar-folded]'))
 fold.click();assert(!chat.document.querySelector('[data-sar-folded]'))
 fold.click()
 const initial=probes,priorPasses=passes
 for(let i=0;i<100;i++){
  w.dispatchEvent(new w.Event('pointerover'))
  w.dispatchEvent(new w.Event('scroll'))
 }
 await sleep(180)
 assert.equal(probes,initial)
 await sleep(160)
 assert.equal(probes,initial)
 console.log('PASS friends toggle and 100 scroll/hover pairs, zero additional theme scans')

 choose('Custom')
 box.querySelector('#bg').value='#000000'
 box.querySelector('#bg').dispatchEvent(new w.Event('input',{bubbles:true}))
 const accent=box.querySelector('#accent')
 accent.value='#ab1234';accent.dispatchEvent(new w.Event('input',{bubbles:true}))
 box.querySelector('details').open=false
 await sleep(330)
 assert.equal(JSON.parse(theme).accent,'#ab1234')
 assert(d.querySelector('#sar-appearance-store').textContent.includes('--sar-accent:#eff7ff'))
 console.log('PASS menu, catalog, dark red contrast, seasonal panels and artwork')
 assert(popup.document.querySelector('#sar-appearance-desktop').textContent.includes('#ab1234'))
 assert.deepEqual(bars.map(el=>el.dataset.sarBar),['top','bottom'])
 assert(d.querySelector('#sar-appearance-desktop'))
 box.querySelector('#reset').click();await sleep(120)
 assert(!tinted.hasAttribute('data-sar-tint'))
 assert(!chat.document.querySelector('[data-sar-fold],[data-sar-folded]'))
 chat.close()
 w.g_PopupManager.GetPopups=()=>[{window:popup}]
 assert(!popup.document.querySelector('[data-sar-bar]'))
 assert(!d.querySelector('#sar-appearance-desktop')&&!d.querySelector('#sar-appearance-store'))
 const lib=popup.document.createElement('div')
 lib.className='jsz9DAW75D8-'
 lib.getClientRects=()=>[{}]
 popup.document.body.append(lib)
 await sleep(110)
 const arrow=popup.document.querySelector('#sar-library-panel')
 assert(arrow&&!arrow.hidden)
 const ui=arrow.shadowRoot
 ui.querySelector('#b').click()
 assert(!ui.querySelector('section').hidden)
 const nav=ui.querySelector('details[name="sar-main"]')
 nav.querySelector('summary').click();await sleep(35)
 assert(nav.open&&!ui.querySelector('#design details').open)
 ui.querySelector('#design summary').click();await sleep(35)
 assert(!nav.open&&ui.querySelector('#design details').open)
 const pick=ui.querySelector('#name')
 pick.value='Custom'
 pick.dispatchEvent(new popup.Event('input',{bubbles:true}))
 await sleep(130)
 assert.equal(JSON.parse(theme).name,'Custom')
 assert(popup.document.querySelector('#sar-appearance-desktop').textContent.includes('.txLryFC2Jig-'))
 assert.equal(popup.document.querySelectorAll('#sar-library-panel').length,1)
 w.dispatchEvent(new w.Event('focus'))
 await sleep(60)
 assert.equal(input.value,'Custom')
 ui.querySelector('#reset').click()
 await sleep(90)
 assert(!popup.document.querySelector('#sar-appearance-desktop'))
 lib.remove()
 await sleep(80)
 assert(arrow.hidden)
 console.log('PASS library arrow, custom, store sync, reset, navigation')
 box.querySelector('#libraryNotify').click();await sleep(30)
 assert(notify)
 console.log('PASS bundled lender ranking, DLC, explicit preference, three owners, theme sync/reset, library toggle')
}finally{popup.close();w.close()}})()


