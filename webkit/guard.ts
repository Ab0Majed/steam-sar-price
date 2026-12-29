import { appIdOf, type Family } from './family';

const CSS = `
:host{all:initial}
*{box-sizing:border-box;font-family:"Motiva Sans","Segoe UI",Tahoma,sans-serif}
.shade{position:fixed;inset:0;z-index:2147483001;display:grid;place-items:center;background:#000a;direction:rtl}
.box{width:min(420px,90vw);padding:22px;border:1px solid #ffffff1f;border-radius:8px;background:#1b2838;color:#dfe6ec;box-shadow:0 10px 40px #000c;font-size:15px;line-height:1.6}
h2{margin:0 0 6px;font-size:18px;color:#fff}
p{margin:0 0 18px;color:#b9c6d0}
.row{display:flex;gap:10px}
button{padding:9px 16px;border:0;border-radius:4px;background:#2a475e;color:#fff;font-size:14px;font-weight:600;cursor:pointer}
button.main{background:#1a7f5a}
button:hover{filter:brightness(1.15)}
button:focus-visible{outline:2px solid #66c0f4;outline-offset:2px}
.toast{position:fixed;left:18px;bottom:18px;z-index:2147483000;width:min(360px,80vw);padding:14px 16px;border:1px solid #e0a93b66;border-right:4px solid #e0a93b;border-radius:6px;background:#1b2838;color:#dfe6ec;box-shadow:0 8px 26px #000a;font-size:14px;line-height:1.7;direction:rtl}
.toast b{color:#ffd27a}
.toast button{margin-top:8px;padding:5px 12px;font-size:13px}`;

const mount = (id: string) => {
	document.getElementById(id)?.remove();
	const host = document.createElement('div');
	host.id = id;
	const root = host.attachShadow({ mode: 'open' });
	const style = document.createElement('style');
	style.textContent = CSS;
	root.appendChild(style);
	document.body.appendChild(host);
	return { host, root };
};
const el = (tag: string, text = '', cls = '') => {
	const e = document.createElement(tag);
	e.textContent = text;
	e.className = cls;
	return e;
};
const owner = (name?: string) => (name ? `عند ${name} في الفاملي` : 'موجودة في الفاملي');

function confirmAdd(name: string | undefined, proceed: () => void) {
	const { host, root } = mount('sar-family-confirm');
	const shade = el('div', '', 'shade');
	const box = el('div', '', 'box');
	box.setAttribute('role', 'alertdialog');
	const row = el('div', '', 'row');
	const no = el('button', 'لا، خلاص', 'main');
	const yes = el('button', 'أضفها للسلة');
	const close = () => {
		host.remove();
		document.removeEventListener('keydown', onKey, true);
	};
	const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
	document.addEventListener('keydown', onKey, true);
	no.onclick = close;
	yes.onclick = () => {
		close();
		proceed();
	};
	shade.onclick = (e) => e.target === shade && close();
	row.append(no, yes);
	box.append(el('h2', 'هذي اللعبة عندكم!'), el('p', `اللعبة ${owner(name)}، وتقدر تلعبها بدون ما تشتريها. متأكد تبي تشتريها؟`), row);
	shade.append(box);
	root.append(shade);
	no.focus();
}

/** On a family game's page, asks before "Add to Cart". DLC buttons are left alone. */
export function guardAddToCart(getFamily: () => Family | null) {
	let allowed: Element | null = null;
	document.addEventListener(
		'click',
		(e) => {
			const link = (e.target as Element | null)?.closest?.('#game_area_purchase .btn_addtocart a[href]');
			const id = appIdOf(location.href);
			if (!link || !id || !/add(Bundle)?ToCart\(/i.test(link.getAttribute('href')!)) return;
			if (link.closest('#gameAreaDLCSection')) return;
			if (allowed === link) return void (allowed = null);
			const family = getFamily();
			if (!family?.has(id)) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			confirmAdd(family.get(id), () => {
				allowed = link;
				(link as HTMLElement).click();
			});
		},
		true,
	);
}

/** Games in the cart: picture links without a price, outside Steam's "recommended" strip. */
export function cartFamilyGames(family: Family): Map<string, string> {
	const found = new Map<string, string>();
	document.querySelectorAll<HTMLAnchorElement>('a[href*="/app/"]').forEach((a) => {
		const id = appIdOf(a.href);
		if (!id || !family.has(id) || !a.querySelector('img') || a.textContent!.trim() || a.closest('.ImpressionTrackedElement')) return;
		const slug = /\/app\/\d+\/([^/?#]+)/.exec(a.href)?.[1] ?? '';
		found.set(id, decodeURIComponent(slug).replace(/_+/g, ' ').trim() || `App ${id}`);
	});
	return found;
}

let shownFor = '';
export function warnInCart(family: Family) {
	if (!/^\/cart(\/|$)/.test(location.pathname)) return;
	const games = cartFamilyGames(family);
	const key = [...games.keys()].sort().join();
	if (key === shownFor) return;
	shownFor = key;
	document.getElementById('sar-family-cart')?.remove();
	if (!games.size) return;
	const { host, root } = mount('sar-family-cart');
	const box = el('div', '', 'toast');
	box.setAttribute('role', 'status');
	box.append(el('b', games.size === 1 ? 'في سلتك لعبة عندكم في الفاملي:' : `في سلتك ${games.size} ألعاب عندكم في الفاملي:`));
	games.forEach((title, id) => {
		const line = el('div');
		const t = el('bdi', title);
		line.append('• ', t, family.get(id) ? ` (عند ${family.get(id)})` : '');
		box.append(line);
	});
	const ok = el('button', 'فهمت');
	ok.onclick = () => host.remove();
	box.append(ok);
	root.append(box);
}
