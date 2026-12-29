import { callable } from '@steambrew/webkit';
import { parseTarget } from './alerts';
import { format } from './prices';
import { reply } from './reply';

type Hit = { name?: string; off: number; price?: number };
type Wish = { pct: number; to: string; count: number; checking: boolean; hits: Record<string, Hit> };

const getWish = callable<[], string>('getWish');
const saveWish = callable<[{ data: string }], boolean>('saveWish');
const setWishlist = callable<[{ data: string }], boolean>('setWishlist');

export const WISH_CSS = `
.wish{margin-top:12px;padding-top:11px;border-top:1px solid #ffffff1a}
.wish b{display:block;margin-bottom:7px;color:#dfe6ec}
.wish .row{display:flex;align-items:center;gap:7px}
.wish input{width:52px;padding:7px 4px;border:1px solid #ffffff2b;border-radius:5px;background:#101822;color:#fff;font-size:14px;text-align:center}
.wish input:focus-visible{outline:2px solid #66c0f4;outline-offset:1px}
.wish button{width:auto;height:auto;padding:8px 12px;border:0;border-radius:5px;background:#2a475e;color:#e6f3fb;font-size:13px;font-weight:600;box-shadow:none}
.wish button.main{background:#1a7f5a;color:#fff}
.wish button:hover{filter:brightness(1.18)}
.wish .say{margin-top:7px;color:#a9b8c4;font-size:12px}
.wish .say.bad{color:#ff9d8a}
.wish .hits:not(:empty){margin-top:6px;max-height:170px;overflow:auto}
.wish .hits a{display:flex;gap:8px;padding:4px 0;color:#c7e6f7;text-decoration:none}
.wish .hits a:hover{text-decoration:underline}
.wish .hits bdi{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wish .hits span{color:#8ff0c6;white-space:nowrap}`;

/** App ids on the signed-in user's wishlist, or null when the store isn't signed in. */
async function readWishlist(): Promise<string[] | null> {
	const res = await fetch('https://store.steampowered.com/dynamicstore/userdata/', { credentials: 'include', cache: 'no-store' });
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	const user = await res.json();
	const filled = (list: unknown) => Array.isArray(list) && list.length > 0;
	// Signed out, Steam answers with every list empty. Every account owns at least one package.
	if (!filled(user.rgWishlist) && !filled(user.rgOwnedPackages) && !filled(user.rgOwnedApps)) return null;
	return (Array.isArray(user.rgWishlist) ? user.rgWishlist : []).map(String);
}

const games = (n: number) => (n === 1 ? 'لعبة وحدة' : n === 2 ? 'لعبتين' : n <= 10 ? `${n} ألعاب` : `${n} لعبة`);

/** One discount percentage for the whole wishlist, set in the arrow panel. */
export function startWishlist(box: HTMLElement, where: () => { to: string; cc: string }, isOpen: () => boolean) {
	const inStore = location.hostname === 'store.steampowered.com';
	let wish: Wish | null = null;

	const title = document.createElement('b');
	title.textContent = '🔔 نبّهني إذا نزلت لعبة من أمنياتي';
	const row = document.createElement('div');
	row.className = 'row';
	const input = document.createElement('input');
	input.inputMode = 'numeric';
	input.placeholder = '75';
	input.setAttribute('aria-label', 'نسبة الخصم لقائمة الأمنيات');
	const on = document.createElement('button');
	on.className = 'main';
	const off = document.createElement('button');
	off.textContent = 'إيقاف';
	row.append('خصم', input, '%', on, off);
	const note = document.createElement('div');
	note.className = 'say';
	note.setAttribute('role', 'status');
	const hits = document.createElement('div');
	hits.className = 'hits';
	box.append(title, row, note, hits);
	const say = (text: string, bad = false) => {
		note.textContent = text;
		note.classList.toggle('bad', bad);
	};

	const draw = () => {
		const active = !!wish && wish.pct > 0;
		on.textContent = active ? 'حفظ' : 'شغّل';
		off.hidden = !active;
		off.style.display = active ? '' : 'none';
		hits.textContent = '';
		if (!wish || !active) return say('');
		const found = Object.entries(wish.hits).sort((a, b) => b[1].off - a[1].off);
		if (!wish.count) say('قائمة أمنياتك فاضية، ضف لها ألعاب وبننبهك عليها.');
		else if (wish.checking) say(`نشيّك على ${games(wish.count)}…`);
		else say(`نراقب ${games(wish.count)} على خصم ${wish.pct}% أو أكثر. ${found.length ? `وصل منها الحين ${found.length}:` : 'ما وصل منها شي للحين.'}`);
		for (const [id, hit] of found) {
			const link = document.createElement('a');
			link.href = `https://store.steampowered.com/app/${id}/`;
			const name = document.createElement('bdi');
			name.textContent = link.title = hit.name || `App ${id}`;
			const price = document.createElement('span');
			price.textContent = `-${hit.off}%${hit.price ? ` · ${format(hit.price, wish.to)}` : ''}`;
			price.dir = 'ltr';
			link.append(name, price);
			hits.append(link);
		}
	};

	let timer = 0;
	const refresh = async () => {
		clearTimeout(timer);
		try {
			const next = reply<Wish>(await getWish());
			if (typeof next?.pct !== 'number') return;
			if (!wish) input.value = next.pct ? String(next.pct) : '';
			wish = next;
			draw();
			if (wish.checking && isOpen()) timer = window.setTimeout(refresh, 2_000);
		} catch (e) {
			console.error('[SAR Price] wishlist failed', e);
		}
	};
	const sync = async () => {
		const ids = await readWishlist();
		if (ids) await setWishlist({ data: JSON.stringify({ ids }) });
		return ids !== null;
	};
	const save = async (pct: number) => reply(await saveWish({ data: JSON.stringify({ pct, ...where() }) }).catch(() => false)) === true;

	on.onclick = async () => {
		const pct = parseTarget(input.value.replace(/[%٪]/g, ''));
		if (!(pct >= 1 && pct <= 100)) return say('اكتب نسبة من 1 إلى 100، مثل 75', true);
		if (!inStore) return say('شغّلها من صفحة المتجر', true);
		on.disabled = true;
		say('نقرأ قائمة أمنياتك…');
		try {
			if (!(await sync())) return say('سجّل دخولك في المتجر أول، ثم جرّب', true);
			if (!(await save(pct))) return say('ما انحفظ، جرّب مرة ثانية', true);
			input.value = String(pct);
			await refresh();
		} catch (e) {
			console.error('[SAR Price] wishlist failed', e);
			say('ما قدرنا نقرأ قائمة أمنياتك، جرّب مرة ثانية', true);
		} finally {
			on.disabled = false;
		}
	};
	off.onclick = async () => {
		if (!(await save(0))) return say('ما انحفظ، جرّب مرة ثانية', true);
		await refresh();
	};
	input.onkeydown = (e) => void (e.key === 'Enter' && on.click());
	// Steam's page has keyboard shortcuts of its own; Escape still closes the panel.
	for (const t of ['keydown', 'keyup', 'keypress'] as const) box.addEventListener(t, (e) => e.key !== 'Escape' && e.stopPropagation());

	draw();
	// Each store page brings the list up to date, only while the alert is on.
	refresh().then(async () => {
		if (!inStore || !wish || !(wish.pct > 0)) return;
		try {
			await sync();
			await refresh();
		} catch (e) {
			console.error('[SAR Price] wishlist sync failed', e);
		}
	});
	return {
		refresh,
		settingsChanged: () => void (wish && wish.pct > 0 && save(wish.pct).then(refresh)),
	};
}
