import { callable } from '@steambrew/client';
import { reply } from '../webkit/reply';

const setFamily = callable<[{ data: string }], boolean>('setFamily');

export const ownerName = (accountId: number): string => {
	try {
		const p = (window as any).friendStore.m_FriendsUIFriendStore.GetPlayer(accountId);
		return p?.displayname || p?.persona?.m_strPlayerName || '';
	} catch {
		return '';
	}
};

/** Steam's own library marks a game that belongs to someone else with that person's account id. */
export function steamRoster(user:any) {
	const group=String(user?.strFamilyGroupID ?? '')
	const account=String(user?.strSteamID ?? '')
	const rows=user?.rgFamilyGroupMembers
	if(user?.bIsOfflineMode || !/^[1-9]\d{0,19}$/.test(group) || !/^\d{17}$/.test(account) || !Array.isArray(rows) || !rows.length) return
	const ids=new Set([account])
	for(const row of rows){
		const id=Number(row?.accountid)
		if(!Number.isInteger(id)||id<=0||id>4294967295)return
		ids.add((BigInt('76561197960265728')+BigInt(id)).toString())
	}
	if(ids.size>6)return
	return {group,roster:[...ids].sort(),name:String(user.strPersonaName||user.strPlayerName||'Steam').slice(0,16)}
}

function readLibrary() {
	const all: any[] = Array.from((window as any).appStore?.allApps ?? []);
	const apps: Record<string,string> = {}, titles:Record<string,string> = {};
	for (const a of all) if (a?.owner_account_id) { apps[a.appid]=ownerName(a.owner_account_id); if(a.app_type===1) titles[a.appid]=a.display_name; }
	return { steam:steamRoster((window as any).App?.m_CurrentUser), total: all.length, apps, titles, account: String((window as any).App?.m_CurrentUser?.strSteamID || "") };
}

/** Sends the family list to the backend, where store pages can read it, and keeps it up to date. */
export function watchFamily() {
	let sent = '';
	let lastTotal = -1;
	let lastRoster = '';
    let previousAccount = '';
	const tick = async () => {
		let settled = false;
		try {
			const lib = readLibrary();
			// The library fills in gradually after login, so wait until its size stops changing.
			const roster = JSON.stringify(lib.steam ?? null);
			settled = roster === lastRoster && !!lib.account && lib.account === previousAccount && lib.total === lastTotal;
            if (previousAccount && previousAccount !== lib.account) {
                sent = '';
                await setFamily({data:JSON.stringify({apps:{},total:0,account:''})});
            }
            lastRoster=roster;
            previousAccount=lib.account;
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
