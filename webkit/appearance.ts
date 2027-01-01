import {brew} from './brew'
const colors:Record<string,string[]>={
 'Steam Default':['#1b2838','#66c0f4'],'SAR Glass':['#071c26','#54efd4'],'OLED Black':['#000000','#c6e1ff'],
 'Midnight Purple':['#150f27','#b397ff'],Emerald:['#081f1b','#6aefaa'],Crimson:['#230d14','#ff6c81'],
 'Frosted Glass':['#152439','#a7deff'],Galaxy:['#0c0c29','#e298ff'],Custom:['#102136','#5bead9']
}
export const presets=Object.keys(colors)
export function cleanTheme(x:any){
 const name=typeof x?.name==='string'&&presets.includes(x.name)?x.name:presets[0]
 const valid=(v:any)=>typeof v==='string'&&/^#[\da-f]{6}$/i.test(v)
 const [bg,accent]=colors[name]
 return {brew:x?.enabled===true?'':brew.find(t=>t.id===x?.brew)?.id||'',name,enabled:name!==presets[0]&&x?.enabled===true,
 bg:name==='Custom'&&valid(x?.bg)?x.bg:bg,accent:name==='Custom'&&valid(x?.accent)?x.accent:accent,
 opacity:typeof x?.opacity==='number'?Math.max(50,Math.min(100,x.opacity)):86,
 round:x?.round!==false,motion:x?.motion!==false,pattern:x?.pattern==='plain'?'plain':x?.pattern==='stars'||name==='Galaxy'?'stars':'glow'}
}
export type Theme=ReturnType<typeof cleanTheme>

// Steam renames CSS modules across builds. Detect wide edge toolbars as a fallback.
function markBars(doc:Document,desktop:boolean){
 const win=doc.defaultView
 if(!win||doc.querySelector(".FriendsListContent,.friendlistListContainer,.chatDialogs")||!doc.elementsFromPoint||win.innerHeight<240||win.innerWidth<500)return
 const w=win.innerWidth,h=win.innerHeight
 const found=new Set<Element>()
 for(const y of desktop?[10,43,76,h-18]:[16,39]){
  for(const el of doc.elementsFromPoint(w*.42,y)){
   if(el===doc.body||el===doc.documentElement||el.closest('[role="dialog"]'))continue
   const r=el.getBoundingClientRect()
   if(r.width<w*.8||r.height<18||r.height>(desktop?112:78))continue
   if(!desktop&&!el.querySelector('input[type="search"],#store_search,a[href*="/search"],[role="menubar"],a[href*="/explore"]'))continue
   found.add(el)
   const edge=y>h/2?'bottom':'top'
   if(el.getAttribute('data-sar-bar')!==edge)el.setAttribute('data-sar-bar',edge)
  }
 }
 for(const el of doc.querySelectorAll('[data-sar-bar]'))if(!found.has(el))el.removeAttribute('data-sar-bar')
}
const rendered=new WeakMap<Document,Map<string,string>>()
export function applyTheme(doc:Document,t:Theme,desktop=false){
 const id='sar-appearance-'+(desktop?'desktop':'store')
 let style=doc.getElementById(id)
 if(!t.enabled){if(style){style.remove();doc.querySelectorAll('[data-sar-bar]').forEach(el=>el.removeAttribute('data-sar-bar'))}return}
 if(!doc.head)return
 const key=JSON.stringify(t)
 let cache=rendered.get(doc)
 if(style&&cache?.get(id)===key)return
 if(!cache){cache=new Map();rendered.set(doc,cache)}
 cache.set(id,key)
 const {bg,accent,opacity}=t
 const stars=t.pattern==='stars'?'radial-gradient(#ffffff77 .7px,transparent 1px) 0 0/47px 53px,radial-gradient(#ace8ff99 .6px,transparent 1px) 21px 12px/77px 73px,':''
 const glow=t.pattern==='plain'||t.name==='OLED Black'?bg:stars+'radial-gradient(ellipse at 80% 0%,'+accent+'30, transparent 55%),radial-gradient(ellipse at 5% 55%,'+accent+'13,transparent 50%),'+bg
 const panel=bg+Math.round(opacity*2.55).toString(16)
 const radius=t.round?'12px':'0px'
 const dark=(c:string)=>[.299,.587,.114].reduce((s,w,i)=>s+w*parseInt(c.slice(i*2+1,i*2+3),16),0)<145
 const ink=dark(bg)?'#eff7ff':'#10202c'
 const luminance=(hex:string)=>[.2126,.7152,.0722].reduce((n,w,i)=>{
  const v=parseInt(hex.slice(i*2+1,i*2+3),16)/255
  return n+w*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
 },0)
 const a=luminance(accent),b=luminance(bg)
 const readable=(Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5?accent:ink
 const surfaces=desktop?
 '.TitleBar,.titleBarContainer,.friendsListContainer,.FriendsListContent,.chatHeader,.chatHistory,.chatEntry,.chatBody,.chatTitleBar,.DialogBody,[class*="libraryhome_"],[class*="gamelistbar_"],[class*="downloads_DownloadsPage"],[class*="steamdesktop_TopBar"],[class*="steamdesktop_BottomBar"]':
 '#global_header,#store_nav_area .store_nav,.store_nav,.game_background_glow,.game_area_purchase_game,.game_area_purchase_game_wrapper .game_area_purchase_game,.game_area_purchase_game_dropdown_subscription,.game_area_dlc_section,.game_area_purchase_game_wrapper .game_purchase_action_bg,.rightcol .block,.block_content,.game_description_column .game_area_description,.page_content .tabarea,.search_result_row,.responsive_header,.game_meta_data .block,.wishlist_row'
 markBars(doc,desktop)
 const bars=desktop?
  '[data-sar-bar],._--1xTZwIX4E-,.d6lC1DgobB8-,.oLRWSnXHl10-,.AG1LMhd36Ls-,._2qaCGzBcyVI-,.AvYYV-KXj-0-,.HlxcAb-IEBU- ._1vRnipgcEJM-,.OMX-rn-oGME-,.TitleBar,[class*="steamdesktop_TopBar"],[class*="steamdesktop_BottomBar"]':
  '[data-sar-bar],#global_header,#store_nav_area,.store_nav_bg,.store_nav,#store_nav_area .store_nav_bg .store_nav,.responsive_header'
 const bar=t.name==='OLED Black'?bg:'linear-gradient(110deg,'+accent+'19,transparent 72%),'+bg
 const controls=':is('+bars+') :is(a,button,[role="button"],[role="tab"],.tab,.menuitem)'
 // Override both scopes because Steam defines seasonal tokens on the body.
 const storePalette=!desktop&&doc.location?.hostname==='store.steampowered.com'?`
 /* The v7 menu hydrates independently of the document, including on Wishlist. */
 html body :is(.XLbP8xOkCYw-,[data-featuretarget="store-menu-v7"],.StoreMenuLoadingPlaceholder .PlaceholderInner){background:${bar}!important;backdrop-filter:none!important;box-shadow:inset 0 -1px ${accent}44!important}
 html body .XLbP8xOkCYw- .rFKwchjD-WU-{background:${accent}1c!important;border-color:${accent}55!important;color:${ink}!important}
 html body .XLbP8xOkCYw- :is(.A42lZ-U1dhI-,._2U8ldyeSqVI-.uS6XjTP-SEk-,.NEUWLuwsNfc-){background:${accent}!important;color:var(--sar-button-text)!important}
 ${!t.motion?'html body .XLbP8xOkCYw- :is(.A42lZ-U1dhI-,.NEUWLuwsNfc-,.rFKwchjD-WU-){transition:none!important}':''}
 html body .XLbP8xOkCYw- :is(.A42lZ-U1dhI-,.NEUWLuwsNfc-):hover{box-shadow:inset 0 0 0 1px ${ink}aa!important}
 body .home_page_body_ctn :is(.page_background_holder,.page_background_holder_mobile){background:transparent!important}
 /* News Hub, article and the decorative blurred copies behind their artwork. */
 body.events_hub :is(.QiZCPwhEAvE-,.yDJ1-6CIoOA-,.DhR43YJ9-wc-,.xE9Dp6pmE08-){background:transparent!important}
 body.events_hub :is(._63S-hd0G758-,._1-sUXu7fTvU-,.vO1QeI3w9Dk-){background:${bar}!important;color:${ink}!important;border-color:${accent}40!important}
 body.events_hub :is(.bOEXfqM27eQ-,.aNHqqAqPfAg-,.FR7ZKI-8vps- ._0sA1Zp8H8XE-,._1-sUXu7fTvU- input){background:color-mix(in srgb,${accent} 9%,${bg})!important;color:${ink}!important;border-radius:${radius}!important;box-shadow:inset 0 0 0 1px ${accent}38!important}
 body.events_hub :is(.bOEXfqM27eQ-,.aNHqqAqPfAg-,.FR7ZKI-8vps- ._0sA1Zp8H8XE-):is(:hover,:focus-within){background:color-mix(in srgb,${accent} 20%,${bg})!important}
 body.events_hub :is(.bOEXfqM27eQ- .TtzbM79RcOo-,.vO1QeI3w9Dk- .V-UPj6R9FQU-,.vO1QeI3w9Dk- .PJL3cTty0Ls-){display:none!important}
 html:root,html body.v7,html:root .seasonal_sale{
  --page-background:${bg}!important;
  --seasonal-dark:color-mix(in srgb,${accent} 12%,${bg})!important;
  --seasonal-light:color-mix(in srgb,${accent} 24%,${bg})!important;
  --seasonal-bright:${readable}!important;
  --seasonal-translucent:${accent}26!important;
  --light-ctn-bg:var(--seasonal-dark)!important;
  --light-ctn-bg-hover:var(--seasonal-light)!important;
  --mid-ctn-bg:var(--seasonal-light)!important;
  --dark-ctn-bg:${bg}!important;
  --price-dark-bg:${bg}!important;
  --blue:${readable}!important;
  --blue-translucent:${accent}26!important;
  --blue-translucent-light:${accent}44!important;
  --light-ctn-bg-gradient-top-color:var(--seasonal-light)!important;
  --seasonal-gradient-1:linear-gradient(115deg,var(--seasonal-dark),${bg})!important;
  --seasonal-gradient-2:linear-gradient(180deg,var(--seasonal-dark),${bg})!important;
  --seasonal-gradient-3:linear-gradient(180deg,${accent}0e,transparent)!important;
  --seasonal-gradient-4:linear-gradient(135deg,${bg},var(--seasonal-dark))!important;
  --light-ctn-bg-gradient:var(--seasonal-gradient-2)!important;
  --dark-ctn-bg-gradient:var(--seasonal-gradient-3)!important;
  --blue-gradient-bg-muted:var(--seasonal-gradient-1)!important;
  --blue-gradient-bg-muted-opaque:var(--seasonal-gradient-1)!important;
 }
 html body .tab_row_item{background-color:var(--light-ctn-bg)!important;border-radius:${radius}!important;transition:${t.motion?'background-color .14s ease':'none'}!important}
 html body .tab_row_item:is(.focus,:hover,:focus-visible,:focus-within){background-color:var(--light-ctn-bg-hover)!important;box-shadow:inset -3px 0 ${accent}!important}
 html body .tab_row_item .tab_item_content{background:transparent!important}
 html body #tab_preview_container .tab_preview{background:var(--light-ctn-bg-hover)!important}
 html body .tab_preview_details{background:${bg}!important}
 html body .tab_preview .tags>a{background:var(--light-ctn-bg)!important;color:${ink}!important}
 html body :is(.tab_item_title,.tab_title,.home_tab_button,.tab_row_item .discount_final_price){color:${ink}!important}
 html body :is(.tab_item_tags,.tab_item_release_date){color:${ink}bb!important}
 html body .home_tab_button.active{border-bottom-color:${accent}!important}
 @media(prefers-reduced-motion:reduce){html body .tab_row_item{transition:none!important}}
 `:''
 const specific=desktop?`
 /* Millennium reuses Steam's settings controls. Scope to its own panel. */
 .MillenniumSettings{
  --sar-setting:color-mix(in srgb,${ink} 6%,${bg});
  --sar-highlight:color-mix(in srgb,${accent} 20%,var(--sar-setting));
  background:${bg}!important;color:${ink}!important;border-color:${accent}40!important
 }
 .MillenniumSettings :is(.PageListColumn,.OrbQbwXDhqM-){background:${bar}!important;box-shadow:inset -1px 0 ${accent}38!important}
 .MillenniumSettings .HDo1-kQMln0-{color:${readable}!important;letter-spacing:.05em}
 .MillenniumSettings .rB0bL-tvRQQ-:not(.UKhzwGNpZmo-){color:${ink}ce!important}
 .MillenniumSettings .rB0bL-tvRQQ-:is(.mSrabfQ3MsQ-,:focus-visible,[aria-selected="true"]){
  background:var(--sar-highlight)!important;color:${ink}!important;box-shadow:inset 3px 0 ${accent}!important
 }
 .MillenniumSettings .rB0bL-tvRQQ- .JQcvLkhr-Qg-{color:inherit!important}
 .MillenniumSettings .hMFxgFd052k-{background:${accent}42!important}
 .MillenniumSettings .kwxrGJQL5-4-.-ELZx7BKnW4-{
  background:var(--sar-setting)!important;color:${ink}!important;
  border-radius:${radius}!important;box-shadow:inset 0 0 0 1px ${ink}19!important
 }
 .MillenniumSettings .kwxrGJQL5-4- .DialogButton:not(:disabled){
  background:var(--sar-highlight)!important;color:${ink}!important;border-radius:${radius}!important
 }
 .MillenniumSettings .rB0bL-tvRQQ-:not(.UKhzwGNpZmo-,.mSrabfQ3MsQ-):hover,
 .MillenniumSettings .kwxrGJQL5-4- .DialogButton:enabled:hover{background:color-mix(in srgb,${accent} 32%,var(--sar-setting))!important;color:${ink}!important}
 .MillenniumSettings .kwxrGJQL5-4-.-ELZx7BKnW4-:focus-within,
 .MillenniumSettings .DialogButton:focus-visible{outline:1px solid ${readable}!important;outline-offset:-2px}
 .MillenniumSettings .mF7P-GaWW84-::before{background:${accent}!important}
 ${t.motion?'@media(prefers-reduced-motion:no-preference){.MillenniumSettings .rB0bL-tvRQQ-,.MillenniumSettings .kwxrGJQL5-4- .DialogButton{transition:background-color .14s ease,color .14s ease}}':''}
 .oLRWSnXHl10- .vhl-71y9Fbg- :is(.VqBHOVNze5M-,._3pKfin8hHyw-,.ofaj--z4Tfg-,.ziPcljHzxAg-){
  border-radius:${t.round?'8px':'0'}!important;box-shadow:inset 0 0 0 1px ${accent}38
 }
 .oLRWSnXHl10- .VqBHOVNze5M-:not(.ingame){background-color:${accent}1e!important}
 .oLRWSnXHl10- .VqBHOVNze5M-.online{color:${readable}!important}
 .oLRWSnXHl10- .VqBHOVNze5M- ._36OzmTZ5Kwo-{color:${ink}!important;font-variant-numeric:tabular-nums;font-weight:600}
 .oLRWSnXHl10- .VqBHOVNze5M- img{border-radius:${t.round?'6px':'0'}}
 .oLRWSnXHl10- .vhl-71y9Fbg- :is(.VqBHOVNze5M-,._3pKfin8hHyw-,.ofaj--z4Tfg-,.ziPcljHzxAg-):hover{box-shadow:inset 0 0 0 1px ${readable}aa;background-color:${accent}32}
 .oLRWSnXHl10- ._4YWFTMJvaL0-{background-color:${accent}0d;border-radius:${t.round?'8px':'0'}}
 :is(._4YWFTMJvaL0-,.title-bar-actions) :is(.title-area-icon,.windowControlButton,button):hover{background-color:${accent}35!important;color:${ink}!important}
 :is(._4YWFTMJvaL0-,.title-bar-actions) :is(.close,.closeButton,[aria-label="Close"]):hover{background-color:#b32c40!important;color:#fff!important}
 ._--1xTZwIX4E- .h6ztqgqtW-M-:not(.RUhDZI-li7U-){border-radius:18px;padding:7px 10px;gap:0;box-shadow:inset 0 0 0 1px ${accent}55;background:${accent}14}
 .h6ztqgqtW-M-:not(.RUhDZI-li7U-) .zxdpjCqJYFQ-{color:${readable}!important}
 ._--1xTZwIX4E- .h6ztqgqtW-M-:not(.RUhDZI-li7U-) .XdrecRFvT7Y-{max-width:0;opacity:0;overflow:hidden;white-space:nowrap;color:${ink}!important}
 ._--1xTZwIX4E- .h6ztqgqtW-M-:is(:hover,:focus-within,.gpfocus):not(.RUhDZI-li7U-) .XdrecRFvT7Y-{max-width:240px;opacity:1;margin-inline-end:8px}
 ${t.motion?'@media(prefers-reduced-motion:no-preference){._--1xTZwIX4E- .h6ztqgqtW-M- .XdrecRFvT7Y-{transition:max-width .18s ease,opacity .15s,margin .18s}}':''}
 .FriendsListContent .friendlistListContainer,.FriendsListContent .chatRoomListContainer,.chatDialogs,.friendlist .currentUserContainer{background:${bg}!important}
 .FriendsListContent .friendsListSectionTitle,.FriendsListContent .socialSearchContainer{background:${bar}!important;color:${ink}!important;box-shadow:inset 0 -1px ${accent}33}
 .friendlistListContainer .friendGroup .groupName{color:${readable}!important}
 .friendlistListContainer .friend:hover{background-color:${accent}18!important;border-radius:${radius}}
 .FriendsListContent .friendlistListContainer[data-sar-folded]{display:none!important}
 .FriendsListContent button[data-sar-fold]{-webkit-app-region:no-drag;flex:0 0 30px;margin:2px 6px;border-radius:6px;background:${accent}20;color:${readable};border:0;cursor:pointer;font:600 16px/20px sans-serif}
 .FriendsListContent button[data-sar-fold]:is(:hover,:focus-visible){box-shadow:inset 0 0 0 1px ${readable}}
 .rOIqmU9Ripo-,.jsz9DAW75D8-,._4jbG0oe2QO4-,.-Jz-lDb1AVM-,.txLryFC2Jig-,.shMQ9aPAAXY-,.craqEUaUcW4-,._4kRDxEI2EMY-,.FCDwJOWV1GM-{background:${glow}!important;color:${ink}!important}
 .craqEUaUcW4- .C0kCfL1rSr0-,.MCGIDfV4nO0- .V-UPj6R9FQU-{opacity:${t.name==='OLED Black'?0:.07}!important}
 .craqEUaUcW4- :is(.LnDxTD6L7vw-,.mODD0iSWLEQ-,.mfVnvBmTnpI-,.ZuNCnLlCLBQ-,.jxUdB556VLE-,.NDFizXyzUmY-){background:${bar}!important;border-radius:${radius}!important;box-shadow:inset 0 0 0 1px ${accent}38!important}
 .MSDmMwRUhl8-{background:${bar}!important}
 .MSDmMwRUhl8-:is(:hover,.lZFTRY-an5I-),.ODPRTCMa5g0- .-RwMs73Mz64-{background:${accent}29!important;box-shadow:inset 3px 0 ${accent}!important}
 .txLryFC2Jig-{box-shadow:inset 0 -1px ${accent}30!important}
 .jsz9DAW75D8-{box-shadow:inset -1px 0 ${accent}33!important}
 .OMX-rn-oGME- :is(._3xhtNXCYjsk-,.YNaQwPd6Wdg-),.OMX-rn-oGME- ._3xhtNXCYjsk- > div{background-color:color-mix(in srgb,${accent} 12%,${bg})!important;color:${ink}!important;border-radius:${radius}!important}
 .OMX-rn-oGME- :is(._3xhtNXCYjsk-,.YNaQwPd6Wdg-):hover,.jsz9DAW75D8- input:focus{box-shadow:inset 0 0 0 1px ${readable}!important}
 .MSDmMwRUhl8- .ESzo3D8iDho-,.jsz9DAW75D8- .ESzo3D8iDho-{color:${ink}ce!important;opacity:1!important}
 .MSDmMwRUhl8- .YLKRbLP83xg- svg{color:${readable}!important}
 html body .utQL2z8t8js-{background:${bar}!important;border-color:${accent}66!important;box-shadow:none!important}
 .utQL2z8t8js- :is(.xplDJzQRG2A-,.NxN9YQCsfLA- > :not(.CZZybaGEQkg-),.NrXJnE7n0oc-:not(.EsVz4cR6b1w-)){background:color-mix(in srgb,${accent} 16%,${bg})!important;color:${ink}!important;border-radius:${radius}!important}
 .utQL2z8t8js- :is(.xplDJzQRG2A-,.NxN9YQCsfLA- > *):hover{box-shadow:inset 0 0 0 1px ${readable}!important}
 .jsz9DAW75D8- input,.jsz9DAW75D8- [role="searchbox"]{background-color:transparent!important;color:${ink}!important;border-radius:${radius}!important}
 .txLryFC2Jig- .r7USUewSIT8-{color:${readable}!important}
 .YdiQsZuXg2E-,.contextMenu,.contextMenuItem,.contextmenu_contextMenuItem,.MenuPopup,.desktopcontextmenu_contextMenuItem{background-color:${bg}!important;color:${ink}!important}
 .YdiQsZuXg2E-{border:1px solid ${accent}38!important;border-radius:${radius}!important;overflow:hidden}
 .YdiQsZuXg2E- .odv3qL0jKrQ-:hover{box-shadow:inset 3px 0 ${accent}!important}
 ${t.motion?'@media(prefers-reduced-motion:no-preference){.YdiQsZuXg2E- .odv3qL0jKrQ-,.MSDmMwRUhl8-{transition:background-color .14s,box-shadow .14s}}':''}
 .YdiQsZuXg2E- .odv3qL0jKrQ-:not(.disabled){color:${ink}!important}
 .YdiQsZuXg2E- .odv3qL0jKrQ-:hover,.contextMenuItem:hover,.contextmenu_contextMenuItem:hover{background:${accent}24!important}
 `:`
 html body :is(#store_nav_area,[data-sar-bar],.XLbP8xOkCYw-,[data-featuretarget="store-menu-v7"]) :is(a[href*="/cart"],button[type="submit"],[aria-label="Search"]){background:${accent}!important;color:var(--sar-button-text)!important}
 html body :is(.home_tabs_content,.tab_item,.tab_preview,.home_ctn) .discount_final_price{color:${dark(bg)?readable:'#eff7ff'}!important}
 html body :is(.tab_item,.tab_content_background,.home_tabs_content,.home_tabs_content .tab_content,.tab_preview,.tab_preview_content,.home_rightcol,.home_ctn.tab_container,.home_ctn.tab_container .page_content,.home_content.single,.home_area_spotlight,.recommendation_carousel,.recommendation_reason,.home_marketing_message,.early_access_header,.early_access_announcements,.search_suggest,.search_suggest .match,#search_suggestion_contents,[role="listbox"],.popup_menu,.popup_block_new .popup_body){background:${bar}!important;color:${ink}!important;border-color:${accent}33!important}
 html body :is(.tab_item,.search_suggest .match,.popup_menu_item,[role="option"]):is(:hover,:focus-visible,.focus){background:linear-gradient(90deg,${accent}34,${accent}0c),${bg}!important;box-shadow:inset 3px 0 ${accent}!important}
 html body :is(.tab_item,.tab_preview,.search_suggest,.popup_menu,.early_access_header){border-radius:${radius}!important}
 html body :is(.discount_final_price,.game_purchase_price,.tab_item_name){color:${readable}!important}
 html body.v6 #footer,html body #footer,#footer_spacer,#footer_root,.footer,.footer_ctn,.footer_content,#footer .footer_content,.responsive_footer,.home_page_footer,.home_page_footer_ctn,footer{background:${bg}!important;color:${ink}!important}
 html body div:has(> a[href*="store.steampowered.com/privacy_agreement"]),html body div:has(> img[src*="/logo_valve_footer"]),html body div:has(> div > a > img[src*="/logo_valve_footer"]),html body div:has(> div > div > a > img[src*="/logo_valve_footer"]){background:${bg}!important}
 #footer{border-top:1px solid ${accent}30}
 ${doc.location?.hostname==='steamcommunity.com'?`
 html,html body,html body.v6,html body.v6.apphub_blue,html body.v6.apphub_blue .responsive_page_template_content,html body.v6.community_home .responsive_page_template_content,html body.v6.community_home,html body .responsive_page_frame,html body .responsive_page_content,html body .responsive_page_template_content,.community_home_body,.community_home_header,.apphub_background,.apphub_background_holder,.apphub_background_holder_content,.apphub_Background,.apphub_HomeHeader,.apphub_HomeHeaderContent,.apphub_HomeHeaderContentContainer,#community_home,.community_home,.community_home_page,.community_home_header_ctn,.community_home_background,.apphub_BackgroundImage,.apphub_HomePage,.apphub_HomePageHeader{background:${glow}!important}
 .apphub_HomeHeaderContentBlock,.apphub_HomeHeaderContentBlockRight,.apphub_Card,.apphub_CardContentAuthorBlock,.apphub_CardContentMain,.apphub_SectionFilter,.apphub_CardContentGuide{background-color:${panel}!important;border-color:${accent}33!important;border-radius:${radius}!important}
 .apphub_Card:hover,.apphub_sectionTab.active{border-color:${readable}!important}
 `:''}
 `
 const css=`
 ${specific}
 ${storePalette}
 :root{--gpBackground-DarkMedium:${bg};--gpBackground-DarkSoft:${panel};--gpColor-Blue:${accent};--gpCorner-Medium:${radius};--sar-base:${bg};--sar-surface:${panel};--sar-accent:${readable};--sar-tone:${accent};--sar-ink:${ink};--sar-round:${radius};--sar-button-text:${dark(accent)?'#fff':'#061721'};--sar-shadow:0 8px 28px #0003}
 ${desktop?'body,.DesktopUI .SteamDesktop,.DesktopUI .DialogContent,.friendsui-container,.DesktopUI #root':'body,body.v6,body.v6.game_bg,.game_page_background,.responsive_page_content,.responsive_page_template_content'}{background:${glow}!important;background-attachment:scroll!important}
 ${surfaces}{background:${panel}!important;color:${ink}!important;border-color:${accent}44!important;}
 ${desktop?'.DialogButton.Primary,.friendsListSectionTitle,.chatEntry:focus-within':'.store_nav a:hover,#global_header .menuitem.active,.apphub_AppName,.game_area_purchase_game h1,.discount_final_price,.game_area_dlc_name:hover'}{color:${readable}!important}
 ${desktop?'.friendsListContainer,.DialogContent,.chatEntry':'.game_area_purchase_game,.game_area_dlc_section,.store_nav,.rightcol .block,.search_result_row,.game_capsule,.sale_capsule,.wishlist_row'}{border-radius:${radius}!important}
 ${desktop?'.TitleBar,.chatHeader':'.store_nav,#global_header'}{box-shadow:inset 0 -1px ${accent}55!important}
 ${t.motion?'@media(prefers-reduced-motion:no-preference){.store_nav a,.game_area_purchase_game,.search_result_row,.DialogButton{transition:box-shadow .2s,background-color .2s}.game_area_purchase_game:hover,.search_result_row:hover{box-shadow:0 0 0 1px '+accent+'77!important}}':''}
 ._9i6wly5eFP8-:not(.bCgE577BMXA-) ._7Ncqx72nJZs-{color:${ink}!important}
 ._9i6wly5eFP8-:is(._1CKlUMeUypQ-,:hover):not(.bCgE577BMXA-) ._7Ncqx72nJZs-{color:${readable}!important;text-shadow:0 0 12px ${accent}44!important}
 ._9i6wly5eFP8-._1CKlUMeUypQ- ._7Ncqx72nJZs-:after{background:${accent}!important;box-shadow:0 0 9px ${accent}55}
 ._--1xTZwIX4E- :is(.Focusable,button):hover{color:${readable}!important}
 ._--1xTZwIX4E- .oJVG4u0yhBE-{--color-progress-bar-foreground:${accent}!important}
 ${bars}{background:${bar}!important;color:${ink}!important;border-color:${accent}38!important}
 :is([data-sar-bar="top"],.d6lC1DgobB8-,#store_nav_area){box-shadow:inset 0 -1px ${accent}44!important}
 :is([data-sar-bar="bottom"],._--1xTZwIX4E-){box-shadow:inset 0 1px ${accent}44!important}
 ${controls}{border-radius:${t.round?'7px':'0'}!important;color:${ink}!important}
 ${controls}:is(:hover,:focus-visible){color:${readable}!important;background-color:${accent}19!important}
 ${controls}:is(.active,.Selected,.selected,[aria-selected="true"],[aria-current="page"]){color:${readable}!important;box-shadow:inset 0 -2px ${accent}!important}
 :is(#store_nav_area,[data-sar-bar],.XLbP8xOkCYw-,[data-featuretarget="store-menu-v7"]) :is(.searchbox,input[type="search"],#store_search,input[type="text"]){background:${accent}16!important;color:${ink}!important;border-radius:${radius}!important;border-color:${accent}55!important}
 :is(#store_nav_area,[data-sar-bar],.XLbP8xOkCYw-,[data-featuretarget="store-menu-v7"]) input:focus-visible{outline:1px solid ${accent}!important}
 :is(#store_nav_area,[data-sar-bar],.XLbP8xOkCYw-,[data-featuretarget="store-menu-v7"]) input::placeholder{color:${ink}bc!important}
 :is(.friendsListContainer,.DialogContent,.chatEntry,.game_area_purchase_game,.search_result_row,.wishlist_row){box-shadow:inset 0 0 0 1px ${accent}22!important}
 :is(.chatEntry,.search_result_row,.wishlist_row):is(:hover,:focus-within){box-shadow:inset 0 0 0 1px ${accent}88!important}
 ::-webkit-scrollbar-thumb{background-color:${accent}65!important;border-radius:8px}
 ::-webkit-scrollbar-track{background-color:${bg}!important}
 ${t.motion?'@media(prefers-reduced-motion:no-preference){'+controls+',.chatEntry,.wishlist_row{transition:background-color .16s ease,color .16s ease,box-shadow .16s ease}}':''}
 `
 if(!style){style=doc.createElement('style');style.id=id;doc.head.append(style)}
 if(style.textContent!==css)style.textContent=css
}
