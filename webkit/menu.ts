export const menuCSS=`
.sarMenu{--hi:var(--sar-accent,#7be6cf);--fg:var(--sar-ink,#edf5fc);--base:var(--sar-base,#101c29);--tone:var(--sar-tone,#60d7c7);--rim:color-mix(in srgb,var(--fg) 14%,transparent);color:var(--fg)!important;background:linear-gradient(155deg,color-mix(in srgb,var(--tone) 10%,transparent),transparent 165px),var(--base)!important;border:1px solid var(--rim)!important;box-shadow:0 14px 45px #0008!important;width:min(312px,calc(100vw - 50px))!important;padding:12px!important;border-radius:var(--sar-round,14px)!important;scrollbar-color:var(--rim) transparent!important;scrollbar-width:thin;overscroll-behavior:contain;line-height:1.55;font-family:"Segoe UI",Tahoma,sans-serif}
.sarMenu .heading{display:flex;align-items:center;justify-content:space-between;font-size:15px;font-weight:650;margin:0 3px 9px}
.heading span{font:700 11px "Segoe UI";letter-spacing:1.7px;color:var(--hi)}
.sarMenu .fold{border-top:1px solid var(--rim);padding:1px 0}
.sarMenu .fold[open]{padding-bottom:7px}
.sarMenu .fold>summary,#design .fold>summary{display:flex;align-items:center;gap:9px;cursor:pointer;color:var(--fg);font-size:14px;font-weight:600;min-height:35px;margin:0;padding:5px 6px;list-style:none}
.fold>summary::after{content:"";margin-inline-start:auto;width:6px;height:6px;border-right:1.6px solid currentColor;border-bottom:1.6px solid currentColor;transform:rotate(45deg);margin-inline-end:4px}
.fold[open]>summary::after{transform:rotate(225deg)}
.sarMenu .fold[open]>summary,#design .fold[open]>summary,.sarMenu .fold>summary:hover{color:var(--hi)}
.sarMenu :is(label,label.check,.family,.ver,small){color:var(--fg);font-size:13px}
.sarMenu :is(small,.family,.ver){opacity:.76}
.sarMenu select,.sarMenu #reset{color:var(--fg);background:var(--base);border:1px solid var(--rim);border-radius:8px;min-height:32px}
.sarMenu #current{font-size:11px;font-weight:500;opacity:.85}
.sarMenu .links{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.sarMenu .links a{padding:6px;color:var(--fg);text-decoration:none;text-align:center;border:1px solid var(--rim);border-radius:8px;font-size:13px}
.sarMenu .links a:hover,.sarMenu #reset:hover{background:color-mix(in srgb,var(--tone) 16%,var(--base))}
.sarMenu .fold>summary{border-radius:7px}
.sarMenu .fold[open]>summary,.sarMenu .fold>summary:hover{background:color-mix(in srgb,var(--hi) 8%,transparent)}
.sarMenu .fold[open]>summary{margin-bottom:5px}
.sarMenu summary b{font-size:11px;font-weight:600;color:var(--hi)}
.sarMenu label{margin:5px 0 7px}
.sarMenu select{padding:5px 7px;font-size:13px;margin:3px 0}
.sarMenu #design{margin:5px 0}
.sarMenu #design .brewCard{padding:9px;margin:5px 0}
.sarMenu #design .brewCard button,.sarMenu #design #reset{padding:6px;font-size:13px;margin:4px 0;box-shadow:none}
.sarMenu #design #useBrew,.sarMenu #club button{background:color-mix(in srgb,var(--hi) 12%,var(--base));color:var(--hi);border:1px solid var(--rim);box-shadow:none;border-radius:8px}
.sarMenu #club button{height:32px;margin:5px 0 9px;font-size:13px}
.sarMenu .ver{margin-top:6px;font-size:11px}
.sarMenu .family{font-size:12px}
.sarMenu .rate{padding-top:6px}
.sarMenu :focus-visible{outline:2px solid var(--hi);outline-offset:2px}
.sarMenu::-webkit-scrollbar{width:5px}
.sarMenu::-webkit-scrollbar-thumb{background:var(--rim);border-radius:5px}
@media(max-height:800px){
 .sarMenu{padding:9px!important;line-height:1.4}
 .sarMenu .fold>summary,#design .fold>summary{min-height:31px;padding-block:4px}
 .sarMenu .heading{margin-bottom:5px}
 .sarMenu #design .brewCard{padding:6px}
 .sarMenu .fold[open]{padding-bottom:4px}
}
@media(prefers-reduced-motion:no-preference){.sarMenu:not(.still) .fold>summary::after{transition:transform .16s}.sarMenu:not(.still) .fold[open]>:not(summary){animation:sarReveal .15s ease-out}}
@keyframes sarReveal{from{opacity:0;transform:translateY(-3px)}}
`
export function menuHeader(desktop:boolean){
 const links=[['المتجر',''],['قائمة الأمنيات','wishlist/'],['العروض','search/?specials=1'],['السلة','cart/']]
 return `<div class="heading">إعدادات سريعة<span dir="ltr">STEAM SAR</span></div><details class="fold" name="sar-main"><summary>انتقال سريع</summary><nav class="links">${links.map(([name,path])=>'<a href="'+(desktop?'steam://openurl/':'')+'https://store.steampowered.com/'+path+'">'+name+'</a>').join('')}</nav></details>`
}
