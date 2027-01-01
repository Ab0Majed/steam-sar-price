import { callable } from '@steambrew/webkit';
import { reply } from './reply';

/** appid -> name of the family member who owns it (games you own yourself are not in it) */
export type Family = Map<string, string>;

const getFamily = callable<[], string>('getFamily');

/** The list comes from the Steam client's own library (see frontend/family.ts). Null while Steam is still loading it. */
export async function loadFamily(): Promise<Family | null> {
	const list = reply<{ apps?: Record<string, string> } | ''>(await getFamily());
	return list && list.apps ? new Map(Object.entries(list.apps)) : null;
}

export const appIdOf = (href: string) => /^https:\/\/store\.steampowered\.com\/(?:agecheck\/)?app\/(\d+)/.exec(href)?.[1];

/** App id of a marked card, which is the link itself or a wrapper around it. */
export const familyIdOf = (card: Element) =>
	appIdOf((card.matches('a') ? card : card.querySelector('a[href*="/app/"]'))?.getAttribute('href') ?? '');

export function markCapsule(a: HTMLAnchorElement, family: Family) {
	const id = appIdOf(a.href);
	const old = a.querySelector('[data-sar-family]') ?? a.closest('[data-sar-family]');
	if (!id || !family.has(id)) {
		old?.removeAttribute('data-sar-family');
		a.closest('[data-sar-card]')?.removeAttribute('data-sar-card');
		return;
	}
	if (old) return;
	const bigImg = (el: Element | null) => Array.from(el?.querySelectorAll('img') ?? []).find((i) => i.offsetWidth >= 80);
	// Big home-page cards are an empty link laid over the picture, so the picture sits next to the link.
	const overlay = !a.childElementCount && a.offsetWidth >= 80;
	const img = bigImg(overlay ? a.parentElement : a);
	const host = overlay ? a.parentElement : img?.parentElement;
	if (!host || !img) return;
	const box = getComputedStyle(host);
	if (box.position === 'static') host.setAttribute('data-sar-rel', '');
	if (box.display === 'inline') host.setAttribute('data-sar-inline', ''); // else the badge lands under the picture
	const card = overlay ? host : (a.closest('.ImpressionTrackedElement') ?? a);
	card.setAttribute('data-sar-card', a.matches('.search_result_row, .tab_item, .tab_row_item') ? 'row' : 'card');
	host.setAttribute('data-sar-family', img.offsetWidth >= 160 ? 'موجودة في الفاملي' : 'الفاملي');
}

export function showBanner(family: Family) {
	const id = appIdOf(location.href);
	const existing=document.getElementById('sar-family-banner');
    if (!id || !family.has(id)) { existing?.remove(); return }
	const target = document.querySelector('#game_area_purchase, .game_area_purchase_game_wrapper');
	if (!target) return;
	const div = existing ?? document.createElement('div');
	div.id = 'sar-family-banner';
	const owners = family.get(id);
	const label = 'هذي اللعبة موجودة في الفاملي' + (owners ? ` — عند: ${owners}` : '');
	if(div.textContent!==label)div.textContent=label;
    if(!existing)target.parentElement!.insertBefore(div, target);
}
