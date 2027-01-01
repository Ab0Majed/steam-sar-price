import {callable} from '@steambrew/webkit'
import {reply} from './reply'
import {appIdOf} from './family'
import {format} from './prices'

const rpc=callable<[{data:string}],string>('familyRequests')
type Vote={id:string,name:string,note:string}
type Game={app:string,title:string,votes:Vote[],n:number,completed?:string}
type Board={scope?:string,automatic?:boolean,me:string,admin:boolean,alerts:boolean,code?:string,games:Game[],members:Vote[],prices:Record<string,{off:number,value?:number}>,to:string}
const errors:Record<string,string>={
 changed:'تغيّرت عضوية العائلة. حدّث القائمة قبل التصويت.',verify:'تعذّر تأكيد الحساب. اربط نفس الحساب المفتوح في Steam.',roster:'ما حصلنا العائلة. تأكد من اتصال Steam وعضويتك.', 
 http0:'لم يصل رد من خادم الفاملي. حاول مجددًا.',response:'استلمنا ردًا غير متوقع من خادم الفاملي.',
 http401:'رفض الخادم مفتاح الإضافة (401).',http403:'رفض الخادم صلاحية الوصول (403).',http404:'خدمة طلبات الفاملي غير موجودة (404).',http429:'طلبات كثيرة، انتظر قليلًا (429).',
 setup:'لم يتم ربط قاعدة الفاملي بهذه النسخة بعد.',busy:'المزامنة جارية، حاول بعد لحظات.',loading:'انتظر تحميل مكتبة Steam ثم أعد المحاولة.',
 session:'انتهت العضوية. اطلب دعوة جديدة.',invite:'الدعوة غير صالحة أو استُخدمت من قبل.',full:'المجموعة مكتملة.',limit:'وصلت المجموعة إلى 50 طلبًا نشطًا.',
 name:'اختر اسمًا مختلفًا بين حرف و24 حرفًا.',network:'تعذر الاتصال. تحقق من الإنترنت وحاول مجددًا.',done:'اللعبة موجودة في سجل المكتمل.'
}
function node<K extends keyof HTMLElementTagNameMap>(parent:Node,tag:K,text='',cls=''){
 const el=document.createElement(tag);el.textContent=text;el.className=cls;parent.appendChild(el);return el
}
function button(parent:Node,label:string,fn:()=>void,cls=''){
 const b=node(parent,'button',label,cls);b.type='button';b.onclick=fn;return b
}
function field(parent:Node,label:string,max:number){
 const input=node(parent,'input');input.placeholder=label;input.maxLength=max;input.setAttribute('aria-label',label);return input
}
export function startClub(anchor:HTMLElement, region:()=>{cc:string,to:string}){
 let board:Board|undefined, joined=false, busy=false, page='games'
 let auth='', hasFamily=false, automatic=false
 const storageKey='sar-family-verifier'
 let callback=/^#sar-family=([a-f0-9-]{36})$/.exec(location.hash)?.[1]
 if(callback)history.replaceState(history.state,'',location.pathname+location.search)
 const host=node(document.body,'div');host.id='sar-club'
 const root=host.attachShadow({mode:'closed'})
 node(root,'style',`
 *{box-sizing:border-box}dialog{color:#e6f2ff;background:var(--sar-surface,#132333);border:1px solid #395069;border-radius:var(--sar-round,15px);width:min(530px,94vw);max-height:82vh;padding:21px;box-shadow:0 22px 90px #0009;direction:rtl;font:14px/1.6 "Segoe UI",Tahoma,sans-serif}
 dialog::backdrop{background:#020b16ac}header,nav,footer{display:flex;gap:7px;align-items:center;flex-wrap:wrap}header{justify-content:space-between;font-size:19px;font-weight:700}nav{margin:16px 0}footer{margin-top:9px}
 input,button{font:inherit;color:#deecfa;background:#233e55;border:1px solid #ffffff12;border-radius:6px;padding:6px 12px}button{cursor:pointer}button:hover{background:#345b79}
 input{width:100%;background:#0a1725;margin:6px 0;padding:9px}button.active{color:#052f30;background:#6ce0c5;font-weight:650}article{padding:13px;background:#0e1b2a;margin:10px 0;border-radius:10px;overflow-wrap:anywhere}
 a{font-size:16px;color:#99d6ff;text-decoration:none;font-weight:650}a:hover{text-decoration:underline}small,p{color:#abc1d3;font-size:13px}strong{color:#83e7c1}output{display:block;color:#ffcc83;position:sticky;top:0;background:#132333}bdi{display:block;margin-top:7px}button.danger{color:#ffb3ac}
 `)
 const dialog=node(root,'dialog')
 const head=node(dialog,'header','طلبات وتصويت الفاملي')
 button(head,'إغلاق',()=>dialog.close())
 const status=node(dialog,'output')
 const body=node(dialog,'section')
 // Steam resolves membership and permissions in its own signed-in page.
 const steam=node(root,'dialog')
 steam.style.cssText='width:min(1120px,96vw);max-height:94vh;padding:14px'
 const bar=node(steam,'header','طلبات Steam Families')
 const direct=node(bar,'a','فتح في المتجر ↗')
 direct.href='https://store.steampowered.com/account/familymanagement?tab=requests'
 direct.target='_top'
 button(bar,'إغلاق',()=>steam.close())
 const hint=node(steam,'p','يعرض Steam طلبات عائلتك حسب صلاحية حسابك. إذا ما ظهرت الصفحة، اختر «فتح في المتجر».')
 const frame=node(steam,'iframe')
 frame.title='طلبات عائلة Steam'
 frame.style.cssText='display:block;width:100%;height:70vh;border:0;border-radius:8px;background:#111923'
 frame.onload=()=>{
  if(!steam.open)return
  const doc=frame.contentDocument
  if(!doc?.body?.childElementCount)hint.textContent='تعذّر العرض هنا. اختر «فتح في المتجر» لعرض طلبات عائلتك.'
 }
 steam.onclose=()=>frame.removeAttribute('src')
 button(anchor,'طلبات عائلة Steam',()=>{
  hint.textContent='يعرض Steam طلبات عائلتك حسب صلاحية حسابك. إذا ما ظهرت الصفحة، اختر «فتح في المتجر».'
  steam.showModal()
  frame.src=direct.href
 },'steam-family')
 const launch=button(anchor,'ربط عائلتي والتصويت',()=>open())
 anchor.prepend(launch)
 const quick=button(anchor.parentElement!.parentElement!.querySelector('.bar')!,'♡',()=>open())
 quick.title='تصويت المجموعة الخاصة';quick.style.cssText='font-size:23px;display:none'
 const action=document.createElement('button')
 action.id='sar-club-request';action.style.cssText='width:100%;padding:6px;border-radius:5px;border:1px solid #396080;background:#203f58;color:#91dbff;cursor:pointer;margin:5px 0 7px;font-weight:bold'
 function mount(){
  const app=appIdOf(location.href)
  const target=document.querySelector('#sar-deal')||document.querySelector('#game_area_purchase')
  if(!board||!app||!target||document.querySelector('#sar-family-banner')){action.remove();return}
  const game=board.games.find(g=>g.app===app)
  if(game?.completed){action.remove();return}
  const label=game?.votes.some(v=>v.id===board?.me)?'✓ طلبتها للفاملي · عرض الطلب':'♡ أطلبها للفاملي'
  if(action.textContent!==label)action.textContent=label
  if(!action.isConnected)target.id==='sar-deal'?target.after(action):target.before(action)
  action.onclick=()=>open()
 }
 function open(){
  page='games';status.textContent='';render();if(!dialog.open)dialog.showModal()
  void check()
 }
 async function connect(){
  if(!hasFamily||!auth){status.textContent=errors.roster;return}
  try{
   status.textContent='جارٍ التحقق من خدمة الربط…'
   if(!reply(await rpc({data:'{"op":"ready"}'}))?.ready){status.textContent='خدمة ربط Steam غير متاحة حاليًا. جرّب لاحقًا.';return}
   const hex=(a:Uint8Array)=>Array.from(a,n=>n.toString(16).padStart(2,'0')).join('')
   const verifier=hex(crypto.getRandomValues(new Uint8Array(32)))
   const challenge=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))))
   sessionStorage.setItem(storageKey,verifier)
   location.assign(auth+'?challenge='+challenge)
  }catch{status.textContent=errors.verify}
 }
 function linkFamily(){
  node(body,'p','يؤكد Steam حسابك. نرسل اسمك ومعرّف العائلة ومعرّفات أعضائها لخادم التصويت. تظهر أصواتك وملاحظاتك للأعضاء المرتبطين بنفس القائمة. عند تغيّر الأعضاء تبدأ لوحة جديدة.')
  button(body,'ربط عائلتي عبر Steam',connect,'active')
 }
 async function check(){
  try{
   const state=reply(await rpc({data:'{"op":"status"}'}))
   if(state?.error==='loading'){setTimeout(check,5000);if(dialog.open)status.textContent=errors.loading;return}
   if(state?.error==='busy'){setTimeout(check,1500);return}
   automatic=!!state?.automatic
   hasFamily=!!state?.steam
   auth=state?.auth==='https://gcrlioqkhlbhbnsceqiu.supabase.co/functions/v1/steam-family'?state.auth:''
   joined=!!state?.joined
   if(callback){
    const code=callback;callback=undefined
    const verifier=sessionStorage.getItem(storageKey);sessionStorage.removeItem(storageKey)
    if(!dialog.open)dialog.showModal()
    render()
    if(!verifier){status.textContent=errors.verify;return}
    await send('connect',{code,verifier});return
   }
   if(state?.enabled)await send('list')
   else if(dialog.open){if(joined)render();if(!state?.configured)status.textContent=errors.setup}
  }catch{status.textContent=errors.network}
 }
 async function send(op:string,extra:Record<string,unknown>={}){
  if(busy)return
  busy=true;status.textContent='جارٍ التحديث…'
  try{
   const result=reply(await rpc({data:JSON.stringify({op,scope:board?.scope,...region(),...extra})}))
   if(!result||result.error){
    if(result?.error==='session'||result?.error==='roster'){board=undefined;joined=result.error==='roster';render()}
    status.textContent=errors[result?.error]||(/^http[0-9]+$/.test(result?.error)?'تعذر إكمال الطلب · HTTP '+result.error.slice(4):'تحقق من المدخلات ثم حاول مجددًا.');return
   }
   if(result.paused||result.left){board=undefined;joined=!!result.paused;dialog.close()}
   else{
    result.games=Array.isArray(result.games)?result.games:[]
    result.games.forEach((g:Game)=>{if(!Array.isArray(g.votes))g.votes=[]})
    board=result;joined=true;automatic=!!result.automatic
   }
   status.textContent='';render()
  }catch{status.textContent=errors.network}finally{busy=false}
 }
 function render(){
  body.replaceChildren();mount()
  quick.style.display=board?'grid':'none'
  launch.textContent=board?.automatic?'طلبات وتصويت عائلتي':board?'فتح تصويت المجموعة':'ربط عائلتي والتصويت'
  const b=board
  if(!b){
   if(!joined)linkFamily()

   if(joined){button(body,'استئناف المزامنة',()=>send('resume'),'active');if(automatic)button(body,'فصل ربط Steam',()=>send('disconnect'));return}
   const manual=node(body,'details')
   node(manual,'summary','مجموعة منفصلة بدعوة')
   node(manual,'p','يشارك الأعضاء الاسم المختار والطلبات والملاحظات. تبقى مكتبة Steam على جهازك.')
   const name=field(manual,'اسمك في المجموعة',24)
   const code=field(manual,'رمز الدعوة للانضمام',36);code.dir='ltr'
   const row=node(manual,'footer')
   button(row,'انضمام',()=>send('join',{name:name.value.trim(),code:code.value.trim()}),'active')
   button(row,'إنشاء مجموعة',()=>{page='people';void send('create',{name:name.value.trim()})})
   return
  }
  const nav=node(body,'nav')
  for(const [key,text] of [['games','الطلبات'],['history','المكتمل'],['people','الأعضاء']])
   button(nav,text,()=>{page=key;render()},page===key?'active':'')
  button(nav,'تحديث',()=>send('list'))
  if(page==='people'){
   if(!b.automatic)linkFamily()
   else node(body,'p','الأعضاء الذين ربطوا حساباتهم بهذه القائمة. فصل الحساب يوقف الربط على هذا الجهاز وتبقى الأصوات المسجلة.')
   if(b.admin){
    node(body,'p','رمز خاص بعضو واحد. ينتهي بعد 24 ساعة أو عند إنشاء رمز جديد.')
    if(b.code){
     const invite=field(body,'رمز الدعوة',36);invite.value=b.code;invite.readOnly=true;invite.dir='ltr'
     button(body,'نسخ الرمز',async()=>{invite.select();try{await navigator.clipboard.writeText(invite.value);status.textContent='تم النسخ'}catch{status.textContent='اضغط Ctrl+C لنسخ الرمز المحدد'}})
    }
    button(body,'دعوة جديدة',()=>send('invite'))
   }
   for(const m of b.members){
    const line=node(body,'article',m.name+(m.id===b.me?' · أنت':''))
    if(b.admin&&m.id!==b.me)button(line,'إزالة',()=>confirm('إزالة هذا العضو؟')&&send('kick',{member:m.id}),'danger')
   }
   const row=node(body,'footer')
   button(row,b.alerts?'إيقاف تنبيهات الخصم':'تشغيل تنبيهات الخصم',()=>send('alerts',{alerts:!b.alerts}))
   button(row,'إيقاف المزامنة',()=>send('pause'))
   button(row,b.automatic?'فصل الحساب':b.admin?'حذف المجموعة':'مغادرة',()=>confirm(b.automatic?'فصل الحساب والرجوع للمجموعة السابقة؟':b.admin?'حذف المجموعة وجميع طلباتها للجميع؟':'مغادرة المجموعة وإزالة أصواتك؟')&&send('leave'),'danger')
   return
  }
  const app=appIdOf(location.href), title=document.querySelector('#appHubAppName')?.textContent?.trim()
  if(page==='games'&&app&&title&&!b.games.some(g=>g.app===app)&&!document.querySelector('#sar-family-banner')){
   const box=node(body,'article');node(box,'strong',title)
   const note=field(box,'ملاحظة اختيارية',160)
   button(box,'أطلبها للفاملي',()=>send('vote',{app,title:title.slice(0,150),note:note.value.trim()}),'active')
  }
  const games=b.games.filter(g=>!!g.completed===(page==='history'))
  if(!games.length)node(body,'p',page==='games'?'ما فيه طلبات حاليًا. افتح صفحة أي لعبة لإضافتها.':'ما فيه طلبات مكتملة حتى الآن.')
  for(const g of games){
   if(!/^\d+$/.test(g.app))continue
   const box=node(body,'article'),link=node(box,'a',g.title)
   link.href='https://store.steampowered.com/app/'+g.app+'/'
   const p=b.prices?.[g.app]
   node(box,'bdi',g.completed?'توفرت في '+new Date(g.completed).toLocaleDateString('ar-SA-u-ca-gregory'):[g.n+' أصوات',p?.value!=null?format(p.value,b.to):'',p?.off?'خصم '+p.off+'%':''].filter(Boolean).join(' · '))
   for(const v of g.votes)node(box,'bdi',v.name+(v.note?' — '+v.note:''))
   if(g.completed)continue
   const mine=g.votes.find(v=>v.id===b.me)
   const row=node(box,'footer')
   button(row,mine?'إلغاء طلبي':'أنا أبيها بعد',()=>send(mine?'cancel':'vote',{app:g.app,title:g.title}),mine?'':'active')
   button(row,mine?'تعديل الملاحظة':'تصويت مع ملاحظة',()=>{
    const note=field(box,'ملاحظة',160);note.value=mine?.note||'';note.focus()
    button(box,'حفظ',()=>send('vote',{app:g.app,title:g.title,note:note.value.trim()}))
   })
   button(row,'تم الشراء',()=>confirm('نقل اللعبة إلى المكتمل للجميع؟')&&send('done',{app:g.app}))
  }
 }
 setInterval(()=>{
  if(dialog.open&&board&&page==='games'&&!document.hidden&&!root.querySelector('input')&&!busy)void send('list')
 },120000)
 void check()
 return {mount,changed:()=>{if(board)void send('list')}}
}
