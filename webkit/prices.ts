import { SYMBOLS, TARGETS } from './currencies';

export type Rates = Record<string, number>; // units per 1 SAR

const NUM = '\\d+(?:(?:[.,]\\d{2,3}|[\\u00a0\\u202f ]\\d{3})(?!\\d))*';
const esc = (s: string) => s.replace(/[.$/]/g, '\\$&');
const alt = (list: string[]) => list.sort((a, b) => b.length - a.length).map(esc).join('|');

/** "1,499.00" / "1.499,00" / "1 499" -> 1499 */
export function parseAmount(s: string, code = ''): number {
	if (code === 'KWD') return Number(s.replace(/,/g, '')); // three decimals
	const m = /[.,](\d{2})$/.exec(s);
	const whole = (m ? s.slice(0, m.index) : s).replace(/\D/g, '');
	return Number(whole + (m ? '.' + m[1] : ''));
}

export function format(value: number, to: string): string {
	const digits = new Intl.NumberFormat('en', { style: 'currency', currency: to }).resolvedOptions().maximumFractionDigits;
	return `${value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${TARGETS[to][1]}`;
}

/** value: "11.60 ر.س". replaced: the same text with the price swapped, e.g. "Under 20.15 ر.س". */
export type Converted = { value: string; replaced: string };
export type Converter = (text: string) => Converted | null;

/** `from` settles symbols shared by several currencies (¥, P, R); every other symbol is recognised by itself. */
export function makeConverter(rates: Rates, from: string, to: string): Converter {
	const map: Record<string, string> = { ...SYMBOLS };
	if (from === 'CNY') map['¥'] = 'CNY';
	const suffix = alt(Object.keys(map));
	if (from === 'PHP') map.P = 'PHP';
	if (from === 'ZAR') map.R = 'ZAR';
	const re = new RegExp(`(?<!\\p{L})(${alt(Object.keys(map))})\\s?(${NUM})|(${NUM})(?:,--)?\\s?(${suffix})(?!\\p{L})`, 'u');
	return (text) => {
		const m = re.exec(text);
		if (!m) return null;
		const code = map[m[1] ?? m[4]];
		const amount = parseAmount(m[2] ?? m[3], code);
		if (code === to || !rates[code] || !rates[to] || !(amount > 0)) return null;
		const before = text.slice(0, m.index);
		const sign = /-\s?$/.test(before) ? '-' : '';
		const value = sign + format((amount / rates[code]) * rates[to], to);
		return { value, replaced: (sign ? before.replace(/-\s?$/, '') : before) + value + text.slice(m.index + m[0].length) };
	};
}

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'OPTION', 'TITLE']);
const ownText = (el: Element) => {
	let t = '';
	for (const n of Array.from(el.childNodes)) if (n.nodeType === 3) t += (n as Text).data;
	return t.trim();
};
/** Nothing but a price, unlike "Under ₹ 500". */
const isBarePrice = (el: Element | null, convert: Converter) => {
	const c = el && convert(ownText(el));
	return !!c && c.replaced === c.value;
};

const clear = (el: HTMLElement) => {
	if (!el.hasAttribute('data-sar')) return;
	el.removeAttribute('data-sar');
    el.removeAttribute('data-sar-pair');
	el.removeAttribute('data-sar-as');
	el.style.removeProperty('--sar-fs');
};

/**
 * The converted value is painted with CSS ::after, so Steam's own (React) DOM is never altered.
 * only = false: a badge next to Steam's price. only = true: Steam's price is hidden and ours takes its place.
 */
export function markPrice(node: Element, convert: Converter, only: boolean, cart: Converter | null = null) {
	if (SKIP.has(node.tagName)) return;
	const el = node as HTMLElement;
	const text = ownText(el);
	// Keep Steam's original price in place. Recommendations and wallet keep store settings.
    if (cart && text.length <= 60 && /₹|\bINR\b/i.test(text) &&
        !el.closest('#global_header, #global_actions, .discount_aria_label, .sale_capsule, .store_capsule, .store_capsule_frame, a[href*="/app/"], [class*="recommend" i], [class*="capsule" i]')) {
        const pair = cart(text.replace(/\bINR\b/ig,'₹'));
        if (pair && pair.replaced === pair.value) {
            if (el.hasAttribute('data-sar-as')) clear(el);
            const amount = '= ' + pair.value;
            if (el.getAttribute('data-sar') !== amount) el.setAttribute('data-sar', amount);
            el.setAttribute('data-sar-pair','');
            return;
        }
    }
    if (el.hasAttribute('data-sar-pair')) clear(el);
    const found = text && text.length <= 60 && !el.matches('.discount_aria_label') ? convert(text) : null;
	if (!found) return clear(el);
	const old = el.matches('.discount_original_price, .StoreOriginalPrice, strike, s') ||
		(found.replaced === found.value && isBarePrice(el.nextElementSibling, convert));

	// Hiding the text would also hide child elements, so those few places keep the badge.
	if (only && !el.childElementCount) {
		if (!el.hasAttribute('data-sar-as')) {
			el.style.setProperty('--sar-fs', getComputedStyle(el).fontSize);
			// Steam strikes most old prices with a line of its own; add one only where it doesn't.
			const line = old && getComputedStyle(el, '::before').content === 'none';
			el.setAttribute('data-sar-as', line ? 'old' : found.replaced === found.value ? 'price' : 'text');
		}
		if (el.getAttribute('data-sar') !== found.replaced) el.setAttribute('data-sar', found.replaced);
		return;
	}
	if (old) return clear(el); // next to each other, only the price you pay is converted
	if (el.hasAttribute('data-sar-as')) clear(el);
	if (el.getAttribute('data-sar') !== found.value) el.setAttribute('data-sar', found.value);
}
