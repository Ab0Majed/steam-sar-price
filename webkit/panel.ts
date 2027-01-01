import {menuCSS,menuHeader} from './menu'
import { salesPanel } from './sales';
import { GIFT_CSS, startGifts } from './gifts';
import { REGIONS, TARGETS } from './currencies';
import { format, type Rates } from './prices';
import { describeAlert, type Alerts } from './alerts';
import { WISH_CSS } from './wishlist';

export type Settings = { region: string; to: string; hide: boolean; cartPair: boolean; only: boolean }; // region = index into REGIONS, by country name

export const currencyOf = (region: string) => (REGIONS.find((r) => r[0] === region) ?? REGIONS[0])[1];
export const countryOf = (region: string) => (REGIONS.find((r) => r[0] === region) ?? REGIONS[0])[2];
export function cleanSettings(s: any): Settings {
	return {
		region: REGIONS.some((r) => r[0] === s?.region) ? s.region : REGIONS[0][0],
		to: s?.to in TARGETS ? s.to : 'SAR',
		hide: s?.hide === true,
		only: s?.only === true,
        cartPair: s?.cartPair === true,
	};
}

const CSS = `
:host{all:initial}
*{box-sizing:border-box;font-family:"Motiva Sans","Segoe UI",Tahoma,sans-serif}
.wrap{position:fixed;right:18px;bottom:18px;z-index:2147483000;direction:rtl;display:flex;flex-direction:column;align-items:flex-start;gap:10px}
.bar{display:flex;gap:10px}
button{width:42px;height:42px;border:1px solid #ffffff1f;border-radius:50%;background:#1b2838;color:#7ee0b5;cursor:pointer;display:grid;place-items:center;box-shadow:0 4px 14px #0008;transition:background .15s}
button:hover,button[aria-expanded=true]{background:#2a475e}
button:focus-visible,select:focus-visible{outline:2px solid #66c0f4;outline-offset:2px}
button[aria-pressed=true]{background:#1a7f5a;color:#fff}
#h{position:relative}
#h i{position:absolute;top:-5px;right:-5px;min-width:19px;height:19px;padding:0 5px;border-radius:10px;background:#e0a93b;color:#16202d;font:700 11px/19px "Motiva Sans",Tahoma,sans-serif;text-align:center}
#h i:empty,#h[aria-pressed=false] i{display:none}
#h .slash{display:none}
#h[aria-pressed=true] .slash{display:inline}
svg{transition:transform .2s}
button[aria-expanded=true] svg{transform:rotate(180deg)}
.panel{width:270px;max-height:calc(100vh - 90px);overflow:auto;padding:16px;border:1px solid #ffffff1f;border-radius:8px;background:#1b2838;color:#dfe6ec;box-shadow:0 10px 30px #000a;font-size:13px}
#club{display:grid;gap:4px;margin:8px 0}
#club button{width:100%;height:29px;border-radius:6px;background:transparent;color:#b7c8db;font-size:12px}
#club button.steam-family{height:34px;background:#224358;color:#a2f1df;font-size:14px}
#club button:hover,#club button:focus-visible{background:#31556b;color:white}

#design{margin:9px 0}#design summary{cursor:pointer;font-size:14px;color:var(--sar-accent,#8fcfff);font-weight:600;padding:9px 0}
#design button{width:100%;height:auto;background:#26455b;color:white;margin-top:6px;padding:8px;border-radius:5px}
#design #save{background:var(--sar-accent,#61d6be);color:var(--sar-button-text,#10202c);font-weight:700}
#design input[type=color]{vertical-align:middle;float:left;width:60px;height:23px;padding:0;border:0}
#design select{margin-bottom:8px}#design output{display:block;margin-top:6px}
#p{background:var(--sar-surface,#1b2838);border-radius:var(--sar-round,8px)}
#b{color:var(--sar-accent,#7ee0b5)}
#p{scrollbar-color:var(--sar-accent,auto) var(--sar-base,transparent)}
#p :is(input,select){accent-color:var(--sar-accent,#168365)}
#p :is(select,button):focus-visible{outline:2px solid var(--sar-accent,#66c0f4)}
#p #design output{display:block;color:var(--sar-accent,inherit);margin-top:6px}
.panel[hidden]{display:none}
${WISH_CSS}
${GIFT_CSS}
label{display:block;margin-bottom:12px;color:#a9b8c4}
select{display:block;width:100%;margin-top:5px;padding:9px 10px;border:1px solid #ffffff1f;border-radius:5px;background:#101822;color:#fff;font-size:14px;direction:rtl}
label.check{display:flex;align-items:center;gap:9px;color:#dfe6ec;font-size:14px;cursor:pointer}
.check input{width:17px;height:17px;margin:0;accent-color:#1a7f5a;cursor:pointer}
.rate{padding-top:11px;border-top:1px solid #ffffff1a;color:#7ee0b5;font-size:13px;font-weight:600}
.family{margin-top:7px;color:#a9b8c4;font-size:12px}
#update{margin-top:12px}
.ver{margin-top:10px;color:#7d8c99;font-size:11px;text-align:center}
.ver:empty{display:none}
#update .update{display:block;width:100%;height:auto;padding:10px 11px;border-radius:5px;background:#1a7f5a;color:#fff;font-size:14px;font-weight:600;box-shadow:none}
#update .update:hover{background:#22996d}
#update .update:disabled{opacity:.6;cursor:default}
#update a{color:#8fd3f5}
.alerts:not(:empty){margin-top:12px;padding-top:11px;border-top:1px solid #ffffff1a;max-height:180px;overflow:auto}
.alerts b{display:block;margin-bottom:6px;color:#dfe6ec}
.alerts div{display:flex;align-items:center;gap:8px;padding:3px 0}
.alerts a{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#c7e6f7;text-decoration:none}
.alerts a:hover{text-decoration:underline}
.alerts span{color:#8ff0c6;white-space:nowrap}
.alerts .del{width:22px;height:22px;box-shadow:none;font-size:12px;color:#a9b8c4}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}`;

/** Floating arrow, bottom right. Lives in a shadow root so Steam's styles and ours never mix. */
export function mountPanel(settings: Settings, onChange: (s: Settings) => void) {
	const host = document.createElement('div');
	host.id = 'sar-price-panel';
	const root = host.attachShadow({ mode: 'open' });
	const options = (items: [string, string][], selected: string) =>
		items.map(([v, label]) => `<option value="${v}"${v === selected ? ' selected' : ''}>${label}</option>`).join('');
	root.innerHTML = `<style>${CSS}${menuCSS}</style><div class="wrap">
<div class="panel sarMenu" id="p" hidden>${menuHeader(false)}<details class="fold" name="sar-main"><summary>العملة والأسعار<b id="currencyPair" dir="ltr"></b></summary>
<label>دولة حسابك في ستيم<select id="from">${options(REGIONS.map(([n, c]) => [n, `${n} — ${c}`]), settings.region)}</select></label>
<label>اعرض السعر بعملة<select id="to">${options(Object.entries(TARGETS).map(([c, [n]]) => [c, `${n} — ${c}`]), settings.to)}</select></label>
<label class="check"><input type="checkbox" id="only"${settings.only ? ' checked' : ''}>اعرض عملتي بس، وأخفِ سعر ستيم</label>
<label class="check" title="يعرض السعرين في سلة المشتريات فقط، دون تغيير عملة الدفع"><input type="checkbox" id="cartPair"${settings.cartPair ? ' checked' : ''}><span id="cartLabel"></span></label>
<div class="rate" id="rate">جاري جلب سعر الصرف…</div></details><div class="family" id="family">الفاملي: جاري الجلب…</div><div id="design"></div><div id="club"></div><details class="fold" name="sar-main"><summary>مواسم التخفيضات</summary><div id="seasons"></div></details><details class="fold" name="sar-main"><summary>الأمنيات والتنبيهات</summary><div class="wish" id="wish"></div><div class="alerts" id="alerts"></div></details><details class="fold" name="sar-main"><summary>التحديثات</summary><label class="check" style="margin-top:12px"><input id="autoUpdate" type="checkbox" disabled>تحديث الإضافة تلقائيًا</label></details><div id="update" hidden><button class="update" id="go"></button><div class="family" id="gonote"></div></div><div class="ver" id="ver"></div></div>
<div class="bar"><button id="b" aria-expanded="false" aria-controls="p" aria-label="إعدادات سريعة" title="إعدادات سريعة"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11.5 9 6.5l5 5"/></svg></button><button id="h" aria-pressed="false"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 4l16 16"/></svg><i id="n"></i></button></div></div>`;
	const $ = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;
	const onOpen: (() => void)[] = [salesPanel($("seasons"))];
	const toggle = (open: boolean) => {
		const opening = open && $('p').hidden;
		$('p').hidden = !open;
		if (opening) onOpen.forEach((run) => run());
		$('b').setAttribute('aria-expanded', String(open));
	};
	$('b').onclick = () => toggle($('p').hidden);
	document.addEventListener('pointerdown', (e) => !e.composedPath().includes(host) && toggle(false), true);
	document.addEventListener('keydown', (e) => e.key === 'Escape' && toggle(false));
	const from = $<HTMLSelectElement>('from');
	const to = $<HTMLSelectElement>('to');
	const only = $<HTMLInputElement>('only');
    const cartPair = $<HTMLInputElement>('cartPair');
	let hide = settings.hide;
	let hidden = 0;
	const paintHide = () => {
		$('h').setAttribute('aria-pressed', String(hide));
		$('h').title = hide ? `مخفي ${hidden} من ألعاب الفاملي في هذي الصفحة. اضغط لإظهارها` : 'إخفاء ألعاب الفاملي';
		$('n').textContent = hidden ? String(hidden) : '';
		$('h').setAttribute('aria-label', $('h').title);
	};
	paintHide();
	const changed = () => onChange({ region: from.value, to: to.value, hide, cartPair: cartPair.checked, only: only.checked });
	$('h').onclick = () => {
		hide = !hide;
		paintHide();
		changed();
	};
	const refreshGifts = location.hostname === 'store.steampowered.com'
        ? startGifts(root,()=>countryOf(from.value),()=>toggle(false)) : null;
    const updateCartLabel = () => {
        const source = currencyOf(from.value);
        $('currencyPair').textContent=source+' → '+to.value;
        cartPair.disabled = source === 'SAR';
        $('cartLabel').textContent = source === 'SAR' ? 'السلة بالريال السعودي' : 'السلة فقط · اعرض ' + source + ' ومقابلها بالريال';
    };
    updateCartLabel();
    from.onchange = () => {updateCartLabel();changed();void refreshGifts?.();};
    to.onchange=()=>{updateCartLabel();changed()}; only.onchange = cartPair.onchange = changed;
	document.body.appendChild(host);

	const showFamily = (text: string) => void ($('family').textContent = `الفاملي: ${text}`);
	const showRate = (rates: Rates | null, s: Settings) => {
		const src = currencyOf(s.region);
		$('rate').textContent = !rates
			? 'تعذر جلب سعر الصرف، تأكد من الإنترنت'
			: src === s.to
				? 'نفس العملة، ما يحتاج تحويل'
				: `كل 100 ${src} = ${format((100 / rates[src]) * rates[s.to], s.to)}`;
	};
	const showAlerts = (alerts: Alerts, remove: (id: string) => void) => {
		const box = $('alerts');
		box.textContent = '';
		const ids = Object.keys(alerts);
		if (!ids.length) return;
		const title = document.createElement('b');
		title.textContent = `التنبيهات (${ids.length})`;
		box.append(title);
		for (const id of ids) {
			const row = document.createElement('div');
			const link = document.createElement('a');
			link.href = `https://store.steampowered.com/app/${id}/`;
			link.textContent = link.title = alerts[id].name;
			const target = document.createElement('span');
			target.textContent = `${alerts[id].hit ? '✓ ' : ''}${describeAlert(alerts[id])}`;
			const del = document.createElement('button');
			del.className = 'del';
			del.textContent = '✕';
			del.title = 'حذف التنبيه';
			del.onclick = () => remove(id);
			row.append(link, target, del);
			box.append(row);
		}
	};
	const showHidden = (count: number) => {
		if (count === hidden) return;
		hidden = count;
		paintHide();
	};
	let shown = '';
	/** An automatic install never restarts Steam. */
	const showUpdate = (update: { current: string; version: string; ready: boolean; auto:boolean; busy:boolean }, install: () => Promise<string>, restart: () => Promise<boolean>, setAuto:(enabled:boolean)=>Promise<boolean>) => {
        const auto = $<HTMLInputElement>('autoUpdate');
        auto.checked = update.auto === true;
        auto.disabled = false;
        auto.onchange = async () => {
            auto.disabled = true;
            const enabled=auto.checked;
            if (!await setAuto(enabled).catch(()=>false)) auto.checked=!enabled;
            auto.disabled=false;
        };
		const go = $<HTMLButtonElement>('go');
		const note = $('gonote');
		// Asked again on every open: leave a running install, or an unchanged answer, as it is.
		const state = `${update.version} ${update.ready} ${update.busy}`;
		if (go.disabled || state === shown) return;
		shown = state;
		$('ver').textContent = `النسخة ${update.current}`;
		$('update').hidden = !update.version;
		if (!update.version) return;
        if (update.busy) {
            go.textContent='جاري تنزيل التحديث…';
            go.onclick=null;
            return;
        }
		const askRestart = () => {
			go.disabled = false;
			go.textContent = 'أعد تشغيل Steam';
			note.textContent = `النسخة ${update.version} جاهزة وتشتغل تلقائيًا في المرة الجاية اللي تفتح فيها Steam.`;
			go.onclick = async () => {
				go.disabled = true;
				const ok = await restart().catch(() => false);
				note.textContent = ok ? 'ثواني ويتسكّر Steam ويفتح من جديد…' : 'ما قدرنا نعيد تشغيله، سكّره وافتحه بنفسك.';
			};
		};
		if (update.ready) return askRestart();
		go.textContent = `حدّث الآن إلى ${update.version}`;
		go.onclick = async () => {
			go.disabled = true;
			go.textContent = 'جاري التحديث…';
			note.textContent = '';
			const problem = await install().catch(() => 'ما وصلنا رد من الإضافة');
			if (!problem) return askRestart();
			go.disabled = false;
			go.textContent = 'جرّب مرة ثانية';
			const link = document.createElement('a');
			link.href = 'steam://openurl_external/https://github.com/Ab0Majed/steam-sar-price/releases/latest';
			link.textContent = 'أو نزّله من الموقع';
			note.replaceChildren(`${problem}. `, link);
		};
	};
	// Our notifications open the store at one of these addresses.
	const openFromNotice = () => {
		if (location.hash !== '#sar-update' && location.hash !== '#sar-wish') return;
		history.replaceState(history.state, '', location.pathname + location.search); // so a second click works too
		toggle(true);
	};
	openFromNotice();
	window.addEventListener('hashchange', openFromNotice);
	return { showRate, showFamily, showAlerts, showHidden, showUpdate, onOpen: (run: () => void) => void onOpen.push(run), isOpen: () => !$('p').hidden, designBox:$('design'), clubBox: $('club'), wishBox: $('wish') };
}

