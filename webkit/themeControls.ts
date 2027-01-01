import {brew} from './brew'
import {applyTheme,cleanTheme,presets} from './appearance'
export function appearance(box:HTMLElement,send:(p:object)=>Promise<any>,desktop=false,initial=cleanTheme(null)){
 const document=box.ownerDocument,window=document.defaultView!
 box.innerHTML=`<label class="check"><input id="libraryNotify" type="checkbox">تنبيهي بألعاب الفاملي الجديدة</label><details class="fold" name="sar-main"><summary>المظهر والثيمات<b id="current" dir="ltr"></b></summary><style>
 .brewBox [hidden]{display:none!important}
 .brewBox .brewCard{background:#8597b211;border:1px solid #a9bedd36;border-radius:10px;padding:12px;margin:8px 0}
 .brewBox .brewCard b,.brewBox .brewCard small{display:block;margin:0 0 5px}
 .brewBox a{color:var(--sar-accent,#9ddcff);display:inline-block;padding:6px 0;text-decoration:underline}
 .brewBox .brewLinks{display:flex;justify-content:space-between;gap:6px;font-size:12px}
 .brewBox .brewCard input{box-sizing:border-box;width:100%;padding:6px;text-align:center;background:#0003;color:inherit;border:1px solid #aaa5;border-radius:5px;font:13px monospace}
 .brewBox button:disabled{opacity:.6;cursor:wait}
 </style><div class="brewBox">
 <select id="name" aria-label="الثيم" dir="ltr"></select>
 <div class="brewCard" id="brewCard" hidden>
 <b id="author" dir="ltr"></b><small id="about"></small>
 <div class="brewLinks"><a id="preview">معاينة الثيم ↗</a></div>
 <button type="button" id="useBrew">تثبيت وتفعيل</button>
 <details class="fold"><summary>التثبيت اليدوي</summary>
 <small>انسخ المعرّف والصقه في Install a theme ثم أكّد التثبيت في Millennium.</small>
 <input id="brewID" aria-label="معرّف SteamBrew" dir="ltr" readonly>
 <button type="button" id="installBrew">نسخ المعرّف وفتح Millennium</button></details>
 </div>
 <div class="brewLinks"><a href="steam://openurl_external/https://steambrew.app/themes">كل ثيمات SteamBrew ↗</a><a href="steam://millennium/settings/themes">إدارة الثيمات</a></div>
 <div id="tuning" hidden>
 <div id="custom"><label>خلفية <input type="color" id="bg"></label><label>لون رئيسي <input type="color" id="accent"></label></div>
 <details class="fold"><summary>تخصيص الواجهة</summary><label>نمط الخلفية<select id="pattern"><option value="glow">تدرج</option><option value="plain">سادة</option><option value="stars">نجوم</option></select></label>
 <label>عتامة البطاقات <input type="range" min="50" max="100" id="opacity"></label>
 <label class="check"><input type="checkbox" id="round">حواف دائرية</label>
 <label class="check"><input type="checkbox" id="motion">حركات الثيم</label></details>
 <small>يُحفظ تلقائيًا لكل نوافذ Steam المدعومة</small></div></div><button id="reset">استعادة Steam الأصلي</button><output></output></details>`
 const input=(id:string)=>box.querySelector('#'+id) as HTMLInputElement
 // Older Steam webviews may not implement the native details name group.
 const menu=box.closest('.sarMenu')
 if(menu&&!('name' in document.createElement('details'))){
  menu.addEventListener('toggle',e=>{
   const target=e.target as HTMLDetailsElement
   if(!target.open||target.getAttribute('name')!=='sar-main')return
   menu.querySelectorAll<HTMLDetailsElement>('details[name="sar-main"][open]').forEach(other=>{
    if(other!==target)other.open=false
   })
  },true)
 }
 const notify=input('libraryNotify')
 notify.disabled=true
 send({op:'notify'}).then(x=>{notify.checked=x?.enabled===true;notify.disabled=false}).catch(()=>{})
 notify.onchange=async()=>{
  notify.disabled=true
  try{notify.checked=(await send({op:'notify',enabled:notify.checked})).enabled===true}
  catch{notify.checked=!notify.checked}
  finally{notify.disabled=false}
 }
 const out=box.querySelector('output')!

 const select=box.querySelector<HTMLSelectElement>('#name')!
 const group=document.createElement('optgroup')
 group.label='SteamBrew'
 for(const item of brew)group.append(new window.Option(item.name,item.id))
 select.append(new window.Option('Steam Default',presets[0]),group,new window.Option('Custom','Custom'))
 const selected=()=>brew.find(x=>x.id===select.value)
 function display(){
  const b=selected()
  input('brewCard').hidden=!b
  input('tuning').hidden=select.value!=='Custom'
  if(!b)return
  input('author').textContent=b.name+' · '+b.owner
  input('about').textContent=b.label
  input('brewID').value=b.id
  box.querySelector<HTMLAnchorElement>('#preview')!.href='steam://openurl_external/https://steambrew.app/theme/'+b.id
 }
 function navigate(action:string){
  const url='steam://millennium/settings/themes'+action
  const client=(window as any).SteamClient?.URL
  if(client?.ExecuteSteamURL)client.ExecuteSteamURL(url)
  else {const a=document.createElement('a');a.href=url;box.append(a);a.click();a.remove()}
 }
 input('brewID').onclick=()=>input('brewID').select()
 input('installBrew').onclick=async()=>{
  stopAttempt()
  const b=selected()
  if(!b)return
  try{await window.navigator.clipboard.writeText(b.id)}
  catch{
   input('brewID').select()
   if(!document.execCommand?.('copy')){out.textContent='انسخ المعرّف المحدد يدويًا وافتح إدارة الثيمات';return}
  }
  if(selected()===b)prepare(b.id,'','تم نسخ المعرّف. اختر Install a theme والصقه هناك.')
 }
 let attempt=0
 async function ask(choice:string){
  const {key}=await send({op:'query',app:'0',choice})
  if(!key)throw Error()
  for(let i=0;i<24;i++){
   await new Promise(resolve=>window.setTimeout(resolve,250))
   const r=await send({op:'read',key})
   if(r?.error||r?.themes===null)throw Error()
   if(r?.state||Array.isArray(r?.themes))return r
  }
  throw Error()
 }
 input('useBrew').onclick=async()=>{
  const b=selected()
  if(!b)return
  const button=input('useBrew'),token=++attempt
  button.disabled=true
  out.textContent='جارٍ فحص الثيم…'
  try{
   let r=await ask(b.id)
   while(token===attempt&&selected()===b){
    if(r.state==='cancelled'){out.textContent='أُلغِي التثبيت';return}
    if(r.state==='busy'){out.textContent='يوجد تثبيت آخر قيد التنفيذ';return}
    if(r.state==='confirm'||r.state==='downloading'){
     out.textContent=r.state==='confirm'?'أكّد التثبيت في نافذة Steam':'جارٍ تنزيل '+b.name+'…'
     await new Promise(resolve=>window.setTimeout(resolve,1100))
     if(token!==attempt||selected()!==b)return
     r=await ask('status:'+b.id)
     continue
    }
    const folder=r.state==='ready'?r.folder:r.themes?.find((t:any)=>t.id===b.id)?.folder
    if(typeof folder!=='string'||!/^[a-z0-9_-][a-z0-9_.-]{0,100}$/i.test(folder))throw Error()
    prepare(b.id,'/enable/'+folder,'أُرسل طلب التفعيل إلى Millennium')
    return
   }
  }catch{if(token===attempt&&selected()===b)out.textContent='تعذّر التفعيل التلقائي. جرّب إدارة الثيمات أو التثبيت اليدوي.'}
  finally{if(token===attempt)button.disabled=false}
 }
 function stopAttempt(){attempt++;input('useBrew').disabled=false}
 function prepare(id:string,path:string,message:string){
  commit(cleanTheme({...draft,enabled:false,brew:id}),0,()=>{out.textContent=message;navigate(path)})
 }
 let saved=initial,draft=saved,revision=0,pending=false,reading=false,timer=0
 let writes=Promise.resolve()
 function draw(){
  for(const key of ['bg','accent','pattern','opacity'] as const)input(key).value=String(draft[key])
  for(const key of ['round','motion'] as const)input(key).checked=draft[key]
  select.value=draft.brew||(draft.enabled?'Custom':presets[0])
  input('current').textContent=draft.brew?'Millennium':draft.enabled?'Custom':'Steam'
  display()
  box.closest('.sarMenu')?.classList.toggle('still',!draft.motion)
  applyTheme(document,draft,desktop)
 }
 box.oninput=e=>{
  const el=e.target as HTMLInputElement
  if(el===notify||!['name','bg','accent','round','motion','pattern','opacity'].includes(el.id))return
  if(el.id==='name'){
   stopAttempt();out.textContent=''
   display()
   if(selected())return
   if(select.value===presets[0]){reset();return}
  }
  const v:any={...draft,[el.id]:el.type==='checkbox'?el.checked:el.type==='range'?+el.value:el.value}
  const disable=!!draft.brew
  commit(cleanTheme({...v,name:'Custom',enabled:true}),el.type==='range'||el.type==='color'?180:0,disable?()=>navigate('/disable'):undefined)
 }
 function commit(next:typeof saved,delay=0,after?:()=>void){
  const current=++revision
  pending=true;draft=next;draw()
  out.textContent='جارٍ تطبيق المظهر…'
  clearTimeout(timer)
  const flush=()=>{writes=writes.then(async()=>{
   if(current!==revision)return
   try{
    if(!(await send({op:'save',value:JSON.stringify(next)}))?.ok)throw Error()
    saved=next
    if(current===revision){out.textContent='تم حفظ المظهر';after?.()}
   }catch{
    if(current===revision){draft=saved;draw();out.textContent='تعذر حفظ المظهر'}
   }finally{if(current===revision)pending=false}
  })}
  if(delay)timer=window.setTimeout(flush,delay)
  else flush()
 }
 function reset(){stopAttempt();commit(cleanTheme(null),0,draft.brew?()=>navigate('/disable'):undefined)}
 input('reset').onclick=reset
 async function read(){
  if(pending||reading)return
  reading=true
  const current=revision
  try{
   const v=cleanTheme(await send({op:'theme'}))
   if(current!==revision)return
   if(JSON.stringify(saved)!==JSON.stringify(v)){saved=draft=v;draw();out.textContent=''}
   else if(v.enabled)applyTheme(document,v,desktop)
  }catch{}finally{reading=false}
 }
 if(desktop){
  draw()
  box.querySelector('details')!.open=true
  return (theme:typeof saved)=>{
   if(!pending&&JSON.stringify(theme)!==JSON.stringify(saved)){saved=draft=theme;draw();out.textContent=''}

  }
 }
 draw()
 window.setInterval(()=>{if(!document.hidden)void read()},3000)
 void read()
 window.addEventListener('focus',read)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void read()})
}

