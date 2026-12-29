import { callable } from '@steambrew/client';
import { reply } from '../webkit/reply';

const setFamily = callable<[{ data: string }], boolean>('setFamily');

const ownerName = (accountId: number): string => {
	try {
		const p = (window as any).friendStore.m_FriendsUIFriendStore.GetPlayer(accountId);
		return p?.displayname || p?.persona?.m_strPlayerName || '';
	} catch {
		return '';
	}
};

/** Steam's own library marks a game that belongs to someone else with that person's account id. */
function readLibrary() {
	const all: any[] = Array.from((window as any).appStore?.allApps ?? []);
	const apps: Record<string, string> = {};
	for (const a of all) if (a?.owner_account_id) apps[a.appid] = ownerName(a.owner_account_id);
	return { total: all.length, apps };
}

/** Sends the family list to the backend, where store pages can read it, and keeps it up to date. */
export function watchFamily() {
	let sent = '';
	let lastTotal = -1;
	const tick = async () => {
		let settled = false;
		try {
			const lib = readLibrary();
			// The library fills in gradually after login, so wait until its size stops changing.
			settled = lib.total > 0 && lib.total === lastTotal;
			lastTotal = lib.total;
			const data = JSON.stringify(lib);
			if (settled && data !== sent && reply(await setFamily({ data })) === true) sent = data;
		} catch (e) {
			console.error('[SAR Price] family list failed', e);
		}
		setTimeout(tick, settled ? 60_000 : 3_000);
	};
	tick();
}
