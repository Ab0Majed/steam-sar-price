import { appearance,copies } from './extras';
import { startClub } from './club';
import { startPlaytimes } from './playtimes';
import { REGIONS } from './currencies';
import { callable } from '@steambrew/webkit';
import { startDeal } from './deal';
import { start } from './run';
import { familyIdOf, loadFamily, showBanner, type Family } from './family';
import { startAlerts } from './alerts';
import { startWishlist } from './wishlist';
import { cleanSettings, countryOf, currencyOf, mountPanel } from './panel';
import type { Rates } from './prices';
import { reply } from './reply';

const getRates = callable<[], string>('getRates');
const setAutoUpdate = callable<[{enabled:boolean}],boolean>('setAutoUpdate');
const getUpdate = callable<[], string>('getUpdate');
const installUpdate = callable<[], string>('installUpdate');
const requestRestart = callable<[], boolean>('requestRestart');
const getSettings = callable<[], string>('getSettings');
const saveSettings = callable<[{ cartPair: boolean; hide: boolean; only: boolean; region: string; to: string }], boolean>('saveSettings');

export default async function WebkitMain() {
	if (window.top !== window && location.pathname.startsWith('/account/familymanagement')) return;
	if (window.top !== window && !/steampowered\.com$/.test(location.hostname)) return;
	if (!document.body) await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));

	let onScan = () => {};
    let shared:Family|undefined
    const copyNames=new Map<string,string>()
	const ui = start(() => onScan());
	let settings = cleanSettings(null);
	let rates: Rates | null = null;
	try {
		const saved = reply(await getSettings());
		settings = cleanSettings(saved);
        if (!saved?.region && location.hostname==='store.steampowered.com') {
            const cc=JSON.parse(document.querySelector('#application_config')?.getAttribute('data-config') || '{}').COUNTRY?.toLowerCase();
            const match=REGIONS.find(r=>r[2]===cc);
            if (match) settings.region=match[0];
        }
	} catch {}
	ui.setHide(settings.hide);

	const panel =
		window.top === window
			? mountPanel(settings, (next) => {
					settings = next;
					apply();
					wishChanged();
					saveSettings({ cartPair: next.cartPair, hide: next.hide, only: next.only, region: next.region, to: next.to }).catch((e: unknown) => console.error('[SAR Price] save failed', e));
				})
			: null;
	let deal: ReturnType<typeof startDeal> | undefined;
	let wishChanged = () => {};
	const apply = () => {
		ui.setHide(settings.hide);
		if (rates) ui.setRates(rates, currencyOf(settings.region), settings.to, settings.only, settings.cartPair);
		deal?.draw();
		panel?.showRate(rates, settings);
	};
	getRates()
		.then((raw) => {
			rates = reply(raw)?.rates ?? null;
			apply();
		})
		.catch((e: unknown) => {
			console.error('[SAR Price] rates failed', e);
			apply();
		});

	if (panel) {
        appearance(panel.designBox);
		// The update check may finish after this page loaded, so ask again whenever the panel opens.
		const refreshUpdate = () =>
			getUpdate()
				.then((raw) =>
					panel.showUpdate(
						reply(raw),
						async () => String(reply(await installUpdate()) ?? ''),
						async () => reply(await requestRestart()) === true,
						async (enabled:boolean) => reply(await setAutoUpdate({enabled})) === true,
					),
				)
				.catch((e) => console.error('[SAR Price] update check failed', e));
		refreshUpdate();
		panel.onOpen(refreshUpdate);
		const wishlist = startWishlist(panel.wishBox, () => ({ to: settings.to, cc: countryOf(settings.region) }), panel.isOpen);
		panel.onOpen(wishlist.refresh);
		wishChanged = wishlist.settingsChanged;
		const alerts = startAlerts(() => ({ to: settings.to, cc: countryOf(settings.region) }), panel.showAlerts);
		if (location.hostname === 'store.steampowered.com') {
			const scanCopies=copies(id=>!!shared?.has(id),(id,names)=>{
                copyNames.set(id,names)
                if(!shared?.has(id))return
                shared.set(id,names)
                showBanner(shared)
                deal?.updateOwners(id)
            });
            const club = startClub(panel.clubBox,()=>({cc:countryOf(settings.region),to:settings.to}));
            wishChanged=()=>{wishlist.settingsChanged();club.changed()};
            const showPlaytimes = startPlaytimes();
            deal = startDeal(() => ({cc:countryOf(settings.region),to:settings.to,rates}), alerts.preset);
			onScan = () => {
				deal?.mount();
                showPlaytimes();
				alerts.mount();
                club.mount();scanCopies();
				// One game can appear in several places on a page; count it once.
				const ids = Array.from(document.querySelectorAll('[data-sar-card]'), (c) => familyIdOf(c));
				panel.showHidden(new Set(ids.filter(Boolean)).size);
			};
			onScan();
		}
	}

	if (location.hostname !== 'store.steampowered.com') return panel?.showFamily('تشتغل في صفحات المتجر');
	for (let tries = 0; tries < 40; tries++) {
		try {
			const family = await loadFamily();
			if (family) {
				shared=family
                for(const [id,names] of copyNames)if(family.has(id))family.set(id,names)
                ui.setFamily(family);
				deal?.setFamily(family);
				panel?.showFamily(family.size ? `${family.size} لعبة عندهم وما هي عندك` : 'ما فيه ألعاب فاملي في مكتبتك');
				return;
			}
		} catch (e) {
			console.error('[SAR Price] family failed', e);
		}
		await new Promise((r) => setTimeout(r, 3000));
	}
	panel?.showFamily('تعذر الجلب من مكتبة ستيم');
}

