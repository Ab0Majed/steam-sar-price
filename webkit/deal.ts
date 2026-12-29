import { dealStyle } from './dealStyle';
import { grade } from './grade';
export { grade } from './grade';
import { callable } from '@steambrew/webkit';
import { appIdOf, type Family } from './family';
import { parseAmount, format, type Rates } from './prices';
import { reply } from './reply';

const history = callable<[{data:string}], string>('priceHistory');
const hasKey = callable<[], boolean>('hasHistoryKey');
const saveKey = callable<[{key:string}], boolean>('setHistoryKey');
const getHost = callable<[],string>('getTrackerHost');
const setHost = callable<[{host:string}],boolean>('setTrackerHost');
type Low = { high?:number; shared?:{stale?:boolean;low:number;since:number;at:number}; sharedMissing?:boolean; manual?:number; itad?:number; low:number; first:boolean; history?:boolean; unavailable?:boolean };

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
		const config = JSON.parse(document.querySelector('#application_config')?.getAttribute('data-config') || '{}');
		const cc = config.COUNTRY?.toLowerCase();
		const currency = document.querySelector<HTMLMetaElement>('meta[itemprop="priceCurrency"]')?.content;
		if (!currency || !/^[A-Z]{3}$/.test(currency) || !cc || !/^[a-z]{2}$/.test(cc)) return;
		// A personalized complete-the-set bundle can displace the base package.
		const fallback = () => {
			const clean = (text?:string|null) => text?.replace(/\s+/g,' ').trim();
			const name = clean(document.querySelector('#appHubAppName')?.textContent);
			if (!name) return;
			for (const row of document.querySelectorAll('#game_area_purchase .game_area_purchase_game')) {
				const sub = row.querySelector<HTMLInputElement>('form input[name=subid]');
				if (!sub || !/^\d+$/.test(sub.value) || row.querySelector('input[name=bundleid]')) continue;
				if (row.querySelector<HTMLInputElement>('input[name=navdata_appid]')?.value !== id) continue;
				const title = clean(row.querySelector('h2.title,h1')?.textContent);
				if (title !== 'Buy '+name && title !== name && title !== 'شراء '+name) continue;
				const price = row.querySelector<HTMLElement>('.game_purchase_action [data-price-final]');
				const final = Number(price?.dataset.priceFinal);
				if (!price || !Number.isSafeInteger(final) || final <= 0 || Number(price.dataset.bundlediscount)>0) continue;
				const pct = Number(price.dataset.discount);
				const raw = price.querySelector('.discount_original_price')?.textContent?.match(/\d[\d.,\s]*/)?.[0].trim();
				const original = raw ? Math.round(parseAmount(raw,currency)*100) : 0;
				const discounted = pct > 0 && pct <= 100 && Number.isSafeInteger(original) && original > final
					&& Math.abs(100*(original-final)/original-pct) < 1;
				return {id,cc:String(cc),currency,final,initial:discounted ? original : final,off:discounted ? pct : 0,ends:0};
			}
		};
		let data;
		try {
			data = JSON.parse(document.querySelector('[data-featuretarget="apppage-store-browse-cache"]')?.getAttribute('data-props') || '{}');
		} catch { return fallback(); }
		for (const payload of data?.rgPayloads ?? []) {
			for (const item of payload.rgStoreItems ?? []) {
				const opt = item.best_purchase_option;
				if (String(item.appid) !== id || !opt || opt.bundleid || opt.is_free_license || opt.recurrence_info) continue;
				const final = Number(opt.final_price_in_cents);
				const initial = Number(opt.original_price_in_cents) || final;
				if (!Number.isSafeInteger(final) || !Number.isSafeInteger(initial) || !(final > 0 && initial >= final)) continue;
				const ends = Number(opt.active_discounts?.[0]?.discount_end_date) * 1000;
				return {id, cc:String(cc), currency, final, initial, ends, off:initial > final ? Math.round(100*(initial-final)/initial) : 0};
			}
		}
		return fallback();
	} catch { /* The store may still be populating the purchase section. */ }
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
		const comparable = low && (low.history || low.manual != null || low.shared || !low.first || (low.high ?? 0) > final);
		const [label,color] = comparable
			? grade(final, low!.low, initial, low!.high, ends)
			: [off ? 'خصم '+off+'٪' : 'السعر الحالي','#9cdbff'];
		root.innerHTML = `<style>${dealStyle}</style>
		<section style="--tone:${color}">
			<header><h2><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 4v16h18M6 8l5 5 4-4 6 6m-5 0h5v-5"/></svg>هل تستاهل أشتريها؟</h2><strong>${label}</strong></header>
			<main></main><aside></aside><footer></footer>
		</section>`;
		const metric = (title:string, value:string) => {
			const item = document.createElement('article');
			item.innerHTML = '<div class="meta"></div><div class="values"><b dir="ltr"></b></div>';
			item.querySelector('.meta')!.textContent = title;
			item.querySelector('b')!.textContent = value;
			root.querySelector('main')!.append(item);
			return item;
		};
		const note = (s:string, kind='') => {
			const el = document.createElement('small');
			el.className = kind;
			el.textContent = s;
			root.querySelector('aside')!.append(el);
		};
		const current = metric('السعر الحالي',money(final));
		if (initial > final) {
			const original = document.createElement('del');
			original.dir = 'ltr';
			original.setAttribute('aria-label','السعر الأصلي '+money(initial));
			original.textContent = money(initial);
			current.querySelector('.values')!.append(original);
			if (off) {
				const badge = document.createElement('em');
				badge.textContent = '−'+off+'%';
				current.querySelector('.meta')!.append(badge);
			}
		}
		if (low) {
			metric(low.shared || low.history || low.manual != null ? 'أقل سعر مسجّل' : 'أقل سعر رصدته الإضافة',money(low.low));
			if (final > low.low) note('أعلى من أقل سعر بمقدار '+money(final-low.low),'delta');
			if (low.manual != null) note('أدخلت يدويًا '+low.manual/100+' '+currency);
			if (low.shared) {
				const date=(t:number)=>new Date(t*1000).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn');
				note('رصد الهند من '+date(low.shared.since)+' • أقل سعر مرصود '+money(low.shared.low)+' • آخر رصد له '+date(low.shared.at));
				if(low.shared.stale) note('تعذر التحديث، نعرض آخر بيانات محفوظة.');
				if(low.first && low.shared.at===low.shared.since && low.shared.low===final && !low.history && low.manual==null) note('هذا أول رصد، ما فيه مقارنة سابقة.');
			}
			if(low.sharedMissing) note('سجل الهند غير متاح حاليًا. بنحاول تلقائيًا مرة ثانية.');
			if (!low.shared && !low.history && low.manual == null) note(low.first ? 'هذا أول سعر مسجّل على جهازك. ما فيه مقارنة سابقة.' : 'المقارنة من زياراتك السابقة للعبة في هذا المتجر.');
			if (low.itad != null) note('أقل سعر على Steam حسب IsThereAnyDeal ‏'+low.itad/100+' '+currency);
			if (low.unavailable) note('تعذر جلب السجل التاريخي لهذه العملة. تحقق من المفتاح وتغطية الدولة.');
		} else note(pending ? 'جارٍ قراءة سجل الأسعار…' : 'تعذر قراءة السجل');
		if (ends > 0) {
			const countdown = document.createElement('small');
			countdown.className = 'time';
			root.querySelector('aside')!.append(countdown);
			function tick() {
				if (!countdown.isConnected) return;
				const minutes = Math.ceil((ends-Date.now())/60000);
				const duration = (n:number, one:string, two:string, plural:string) =>
					!n ? '' : n===1 ? one : n===2 ? two : n+' '+(n<=10 ? plural : one);
				const remaining = [
					duration(Math.floor(minutes/1440),'يوم','يومين','أيام'),
					duration(Math.floor(minutes/60)%24,'ساعة','ساعتين','ساعات'),
					duration(minutes%60,'دقيقة','دقيقتين','دقائق')
				].filter(Boolean).join(' و');
				countdown.textContent = minutes > 0 ? 'ينتهي العرض خلال '+remaining : 'انتهى وقت العرض، حدّث الصفحة للتحقق من السعر';
				if (minutes > 0) timer = window.setTimeout(tick,Math.min(60000,Math.max(1,ends-Date.now())));
                else {
                    root.querySelector('strong')!.textContent='انتهى العرض';
                    root.querySelector('strong')!.style.color='#9cdbff';
                    root.querySelector('section')!.style.setProperty('--tone','#9cdbff');
                    current.querySelector('em')?.remove();
                }
			}
			tick();
		}
		if (!pending) {
			const details = document.createElement('details');
			details.innerHTML = `<summary>إدخال أقل سعر يدويًا</summary>
				<label>أقل سعر في متجر ${cc.toUpperCase()} بعملة ${currency}
				<input dir="ltr" aria-label="أقل سعر بعملة المتجر" inputmode="decimal"></label>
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
		if (family?.has(id)) note('متوفرة في الفاملي'+(family.get(id) ? ' عند '+family.get(id) : ''),'family');
		if (chosen !== cc) note('دولة المتجر مختلفة عن الإعدادات. طابقها لتفعيل التنبيه.');
		else if (low && ratio && low.low > 0 && final > low.low) {
			const button = document.createElement('button');
			button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 10a7 7 0 0 1 14 0c0 5 2 6 2 7H3c0-1 2-2 2-7M10 20q2 3 4 0"/></svg>نبّهني عند أقل سعر';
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
