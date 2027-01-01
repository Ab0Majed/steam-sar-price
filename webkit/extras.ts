import {callable} from '@steambrew/webkit'
import {reply} from './reply'
import {appIdOf} from './family'
import {appearance as controls} from './themeControls'
const remote=callable<[{data:string}],string>('sarDesktop')
const send=async(p:object)=>reply(await remote({data:JSON.stringify(p)}))

export const appearance=(box:HTMLElement)=>controls(box,send)

type Copy={name:string,preferred:boolean,count:number,key:string,dlc:[number,string][]}
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms))
export function copies(shared:(id:string)=>boolean,owners:(id:string,names:string)=>void){
 let preload:(()=>void)|undefined
 let id='',host:HTMLElement|undefined,epoch=0
 return ()=>{
  const app=appIdOf(location.href)
  if(app!==id){epoch++;host?.remove();host=undefined;id=app||''}
  if(!app)return
  if(host?.isConnected){if(shared(app))preload?.();return}
  const anchor=document.querySelector('#sar-family-banner,#game_area_purchase,.game_area_purchase_game_wrapper,#game_area_description')
  if(!anchor)return
  host=document.createElement('div');host.id='sar-copies'
  if(anchor.id==='sar-family-banner')anchor.after(host);else anchor.before(host)
  const root=host.attachShadow({mode:'open'})
  root.innerHTML=`<style>
   :host{display:block;margin:6px 0 7px;color:var(--sar-ink,#e5f2fc);direction:rtl;font:14px/1.6 "Segoe UI",Tahoma,sans-serif;text-align:right}
   section{background:var(--sar-surface,linear-gradient(115deg,#101d2a,#172f46));border:1px solid #87b3d042;border-radius:var(--sar-round,12px);padding:7px 12px}
   summary,button{cursor:pointer}summary{font-weight:bold}summary span{float:left;color:var(--sar-accent,#80dcce);font-size:13px}
   article{margin-top:10px;background:#020a1555;border:1px solid #ffffff10;padding:12px;border-radius:var(--sar-round,8px)}
   header{display:flex;align-items:center;flex-wrap:wrap;gap:9px}b{font-size:16px}strong{font-size:13px;color:var(--sar-accent,#82ebbf)}
   button{padding:6px 10px;border:1px solid #ffffff1a;color:white;background:#28506a;border-radius:5px;font:inherit}
   button:hover{background:#316583}button:disabled{opacity:.6}header button{margin-inline-start:auto}
   output{display:block;margin-top:9px}small{opacity:.84}a{color:var(--sar-accent,#94d9ff);text-decoration:none}a:hover{text-decoration:underline}
   li{margin:4px 0;overflow-wrap:anywhere}footer{display:flex;align-items:center;gap:12px;margin-top:13px}
  </style><section><details><summary>نسخ الفاملي والإضافات <span>مقارنة DLC</span></summary>
  <output aria-live="polite"></output><main></main><footer><button>تحديث النسخ</button><small>المصدر Steam · لا تُرسل أسماء الملاك إلى مجموعة الطلبات</small></footer></details></section>`
  const details=root.querySelector('details')!,area=root.querySelector('main')!,status=root.querySelector('output')!,refresh=root.querySelector('button')!,badge=root.querySelector('span')!
  let loading=false,loaded=false
  function add(parent:Element,tag:string,label=''){
   const el=document.createElement(tag);el.textContent=label;parent.append(el);return el
  }
  function show(rows:Copy[]){
   area.replaceChildren()
   badge.textContent=rows.length?'النسخ المتاحة · '+rows.length:'مقارنة DLC'
   if(!rows.length){status.textContent='ما ظهرت نسخ متاحة من Steam لهذه اللعبة.';return}
   const counts=new Map<number,number>()
   for(const row of rows)for(const [id] of row.dlc)counts.set(id,(counts.get(id)||0)+1)
   for(const row of rows){
    const card=add(area,'article'),header=add(card,'header')
    add(header,'b',row.name);add(header,'span',row.count+' DLC')
    if(row.preferred)add(header,'strong','✓ نسختك المفضلة')
    if(rows.length>1&&row.count===rows[0].count&&row.count>rows[rows.length-1].count)add(header,'strong','الأكثر إضافات')
    if(!row.preferred&&rows.length>1){
     const use=add(header,'button','اختيار النسخة')
     use.onclick=()=>{
      if(loading)return
      const confirm=add(card,'footer','تعيين نسخة '+row.name+' لهذه اللعبة في Steam؟')
      use.hidden=true
      add(confirm,'button','تأكيد').onclick=()=>{void load(row.key)}
      add(confirm,'button','إلغاء').onclick=()=>{confirm.remove();use.hidden=false}
     }
    }
    if(row.dlc.length){
     const more=add(card,'details'),diff=row.dlc.filter(([i])=>(counts.get(i)??0)<rows.length)
     add(more,'summary',rows.length>1?'عرض الإضافات · '+diff.length+' غير مشتركة بين كل النسخ':'عرض الإضافات')
     const ul=add(more,'ul')
     for(const [i,title] of [...row.dlc].sort(([a],[b])=>counts.get(a)!-counts.get(b)!)){
      const li=add(ul,'li'),a=add(li,'a',title) as HTMLAnchorElement
      a.href='https://store.steampowered.com/app/'+i+'/'
      if(rows.length>1)add(li,'small',counts.get(i)===1?' · عند هذا المالك فقط':counts.get(i)===rows.length?' · مشتركة':' · متاحة في '+counts.get(i)+' نسخ')
     }
    }
    if(row.count>row.dlc.length)add(card,'small','Steam لم يرجع تفاصيل جميع الإضافات.')
   }
  }
  async function load(choice?:string){
   if(loading)return
   const token=++epoch
   loading=refresh.disabled=true;area.replaceChildren();status.textContent=choice?'جارٍ حفظ الاختيار…':'جارٍ قراءة النسخ من Steam…'
   try{
    const {key}=await send({op:'query',app,choice})
    if(!key)throw Error()
    for(let i=0;i<30;i++){
     await sleep(400)
     if(token!==epoch)return
     const r=await send({op:'read',key})
     if(token!==epoch||appIdOf(location.href)!==app)return
     if(r?.error){status.textContent=r.error==='expired'?'تغيّرت قائمة النسخ. حدّثها ثم أعد الاختيار.':r.error==='unavailable'?'تعذر قراءة النسخ من Steam.':'تعذر تغيير النسخة. أغلق اللعبة وتأكد من اتصال Steam ثم حدّث النسخ.';return}
     if(Array.isArray(r?.rows)){
      loaded=true;status.textContent=r.changed?'✓ وافق Steam على تغيير النسخة.':'النسخ المتاحة لحسابك، مرتبة بعدد الإضافات.'
      const names=r.rows.map((row:Copy)=>row.name).filter(Boolean).join('، ')
      if(app&&names)owners(app,names)
      show(r.rows);return
     }
    }
    throw Error()
   }catch{status.textContent='ما وصل رد من عميل Steam. تأكد من تشغيل الإضافة ثم حدّث النسخ.'}
   finally{loading=refresh.disabled=false}
  }
  details.ontoggle=()=>{if(details.open&&!loaded)void load()}
  refresh.onclick=()=>load()
  preload=()=>{preload=undefined;if(!loaded&&!loading)void load()}
  if(shared(app))preload()
 }
}
