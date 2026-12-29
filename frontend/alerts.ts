import { callable, toaster } from '@steambrew/client';
import { format } from '../webkit/prices';
import { reply } from '../webkit/reply';

type Notice = { id: string; name: string; price?: number; to: string; off?: number; test?: boolean; update?: string; restart?: boolean; wish?: number; names?: string[] };

const pollAlerts = callable<[], string>('pollAlerts');

let audio: AudioContext | null = null;

/** A short three-note chime of our own. Returns false when the client won't let us play sound. */
async function chime(): Promise<boolean> {
	try {
		audio ??= new AudioContext();
		if (audio.state !== 'running') await Promise.race([audio.resume(), new Promise((r) => setTimeout(r, 500))]);
		if (audio.state !== 'running') return false;
		[784, 988, 1319].forEach((hz, i) => {
			const at = audio!.currentTime + 0.05 + i * 0.16;
			const tone = audio!.createOscillator();
			const volume = audio!.createGain();
			tone.frequency.value = hz;
			volume.gain.setValueAtTime(0.0001, at);
			volume.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
			volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
			tone.connect(volume).connect(audio!.destination);
			tone.start(at);
			tone.stop(at + 0.55);
		});
		return true;
	} catch {
		return false;
	}
}

const describe = (n: Notice) =>
	[`${n.name}:`, n.off ? `خصم ${n.off}%` : '', n.price ? `${n.off ? 'وصارت' : 'صارت'} ${format(n.price, n.to)}` : ''].filter(Boolean).join(' ');

async function show(n: Notice) {
	const client = (window as any).SteamClient;
	if (n.restart) return void client.User.StartRestart(false); // the user pressed "restart Steam"
	const played = await chime();
	if (n.update) {
		toaster.toast({
			title: 'SAR Price: فيه تحديث جديد',
			body: `نزلت النسخة ${n.update}. اضغط هنا للتحديث`,
			duration: 15_000,
			playSound: !played,
			onClick: () => client.URL.ExecuteSteamURL('steam://openurl/https://store.steampowered.com/#sar-update'),
		});
		return;
	}
	if (n.wish && n.wish > 1) {
		const more = n.wish - n.names!.length;
		toaster.toast({
			title: `${n.wish} من ألعاب أمنياتك وصلت خصمك 🔔`,
			body: n.names!.join('، ') + (more > 0 ? ` و${more} غيرها` : ''),
			duration: 15_000,
			playSound: !played,
			onClick: () => client.URL.ExecuteSteamURL('steam://openurl/https://store.steampowered.com/#sar-wish'),
		});
		return;
	}
	toaster.toast({
		title: n.test ? 'تجربة التنبيه' : n.wish ? 'لعبة من أمنياتك وصلت خصمك 🔔' : 'وصل العرض اللي تبيه! 🔔',
		body: n.test ? `كذا بيوصلك تنبيه ${n.name}` : describe(n),
		duration: 15_000,
		playSound: !played, // Steam's own sound is the fallback
		onClick: () => client.URL.ExecuteSteamURL(`steam://store/${n.id}`),
	});
}

/** The backend decides when a price check is due; this only asks for news and shows it. */
export function watchAlerts() {
	const tick = async () => {
		try {
			for (const n of reply<Notice[] | ''>(await pollAlerts()) || []) await show(n);
		} catch (e) {
			console.error('[SAR Price] alerts failed', e);
		}
		setTimeout(tick, 5_000);
	};
	setTimeout(tick, 5_000);
}
