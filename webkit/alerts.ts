import { callable } from '@steambrew/webkit';
import { TARGETS } from './currencies';
import { appIdOf } from './family';
import { format } from './prices';
import { reply } from './reply';

/** pct: at least this much discount. target: at most this price. An alert has one of the two. */
export type Alert = { name: string; pct?: number; target?: number; to: string; cc: string; hit: boolean; price?: number; off?: number };
export type Alerts = Record<string, Alert>;

export const describeAlert = (a: Alert) => (a.pct ? `خصم ${a.pct}%` : format(a.target!, a.to));

const getAlerts = callable<[], string>('getAlerts');
const saveAlert = callable<[{ data: string }], boolean>('saveAlert');
const deleteAlert = callable<[{ id: string }], boolean>('deleteAlert');
const testAlert = callable<[{ data: string }], boolean>('testAlert');

const CSS = `
:host{all:initial;display:block;margin:0 0 7px}
*{box-sizing:border-box;font-family:"Motiva Sans","Segoe UI",Tahoma,sans-serif}
.box{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 10px;border-radius:4px;background:var(--sar-base,#16202d);box-shadow:inset 0 0 0 1px var(--sar-tone,#ffffff18);color:var(--sar-ink,#dfe6ec);font-size:14px;direction:rtl}
.box.on{border-right:3px solid #1a7f5a}
select{padding:5px 7px;border:1px solid #ffffff2b;border-radius:4px;background:#0e141b;color:#fff;font-size:14px}
input{width:76px;padding:5px 7px;border:1px solid #ffffff2b;border-radius:4px;background:#0e141b;color:#fff;font-size:14px;text-align:center}
button{padding:6px 10px;border:0;border-radius:4px;background:var(--sar-tone,#2a475e);color:var(--sar-button-text,#e6f3fb);font-size:13px;font-weight:600;cursor:pointer}
button.main{background:#1a7f5a;color:#fff}
button:hover{filter:brightness(1.18)}
button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #66c0f4;outline-offset:1px}
.note{flex-basis:100%;color:#a9b8c4;font-size:12px}
.note:empty{display:none}
.bad{color:#ff9d8a}`;

/** Accepts "50", "49.5", "49,5" and Arabic digits. */
export function parseTarget(s: string): number {
	const t = s.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٫,]/g, '.');
	return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

/** The price-alert bar on a game's page, and the shared list shown in the arrow panel. */
export function startAlerts(where: () => { to: string; cc: string }, showList: (a: Alerts, remove: (id: string) => void) => void) {
	let preset = (_price:number) => {};
	let alerts: Alerts = {};
	let draw = () => {};

	const refresh = async () => {
		try {
			alerts = reply<Alerts>(await getAlerts()) || {};
		} catch (e) {
			console.error('[SAR Price] alerts failed', e);
		}
		showList(alerts, remove);
		draw();
	};
	const remove = async (id: string) => {
		await deleteAlert({ id });
		await refresh();
	};

	const mount = () => {
		const id = appIdOf(location.href);
		const target = document.querySelector('#game_area_purchase');
		if (!id || !target?.querySelector('.game_purchase_price, .discount_final_price') || document.getElementById('sar-alert')) return;
		const name = document.querySelector('#appHubAppName')?.textContent?.trim() || document.title || `App ${id}`;
		const host = document.createElement('div');
		host.id = 'sar-alert';
		const root = host.attachShadow({ mode: 'open' });
		const style = document.createElement('style');
		style.textContent = CSS;
		const box = document.createElement('div');
		root.append(style, box);
		// Steam's page has keyboard shortcuts of its own; keep typing in here to ourselves.
		for (const t of ['keydown', 'keyup', 'keypress']) host.addEventListener(t, (e) => e.stopPropagation());

		const button = (text: string, onclick: () => void, cls = '') => {
			const b = document.createElement('button');
			b.textContent = text;
			b.className = cls;
			b.onclick = onclick;
			return b;
		};
		const note = document.createElement('div');
		note.className = 'note';
		note.setAttribute('role', 'status');
		const say = (text: string, bad = false) => {
			note.textContent = text;
			note.classList.toggle('bad', bad);
		};

		let editing = false;
		const form = (current?: Alert) => {
			const to = where().to;
			const kind = document.createElement('select');
			kind.setAttribute('aria-label', 'نوع التنبيه');
			kind.append(new Option('الخصم', 'pct'), new Option('السعر', 'price'));
			kind.value = current?.target ? 'price' : 'pct';
			const input = document.createElement('input');
			input.inputMode = 'decimal';
			input.value = String(current?.pct ?? current?.target ?? '');
			const unit = document.createElement('span');
			const paint = () => {
				const pct = kind.value === 'pct';
				unit.textContent = pct ? '% أو أكثر' : `${TARGETS[to][1]} وتحت`;
				input.placeholder = pct ? '75' : '50';
				input.setAttribute('aria-label', pct ? 'نسبة الخصم' : 'السعر');
			};
			kind.onchange = () => {
				input.value = '';
				say('');
				paint();
				input.focus();
			};
			paint();
			const save = async () => {
				const pct = kind.value === 'pct';
				const value = parseTarget(input.value.replace(/[%٪]/g, ''));
				if (pct && !(value >= 1 && value <= 100)) return say('اكتب نسبة من 1 إلى 100، مثل 75', true);
				if (!(value > 0)) return say('اكتب رقم صحيح، مثل 50', true);
				const data = JSON.stringify({ id, name, to, cc: where().cc, ...(pct ? { pct: value } : { target: value }) });
				if (reply(await saveAlert({ data }).catch(() => false)) !== true) return say('ما انحفظ التنبيه، جرّب مرة ثانية', true);
				editing = false;
				say('انحفظ. نشيّك على العروض كل نص ساعة طول ما Steam شغّال.');
				await refresh();
			};
			input.onkeydown = (e) => void (e.key === 'Enter' && save());
			box.append('🔔 نبّهني إذا وصل', kind, input, unit, button('حفظ', save, 'main'));
			if (editing) box.append(button('رجوع', () => ((editing = false), say(''), draw())));
		};
		draw = () => {
			const a = alerts[id];
			box.textContent = '';
			box.className = a ? 'box on' : 'box';
			if (a && !editing) {
				const text = document.createElement('span');
				text.textContent = `${a.hit ? '✅ وصل اللي تبيه' : '🔔 بننبهك إذا وصل'}: ${describeAlert(a)} ${a.pct ? 'أو أكثر' : 'وتحت'}`;
				box.append(
					text,
					button('تعديل', () => ((editing = true), draw(), root.querySelector('input')?.focus())),
					button('حذف', () => (say(''), void remove(id))),
				);
			} else form(a);
			box.append(
				button('جرّب التنبيه', async () => {
					const ok = reply(await testAlert({ data: JSON.stringify({ id, name }) }).catch(() => false)) === true;
					say(ok ? 'بيطلع لك إشعار تجريبي مع صوت خلال ثواني.' : 'ما قدرنا نرسل التجربة', !ok);
				}),
				note,
			);
		};
		preset = (price) => {
			editing = true;
			draw();
			const kind = root.querySelector('select')!;
			kind.value = 'price';
			kind.dispatchEvent(new Event('change'));
			const input = root.querySelector('input')!;
			input.value = String(price);
			say(alerts[id] ? 'اضغط حفظ لاستبدال تنبيهك الحالي بهذا السعر.' : 'اضغط حفظ لتأكيد التنبيه.');
			host.scrollIntoView({block:'nearest'});
		};
		target.parentElement!.insertBefore(host, target);
		draw();
	};

	refresh();
	return { mount, preset:(price:number)=>preset(price) };
}
