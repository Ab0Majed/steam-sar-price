import { makeConverter, markPrice, type Converter } from './prices';
import type { Rates } from './prices';
import { markCapsule, showBanner, type Family } from './family';
import { guardAddToCart, warnInCart } from './guard';

const CSS = `
[data-sar]{white-space:nowrap}
[data-sar]::after{content:attr(data-sar);display:inline-block;margin-left:7px;padding:0 6px;border-radius:3px;background:#1d4a3c;color:#8ff0c6;font-size:.86em;font-weight:600;line-height:1.3;white-space:nowrap;direction:rtl;unicode-bidi:isolate;text-decoration:none;text-shadow:none}
[data-sar-pair]::after{direction:ltr;unicode-bidi:isolate;margin-inline-start:4px;padding:1px 4px;font-size:.9em}
[data-sar-pair]{white-space:normal}
/* Narrow capsules: drop the struck-through price to make room. */
.sale_capsule .discount_prices:has([data-sar]) .discount_original_price{display:none}
.sale_capsule [data-sar]::after{margin-left:5px;padding:0 4px}
/* "My currency only": Steam's text shrinks to nothing and ours is drawn at its size and colour. */
[data-sar-as]{font-size:0!important}
[data-sar][data-sar-as]::after{margin:0;padding:0;background:none;color:inherit;font-size:var(--sar-fs);font-weight:inherit;line-height:normal}
[data-sar-as=text]::after{direction:inherit!important}
[data-sar-as=old]::after{text-decoration:line-through!important}
[data-sar-rel]{position:relative!important}
[data-sar-inline]{display:inline-block!important}
[data-sar-family]::before{content:attr(data-sar-family);position:absolute;top:6px;left:6px;z-index:20;padding:3px 8px;border-radius:3px;background:#1a7f5a;color:#fff;font:600 12px/1.4 "Motiva Sans","Segoe UI",Tahoma,sans-serif;direction:rtl;white-space:nowrap;pointer-events:none;box-shadow:0 1px 4px #0009}
/* Keep clear of Steam's own LIVE tag, which uses the same corner. */
a:has(.broadcast_live_stream_icon) [data-sar-family]::before{top:34px}
#sar-family-banner{margin:0 0 14px;padding:11px 16px;border-radius:4px;background:#1a7f5a;color:#fff;font-size:15px;font-weight:600;direction:rtl;text-align:right}
/* Hide switch: list rows disappear; picture cards fade so Steam's carousels keep their layout. */
[data-sar-hide] [data-sar-card=row]{display:none!important}
[data-sar-hide] [data-sar-card=card]{opacity:.08!important;filter:grayscale(1);transition:opacity .15s}
[data-sar-hide] [data-sar-card=card]:hover{opacity:.9!important;filter:none}`;

export function start(onScan: () => void = () => {}) {
	let convert: Converter | null = null;
	let only = false;
    let paired: Converter | null = null;
	let family: Family | null = null;
	const queue = new Set<Element>();
	let timer = 0;

	const style = document.createElement('style');
	style.textContent = CSS;
	(document.head ?? document.documentElement).appendChild(style);

	const scan = (root: Element) => {
		if (!root.isConnected) return;
		if (convert) {
			// The parent is included so an old/new price pair is judged together.
			const scope = root.parentElement ?? root;
            const cart = location.hostname === 'store.steampowered.com' && /^\/cart(?:\/|$)/.test(location.pathname) ? paired : null;
            const paint = (el: Element) => markPrice(el, convert!, only, cart);
			for (const c of Array.from(scope.children)) paint(c);
			paint(scope);
			root.querySelectorAll('*').forEach(paint);
		}
		if (family?.size) {
			const own = root.closest<HTMLAnchorElement>('a[href*="/app/"]');
			if (own) markCapsule(own, family);
			root.querySelectorAll<HTMLAnchorElement>('a[href*="/app/"]').forEach((a) => markCapsule(a, family!));
			showBanner(family);
			warnInCart(family);
		}
	};
	const flush = () => {
		timer = 0;
		const roots = [...queue];
		queue.clear();
		const batch=new Set(roots);
        for(const r of roots){
            let parent=r.parentElement;
            while(parent&&!batch.has(parent))parent=parent.parentElement;
            if(!parent)scan(r);
        }
        onScan();
	};
	const add = (n: Node | null) => {
		const el = n instanceof Element ? n : n?.parentElement;
		if (!el) return;
		queue.add(el);
		timer ||= window.setTimeout(flush, 120);
	};

	new MutationObserver((list) => {
		for (const m of list) {
			if (m.type !== 'childList') add(m.target);
			else {
				if (m.removedNodes.length && m.target!==document.body && m.target!==document.documentElement) add(m.target);
                else if(m.removedNodes.length)timer ||= window.setTimeout(flush,120);
				m.addedNodes.forEach(add);
			}
		}
	}).observe(document.documentElement, { childList: true, characterData: true, subtree: true, attributeFilter: ['href'] });
	// Capsule images only get a width once they load.
	document.addEventListener('load', (e) => e.target instanceof HTMLImageElement && add(e.target), true);

	guardAddToCart(() => family);
	// Nothing is faded in the cart: there you need to see everything you are paying for.
	const inCart = /^\/cart(\/|$)/.test(location.pathname);

	return {
		setHide(on: boolean) { document.documentElement.toggleAttribute('data-sar-hide', on && !inCart); },
		setRates(r: Rates, from: string, to: string, replace: boolean, cartPair = false) {
            paired = cartPair && from !== 'SAR' ? makeConverter(r, from, 'SAR', true) : null;
            only = replace; convert = makeConverter(r, from, to); add(document.body); },
		setFamily(f: Family) { family = f; add(document.body); },
	};
}
