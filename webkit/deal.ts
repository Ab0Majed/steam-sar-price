import { callable } from '@steambrew/webkit';
import { appIdOf, type Family } from './family';
import { format, type Rates } from './prices';
import { reply } from './reply';

const history = callable<[{data:string}], string>('priceHistory');
const hasKey = callable<[], boolean>('hasHistoryKey');
const saveKey = callable<[{key:string}], boolean>('setHistoryKey');
const getHost = callable<[],string>('getTrackerHost');
const setHost = callable<[{host:string}],boolean>('setTrackerHost');
type Low = { shared?:{stale?:boolean;low:number;since:number;at:number}; sharedMissing?:boolean; manual?:number; itad?:number; low:number; first:boolean; history?:boolean; unavailable?:boolean };

export function historySettings(box: HTMLElement, changed: () => void) {
	box.innerHTML = `<summary>سجل الأسعار التاريخي</summary>
	<p>أسعار الهند تتحدث تلقائيًا. الخيارات أدناه لتغيير المصدر أو فصله.</p>
	<div id="shared">
	<input aria-label="عنوان رصد الهند" placeholder="Ab0Majed/steam-sar-data" dir="ltr" autocomplete="off">
	<button type="button">ربط</button><button type="button">تلقائي</button><button type="button">محلي</button><button type="button">فصل</button>
	<small role="status"></small></div>
	<p>مفتاح IsThereAnyDeal اختياري. يُحفظ محليًا ويُرسل للخدمة مع رقم اللعبة ودولة المتجر.</p>
	<input type="password" autocomplete="off" aria-label="مفتاح IsThereAnyDeal" placeholder="API key">
	<button type="button">حفظ</button><button type="button">حذف المفتاح</button><small role="status"></small>`;
	const shared=box.querySelector('#shared')!;
	const host=shared.querySelector('input')!;
	const msg=shared.querySelector('small')!;
	const defaultRepo='Ab0Majed/steam-sar-data';
	const [connect,auto,local,off]=shared.querySelectorAll('button');
	const renderHost=(name:string)=>{
		host.value=name;
		msg.textContent=name.toLowerCase()===defaultRepo.toLowerCase()?'الرصد التلقائي مفعّل':name?'العنوان محفوظ. تظهر نتيجة الرصد في بطاقة اللعبة.':'الرصد المشترك غير مفعّل';
	};
	getHost().then(raw=>renderHost(reply(raw)||'')).catch(()=>msg.textContent='تعذر قراءة الإعدادات');
	async function link(name:string) {
		if (reply(await setHost({host:name}).catch(()=>false))!==true) {
			msg.textContent='تحقق من اسم المستودع أو نطاق Render';
			return;
		}
		renderHost(name);
		changed();
	}
	connect.onclick=()=>void link(host.value.trim().toLowerCase().replace(/^https:\/\//,'').replace(/\/$/,''));
	auto.onclick=()=>void link(defaultRepo);
	local.onclick=()=>void link('127.0.0.1:8765');
	off.onclick=()=>void link('');
	const field = box.querySelector('input[type=password]') as HTMLInputElement;
	const [save, remove] = box.querySelectorAll<HTMLButtonElement>(':scope > button');
	const note = box.querySelector(':scope > small')!;
	const status = (on:boolean) => {
		remove.hidden = !on;
		note.textContent = on ? 'المفتاح محفوظ' : 'لا تحتاج مفتاحًا لرصد الهند';
	};
	hasKey().then(raw => status(reply(raw) === true)).catch(() => note.textContent = 'تعذر قراءة الحالة');
	async function set(key: string) {
		if (reply(await saveKey({key}).catch(() => false)) !== true) {
			note.textContent = 'تعذر حفظ المفتاح';
			return;
		}
		field.value = '';
		status(!!key);
		changed();
	}
	save.onclick = () => field.value.trim() ? void set(field.value.trim()) : void (note.textContent = 'أدخل المفتاح');
	remove.onclick = () => void set('');
}

export function readOffer(id:string) {
	try {
		const data = JSON.parse(document.querySelector('[data-featuretarget="apppage-store-browse-cache"]')?.getAttribute('data-props') || '{}');
		const config = JSON.parse(document.querySelector('#application_config')?.getAttribute('data-config') || '{}');
		const cc = config.COUNTRY?.toLowerCase();
		const currency = document.querySelector<HTMLMetaElement>('meta[itemprop="priceCurrency"]')?.content;
		if (!currency || !/^[A-Z]{3}$/.test(currency) || !cc || !/^[a-z]{2}$/.test(cc)) return;
		for (const payload of data.rgPayloads ?? []) {
			for (const item of payload.rgStoreItems ?? []) {
				const opt = item.best_purchase_option;
				if (String(item.appid) !== id || !opt || opt.bundleid || opt.is_free_license || opt.recurrence_info) continue;
				const final = Number(opt.final_price_in_cents);
				const initial = Number(opt.original_price_in_cents) || final;
				if (!(final > 0 && initial >= final)) continue;
				const ends = Number(opt.active_discounts?.[0]?.discount_end_date) * 1000;
				return {id, cc:String(cc), currency, final, initial, ends, off:Number(opt.discount_pct) || 0};
			}
		}
	} catch { /* The store may still be populating the purchase section. */ }
}

export function grade(final:number, low:number) {
	if (final <= low) return ['بأقل سعر مسجّل', '#85e4b2'];
	if (final * 100 <= low * 115) return ['قريب من أقل سعر', '#ffd67c'];
	return ['سبق ونزلت بأرخص', '#ffaaa2'];
}

export function startDeal(where:()=>{cc:string; to:string; rates:Rates|null}, preset:(price:number)=>void) {
	let host:HTMLElement | undefined;
	let offer:ReturnType<typeof readOffer>;
	let low: Low | undefined;
	let family: Family | undefined;
	let pending = false;
	let generation = 0;
	let nextCheck = 0;
	let timer = 0;
	function draw() {
		clearTimeout(timer);
		if (!host?.isConnected || !offer) return;
		const root = host.shadowRoot!;
		const {currency, initial, final, off, ends, cc, id} = offer;
		const {rates,to,cc:chosen} = where();
		const ratio = currency === to ? 1 : rates?.[currency] && rates[to] ? rates[to]/rates[currency] : 0;
		const money = (value:number) => ratio ? format(value * ratio / 100,to) : (value/100).toLocaleString('en-US',{style:'currency',currency});
		const comparable = low && (low.history || low.manual != null || (low.shared && (low.shared.at > low.shared.since || low.shared.low !== final)) || !low.first);
		const [label,color] = comparable ? grade(final,low!.low) : [off ? 'خصم '+off+'٪' : 'السعر الحالي','#9cdbff'];
		root.innerHTML = `<style>
		:host{display:block;margin:0 0 16px;direction:rtl;text-align:right;color:#d6e4ef;font:14px/1.7 "Segoe UI",Tahoma,sans-serif}
		section{padding:15px 18px;background:linear-gradient(115deg,#182c3f,#203d51);border:1px solid #ffffff18;border-right:4px solid ${color};border-radius:6px}
		header,div{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
		header{font-size:17px;font-weight:700;margin-bottom:9px}strong{font-size:14px;color:${color}}
		div{padding:3px 0}b{font-variant-numeric:tabular-nums;color:#fff}small{display:block;color:#bbcedc;margin-top:5px}
		footer{border-top:1px solid #ffffff21;margin-top:10px;padding-top:5px}
		button{cursor:pointer;border:0;border-radius:4px;padding:7px 13px;background:#96d9ff;color:#102536;font:600 14px "Segoe UI";margin-top:10px}button:hover{background:#c6ebff}
		</style><section><header>هل تستاهل أشتريها؟<strong>${label}</strong></header><main></main><footer></footer></section>`;
		const row = (title:string, value:string) => {
			const line = document.createElement('div');
			const amount = document.createElement('b');
			amount.textContent = value;
			line.append(title, amount);
			root.querySelector('main')!.append(line);
		};
		const note = (s:string) => {
			const el = document.createElement('small');
			el.textContent = s;
			root.querySelector('footer')!.append(el);
		};
		if (initial > final) row('السعر الأصلي',money(initial));
		row('السعر الحالي' + (off ? ' (خصم '+off+'٪)' : ''),money(final));
		if (low) {
			row(low.shared || low.history || low.manual != null ? 'أقل سعر مسجّل' : 'أقل سعر رصدته الإضافة',money(low.low));
			if (final > low.low) note('أعلى من أقل سعر بمقدار '+money(final-low.low));
			if (low.manual != null) note('أدخلت يدويًا '+low.manual/100+' '+currency);
			if (low.shared) {
				const date=(t:number)=>new Date(t*1000).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn');
				note('رصد الهند من '+date(low.shared.since)+' • أقل سعر مرصود '+money(low.shared.low)+' • آخر رصد له '+date(low.shared.at));
				if(low.shared.stale) note('تعذر التحديث، نعرض آخر بيانات محفوظة.');
				if(!comparable) note('هذا أول رصد، ما فيه مقارنة سابقة.');
			}
			if(low.sharedMissing) note('سجل الهند غير متاح حاليًا. بنحاول تلقائيًا مرة ثانية.');
			if (!low.shared && !low.history && low.manual == null) note(low.first ? 'هذا أول سعر مسجّل على جهازك. ما فيه مقارنة سابقة.' : 'المقارنة من زياراتك السابقة للعبة في هذا المتجر.');
			if (low.itad != null) note('أقل سعر على Steam حسب IsThereAnyDeal ‏'+low.itad/100+' '+currency);
			if (low.unavailable) note('تعذر جلب السجل التاريخي لهذه العملة. تحقق من المفتاح وتغطية الدولة.');
		} else note(pending ? 'جارٍ قراءة سجل الأسعار…' : 'تعذر قراءة السجل');
		if (ends > 0) {
			const countdown = document.createElement('small');
			root.querySelector('footer')!.append(countdown);
			function tick() {
				if (!countdown.isConnected) return;
				const minutes = Math.ceil((ends-Date.now())/60000);
				countdown.textContent = minutes > 0 ? 'ينتهي العرض خلال '+ (minutes >= 1440 ? Math.floor(minutes/1440)+' يوم و' : '') + Math.floor(minutes/60)%24+' ساعة و'+minutes%60+' دقيقة' : 'انتهى وقت العرض، حدّث الصفحة للتحقق من السعر';
				if (minutes > 0) timer = window.setTimeout(tick,60000);
			}
			tick();
		}
		if (!pending) {
			const details = document.createElement('details');
			details.innerHTML = `<summary style="cursor:pointer;color:#9cdbff">إدخال أقل سعر يدويًا</summary>
				<label>أقل سعر في متجر ${cc.toUpperCase()} بعملة ${currency}
				<input dir="ltr" style="width:85px;padding:6px" aria-label="أقل سعر بعملة المتجر" inputmode="decimal"></label>
				<button>حفظ</button> <button>مسح</button><small role="status"></small>`;
			const input = details.querySelector('input')!;
			const [save,clear] = details.querySelectorAll('button');
			clear.hidden = low?.manual == null;
			if (low?.manual != null) input.value = String(low.manual/100);
			for (const t of ['keydown','keypress','keyup']) input.addEventListener(t,e=>e.stopPropagation());
			save.onclick = () => {
				const value = input.value.trim().replace(/[٠-٩]/g, d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٫,]/g,'.');
				if (!/^\d{1,10}(\.\d{1,2})?$/.test(value) || Number(value)*100 > final + 0.001) {
					details.querySelector('small')!.textContent = 'أدخل سعرًا من صفر إلى '+ final/100+' '+currency+' بدون فواصل الآلاف';
					return;
				}
				void refresh(Math.round(Number(value)*100));
			};
			clear.onclick = () => void refresh(-1);
			root.querySelector('footer')!.append(details);
		}
		if (family?.has(id)) note('متوفرة في الفاملي'+(family.get(id) ? ' عند '+family.get(id) : ''));
		if (chosen !== cc) note('دولة المتجر مختلفة عن الإعدادات. طابقها لتفعيل التنبيه.');
		else if (low && ratio && low.low > 0 && final > low.low) {
			const button = document.createElement('button');
			button.textContent = 'نبّهني عند أقل سعر';
			button.onclick = () => preset(Math.ceil(low!.low * ratio - 1e-7)/100);
			root.querySelector('footer')!.append(button);
		} else if (low?.low === 0 && final > 0) note('يمكنك ضبط تنبيه خصم 100٪ من نموذج التنبيهات.');
	}
	async function refresh(manual?:number) {
		if (!offer) return;
		const token = ++generation;
		low = undefined;
		pending = true;
		draw();
		const raw = await history({data:JSON.stringify({...offer,manual})}).catch(()=>'');
		if (token !== generation) return;
		low = reply(raw) || undefined;
		pending = false;
        nextCheck = Date.now() + (low?.sharedMissing || low?.shared?.stale ? 300000 : 1800000);
		draw();
	}
	function mount() {
		const id = appIdOf(location.href);
		const target = document.querySelector('#game_area_purchase');
		if (!id || !target || (host?.isConnected && id === offer?.id)) return;
		const next = readOffer(id);
		if (!next) return;
		host?.remove();
		host = document.createElement('div');
		host.id = 'sar-deal';
		host.attachShadow({mode:'open'});
		target.before(host);
		offer = next;
		void refresh();
	}
	function refreshVisible() {
        if (!offer || !host?.isConnected || document.hidden || pending || Date.now() < nextCheck
            || offer.cc !== 'in' || offer.currency !== 'INR' || offer.id !== appIdOf(location.href)
            || host.shadowRoot?.querySelector('details[open]')) return;
        const updated = readOffer(offer.id);
        if (!updated) return;
        offer = updated;
        void refresh();
    }
    if (location.hostname === 'store.steampowered.com') {
        document.addEventListener('visibilitychange',refreshVisible);
        window.setInterval(refreshVisible,60000);
    }
    return {mount,draw,refresh,setFamily(f:Family){family=f;draw();}};
}
