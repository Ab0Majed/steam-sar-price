import {callable} from '@steambrew/client'
import {reply} from '../webkit/reply'
import {applyTheme,cleanTheme} from '../webkit/appearance'
import {libraryPanel} from './libraryPanel'
import {ownerName} from './family'

import {brew} from '../webkit/brew'

// The store can request a prompt by catalog ID only. Installation always
// requires a separate confirmation in Steam's desktop UI.
type BrewItem=typeof brew[number]
type Install={id:string,state:'confirm'|'downloading'|'cancelled'|'failed'|'ready',until:number,folder?:string}
let install:Install|undefined
function requestInstall(b:BrewItem,api:any){
 const main=(window as any).PLUGIN_LIST?.core?.mainWindow||window
 if(!api.showModal||!api.ConfirmModal||!window.SP_REACT?.createElement)throw Error()
 if(install&&install.until>Date.now()&&['confirm','downloading'].includes(install.state))return {state:'busy'}
 const task:Install={id:b.id,state:'confirm',until:Date.now()+90000}
 install=task
 let modal:any
 const cancel=()=>{if(task.state==='confirm')task.state='cancelled'}
 const accept=async()=>{
  if(install!==task||task.state!=='confirm'||Date.now()>task.until)return
  task.state='downloading'
  task.until=Date.now()+120000
  modal?.Close?.()
  try{
   const call=(name:string)=>api.ffi('core',name)
   // Never overwrite an existing theme or resolve a repository from web input.
   if(!await call('Core_IsThemeInstalled')(b.owner,b.repo)){
    const r=await call('Core_InstallTheme')(b.owner,b.repo)
    if(!r?.success)throw Error()
   }
   const find=call('Core_GetThemeFromGitPair')
   while(install===task&&Date.now()<task.until){
    await new Promise(r=>setTimeout(r,1200))
    if(!await call('Core_IsThemeInstalled')(b.owner,b.repo))continue
    const t=await find(b.repo,b.owner,true)
    if(!t?.failed&&typeof t?.native==='string'&&/^[a-z0-9_-][a-z0-9_.-]{0,100}$/i.test(t.native)&&t.data?.github?.owner?.toLowerCase()===b.owner.toLowerCase()&&t.data.github.repo_name?.toLowerCase()===b.repo.toLowerCase()){
     task.folder=t.native
     task.state='ready'
     return
    }
   }
   task.state='failed'
  }catch{task.state='failed'}
 }
 try{
  modal=api.showModal(window.SP_REACT.createElement(api.ConfirmModal,{
   strTitle:'تثبيت وتفعيل '+b.name+'؟',
   strDescription:'ثيم مجتمع من github.com/'+b.owner+'/'+b.repo+' . قد يحتوي على برامج نصية. وافق فقط إذا كنت تثق بالمصدر. قد يعاد تحميل واجهة Steam.',
   strOKButtonText:'تثبيت وتفعيل',strCancelButtonText:'إلغاء',bHideCloseIcon:true,
   onOK:accept,onCancel:()=>{cancel();modal?.Close?.()},closeModal:cancel
  }),main,{bNeverPopOut:true,popupWidth:520,popupHeight:300})
 }catch{task.state='failed'}
 return {state:task.state}
}
async function installedThemes(choice?:string){
 const api=(window as any).MILLENNIUM_API
 if(typeof api?.ffi!=='function')return {themes:null}
 const status=brew.find(b=>choice==='status:'+b.id)
 if(status){
  if(!install||install.id!==status.id||Date.now()>install.until)return {state:'failed'}
  return {state:install.state,folder:install.folder}
 }
 const list=await api.ffi('core','Core_FindAllThemes')()
 if(!Array.isArray(list))return {themes:null}
 const themes=brew.flatMap(b=>{
  const match=list.find(x=>!x?.failed&&x?.data?.github?.owner?.toLowerCase()===b.owner.toLowerCase()&&
    x.data.github.repo_name?.toLowerCase()===b.repo.toLowerCase())
  return typeof match?.native==='string'&&/^[a-z0-9_-][a-z0-9_.-]{0,100}$/i.test(match.native)?[{id:b.id,folder:match.native}]:[]
 })
 const item=brew.find(b=>b.id===choice)
 if(item&&!themes.some(t=>t.id===item.id))return requestInstall(item,api)
 return {themes}
}

const remote=callable<[{data:string}],string>('sarDesktop')
const invoke=async(p:object)=>reply(await remote({data:JSON.stringify(p)}))
type Copy={steamid:string,appid:number,bPreferred:boolean,numDlc:number,vecDLC:{unAppID:number,strName:string}[]}
const choices=new Map<string,{app:number,user:string,owner:string,until:number}>()
function account(id:string){return Number(BigInt(id)&0xffffffffn)}
async function query(job:any){
 const w=window as any, api=w.SteamClient?.FamilySharing,app=Number(job.app)
 const user=String(w.App?.m_CurrentUser?.strSteamID||'')
 if(!api?.GetAvailableLenders||!user||!Number.isInteger(app)||app<=0||app>4294967295)return {error:'unavailable'}
 const read=async()=>{
  const list:Copy[]=await api.GetAvailableLenders(app)
  if(!Array.isArray(list))throw Error('unavailable')
  return [...new Map(list.filter(row=>/^\d{17}$/.test(String(row.steamid))).map(row=>[String(row.steamid),row])).values()]
 }
 let list=await read(),changed=false
 for(const [k,v] of choices)if(v.until<Date.now())choices.delete(k)
 if(job.choice){
  const pick=choices.get(job.choice)
  choices.delete(job.choice)
  if(!pick||pick.user!==user||pick.app!==app||!list.some(row=>String(row.steamid)===pick.owner))return {error:'expired'}
  if(w.App.m_CurrentUser.strSteamID!==user||w.App.m_CurrentUser.bIsOfflineMode||w.appDetailsStore?.GetAppDetails?.(app)?.eDisplayStatus===4)return {error:'busy'}
  if(await api.SetPreferredLender(app,account(pick.owner))!==1)return {error:'refused'}
  changed=true;list=await read()
 }
 if(String(w.App?.m_CurrentUser?.strSteamID)!==user)return {error:'expired'}
 const rows=list.map((x,i)=>{
  const id=String(x.steamid),key=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
  const dlc=Array.from(new Map((Array.isArray(x.vecDLC)?x.vecDLC:[]).filter(d=>d.unAppID>0).map(d=>[d.unAppID,String(d.strName||('DLC '+d.unAppID))])).entries())
  choices.set(key,{app,user,owner:id,until:Date.now()+300000})
  return {key,name:id===user?'أنت':ownerName(account(id))||('عضو '+(i+1)),preferred:!!x.bPreferred,count:Math.max(dlc.length,Number(x.numDlc)||0),dlc}
 }).sort((a,b)=>b.count-a.count)
 return {rows,changed}
}
const friendPanels=new WeakMap<Document,{list:Element,button:HTMLButtonElement}>()
function friends(doc:Document,enabled:boolean){
 const old=friendPanels.get(doc)
 if(old){
  if(enabled&&old.button.isConnected&&old.list.isConnected)return
  old.list.removeAttribute('data-sar-folded')
  old.button.remove()
  friendPanels.delete(doc)
 }
 if(!enabled)return
 const root=doc.querySelector('.FriendsListContent')
 const list=root?.querySelector('.friendlistListContainer')
 const title=root?.querySelector('.socialSearchContainer')?.closest('.friendsListSectionTitle')??root?.querySelector('.friendsListSectionTitle')
 if(!list||!title||list.contains(title)||title.querySelector('[data-sar-fold]'))return
 const button=doc.createElement('button')
 button.type='button'
 button.setAttribute('data-sar-fold','')
 function show(expanded:boolean){
  list!.toggleAttribute('data-sar-folded',!expanded)
  button.title=expanded?'طي قائمة الأصدقاء':'عرض قائمة الأصدقاء'
  button.setAttribute('aria-label',button.title)
  button.setAttribute('aria-expanded',String(expanded))
  button.textContent=expanded?'⌃':'⌄'
 }
 button.onclick=e=>{e.stopPropagation();show(list.hasAttribute('data-sar-folded'))}
 show(true);title.append(button)
 friendPanels.set(doc,{list,button})
}
export function watchDesktop(){
 async function tick(){
  try{
   const data=await invoke({op:'tick'})
   if(data?.job){
    const value=await (data.job.app==='0'?installedThemes(data.job.choice):query(data.job)).catch(()=>({error:'unavailable'}))
    await invoke({op:'return',key:data.job.key,value:JSON.stringify(value)})
   }
   const theme=cleanTheme(reply(data?.theme))
   applyTheme(document,theme,true);libraryPanel(document,theme,invoke);friends(document,theme.enabled)
   for(const popup of (window as any).g_PopupManager?.GetPopups?.()||[]){
    try{if(popup.window?.document){applyTheme(popup.window.document,theme,true);libraryPanel(popup.window.document,theme,invoke);friends(popup.window.document,theme.enabled)}}catch{}
   }
  }catch{}
  setTimeout(tick,1800)
 }
 tick()
}
