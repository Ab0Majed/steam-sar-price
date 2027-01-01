import {menuCSS,menuHeader} from '../webkit/menu'
import {appearance} from '../webkit/themeControls'
import type {Theme} from '../webkit/appearance'

const panels=new WeakMap<Document,(t:Theme)=>void>()
export function libraryPanel(doc:Document,theme:Theme,send:(p:object)=>Promise<any>){
 if(!doc.body||!doc.defaultView)return
 const current=panels.get(doc)
 if(current&&doc.getElementById('sar-library-panel')){current(theme);return}
 if(!doc.querySelector('.OMX-rn-oGME-,.jsz9DAW75D8-,._4jbG0oe2QO4-,[class*="gamelistbar_"],[class*="libraryhome_"]'))return
 const host=doc.createElement('div')
 host.id='sar-library-panel'
 const root=host.attachShadow({mode:'open'})
 root.innerHTML=`<style>
 :host([hidden]){display:none!important}:host{all:initial;position:fixed;z-index:900;right:18px;bottom:68px;direction:rtl;font:14px/1.6 "Segoe UI",Tahoma,sans-serif;color:var(--sar-ink,#edf7ff);-webkit-app-region:no-drag}
 *{box-sizing:border-box}
 button,select,input{font:inherit;color:inherit;cursor:pointer;accent-color:var(--sar-accent,#65e7bc)}
 button,select{background:var(--sar-base,#1b2838);border:1px solid #ffffff38;border-radius:9px;padding:7px;width:100%}
 button:hover,select:focus-visible{border-color:var(--sar-accent,#65e7bc)}
 #b{display:grid;place-items:center;width:42px;height:42px;border-radius:50%;color:var(--sar-accent,#c6e1ff);box-shadow:0 4px 14px #0008}
 #b[aria-expanded=true] svg{transform:rotate(180deg)}
 section{position:absolute;bottom:52px;right:0;width:min(292px,90vw);max-height:calc(100vh - 210px);overflow:auto;background:var(--sar-base,#162432);border:1px solid var(--sar-accent,#467089);border-radius:var(--sar-round,14px);padding:16px;box-shadow:0 10px 28px #0007}
 summary,output{color:var(--sar-accent,#74daca);font-weight:600;cursor:pointer}
 label,summary,small,output,select,section button{display:block;margin-top:9px}
 input{vertical-align:middle;margin-left:8px}
 input[type=range]{width:100%}
 ${menuCSS}</style><section class="sarMenu" hidden aria-label="إعدادات الإضافة">${menuHeader(true)}<div id="design"></div></section><button id="b" title="إعدادات المظهر والفاملي" aria-expanded="false"><svg width="18" height="18" viewBox="0 0 18 18"><path d="M4 11L9 6L14 11" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg></button>`
 const box=root.querySelector('section')!,button=root.querySelector('button')!
 function toggle(open:boolean){
  box.hidden=!open;button.setAttribute('aria-expanded',String(open))
 }
 button.onclick=()=>toggle(box.hidden)
 host.onkeydown=e=>{if(e.key==='Escape'){toggle(false);button.focus()}}
 host.addEventListener("focusout",e=>{if(e.relatedTarget&&!host.contains(e.relatedTarget as Node))toggle(false)})
 const sync=appearance(root.querySelector<HTMLElement>('#design')!,send,true,theme)!
 const update=(v:Theme)=>{
  const active=Array.from(doc.querySelectorAll('.OMX-rn-oGME-,.jsz9DAW75D8-,._4jbG0oe2QO4-,[class*="gamelistbar_"],[class*="libraryhome_"]')).some(el=>el.getClientRects().length&&doc.defaultView!.getComputedStyle(el).visibility!=='hidden')
  host.hidden=!active
  if(!active)toggle(false)
  else sync(v)
 }
 doc.body.append(host)
 panels.set(doc,update);update(theme)
}
