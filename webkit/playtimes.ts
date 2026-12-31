import { callable } from '@steambrew/webkit';
import { appIdOf } from './family';
import { reply } from './reply';

const lookup = callable<[{title:string}], string>('getPlaytimes');
type Row = [number, number|null, ...(number|null)[]];
const keyOf = (s:string) => s.replace(/[™®]/g,'').normalize('NFKC').toLowerCase()
    .replace(/[‘’]/g,"'").replace(/\s+/g,' ').trim();

function duration(h:number) {
    if (h < 1) return Math.max(1, Math.round(h * 60)) + ' min';
    const hours = Math.round(h * 2) / 2;
    return String(hours).replace('.5','½') + (hours === 1 ? ' Hour' : ' Hours');
}

export function startPlaytimes(request = lookup) {
    let last = '', host:HTMLElement|undefined, sequence = 0;
    let lastTarget:Element|null = null;
    return function mount() {
        const id = appIdOf(location.href);
        const target = document.querySelector('#game_area_purchase');
        const title = keyOf(document.querySelector('#appHubAppName')?.textContent || '');
        const year = document.querySelector('.release_date .date')?.textContent?.match(/\b(?:19|20)\d{2}\b/)?.[0];
        const key = id && target ? JSON.stringify([id,title,year]) : '';
        if (last === key && lastTarget === target && (!host || host.isConnected)) return;
        lastTarget = target;
        last = key;
        const token = ++sequence;
        host?.remove();
        host = undefined;
        if (!key || !target) return;
        request({title: id + "\t" + title}).then(raw => {
            if (token !== sequence || !target.isConnected || appIdOf(location.href) !== id) return;
            const response = reply<Row[] | {retry?:boolean; base?:boolean; rows?:Row[]}>(raw);
            const base = !Array.isArray(response) && response?.base;
            const entries = Array.isArray(response) ? response : response?.rows;
            if (response && !Array.isArray(response) && response.retry) {
                window.setTimeout(() => {
                    if (token === sequence) { last = ''; mount(); }
                }, 30000);
                return;
            }
            if (!Array.isArray(entries)) return;
            const matches = entries.length === 1 ? entries : entries.filter(r => r[1] === Number(year));
            if (matches.length !== 1) return;
            const [gid, , ...times] = matches[0];
            if (!Number.isSafeInteger(gid) || gid <= 0) return;
            const labels = ['Main Story','Main + Sides','Completionist','All Styles','Single-Player','Co-op','Versus'];
            const card = document.createElement('div');
            card.id = 'sar-playtimes';
            card.lang = 'en';
            card.dir = 'ltr';
            const root = card.attachShadow({mode:'open'});
            root.innerHTML = `<style>
              :host{display:block;margin:0 0 14px;direction:ltr;text-align:left;color:#e6f2fa;font:14px/1.5 "Segoe UI",Tahoma,sans-serif}
              section{background:linear-gradient(115deg,#101d2a,#172f46);border:1px solid #39546b;border-radius:12px;padding:14px 16px}
              header{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-weight:700;font-size:17px}
              article{margin-top:12px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(114px,100%),1fr));gap:6px}
              div{background:#091a2980;padding:9px 4px;border-radius:7px;text-align:center;font-size:12px;color:#bdcfdd}
              b{display:block;font-size:17px;color:#8fdfc1;margin-top:3px}
            </style><section><header>Estimated Completion Time</header><article></article></section>`;
            if (base) root.querySelector('header')!.textContent = 'Estimated Completion Time (Base Game)';
            const grid = root.querySelector('article')!;
            times.forEach((h,i) => {
                if (!h || h <= 0 || !labels[i] || (i >= 4 && times.slice(0,3).some(Boolean))) return;
                const tile = document.createElement('div');
                tile.textContent = labels[i];
                const value = document.createElement('b');
                value.textContent = duration(h);
                tile.append(value);
                grid.append(tile);
            });
            if (grid.childElementCount) { host = card; target.before(card); }
        }).catch(() => { if (token === sequence) window.setTimeout(() => {
            if (token === sequence) { last = ''; mount(); }
        }, 30000); });
    };
}
