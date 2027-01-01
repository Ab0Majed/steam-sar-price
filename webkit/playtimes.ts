import { callable } from '@steambrew/webkit';
import { appIdOf } from './family';
import { reply } from './reply';

const lookup = callable<[{title:string}], string>('getPlaytimes');
type Row = [number, number|null, ...(number|null)[]];
const keyOf = (s:string) => s.replace(/[™®]/g,'').normalize('NFKC').toLowerCase()
    .replace(/[‘’]/g,"'").replace(/\s+/g,' ').trim();

function duration(h:number) {
    const minutes = Math.max(1, Math.round(h * 60));
    if (minutes < 60) return minutes + (minutes === 1 ? ' Minute' : ' Minutes');
    // Same steps as the source site: a half from 16 to 44 minutes, and whole hours only from 100 hours up.
    const total = Math.floor(h * 60 + 1e-6);
    const rest = total % 60;
    const hours = Math.floor(total / 60) + (rest >= 45 ? 1 : 0);
    const half = rest > 15 && rest < 45 && hours < 100;
    return Math.max(1, hours) + (half ? '½' : '') + (hours <= 1 && !half ? ' Hour' : ' Hours');
}

// Pages without a purchase box (unreleased, delisted, region locked) still have the description column.
function findTarget() {
    const purchase = document.querySelector('#game_area_purchase');
    if (purchase) return purchase;
    return document.querySelector('.leftcol.game_description_column')?.firstElementChild
        ?? document.querySelector('#game_area_description');
}

export function startPlaytimes(request = lookup) {
    let last = '', host:HTMLElement|undefined, sequence = 0;
    let lastTarget:Element|null = null;
    let lastResult = '', timer = 0;
    // Only re-read the local index. The Lua worker owns network checks.
    function refresh() {
        if (!document.hidden && appIdOf(location.href)) mount(true);
    }
    document.addEventListener('visibilitychange', refresh);
    function mount(force = false) {
        const id = appIdOf(location.href);
        const target = host?.isConnected && lastTarget?.isConnected && !document.querySelector('#game_area_purchase')
            ? lastTarget : findTarget();
        const title = keyOf(document.querySelector('#appHubAppName')?.textContent || '');
        const year = document.querySelector('.release_date .date')?.textContent?.match(/\b(?:19|20)\d{2}\b/)?.[0];
        const key = id && target ? JSON.stringify([id,title,year]) : '';
        const same = last === key && lastTarget === target && (!host || host.isConnected);
        if (same && !force) return;
        window.clearTimeout(timer);
        if (!same) {
            host?.remove();
            host = undefined;
            lastResult = '';
        }
        lastTarget = target;
        last = key;
        const token = ++sequence;
        if (!key || !target) return;
        request({title: id + "\t" + title}).then(raw => {
            if (token !== sequence || !target.isConnected || appIdOf(location.href) !== id) return;
            const response = reply<Row[] | {retry?:boolean; base?:boolean; title?:boolean; rows?:Row[]}>(raw);
            const base = !Array.isArray(response) && response?.base;
            const entries = Array.isArray(response) ? response : response?.rows;
            if (!Array.isArray(entries)) return;
            const result = JSON.stringify(response);
            if (result === lastResult) return;
            lastResult = result;
            host?.remove();
            host = undefined;
            // A row found by title alone may be another game with the same name, so the year must agree.
            const byTitle = !Array.isArray(response) && response?.title;
            if (byTitle && document.querySelector('.game_area_dlc_bubble')) return;
            const matches = entries.length === 1 && !byTitle ? entries : entries.filter(r => r[1] === Number(year));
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
              :host{display:block;margin:0 0 7px;direction:ltr;text-align:left;color:#e6f2fa;font:14px/1.5 "Segoe UI",Tahoma,sans-serif}
              section{background:var(--sar-surface,linear-gradient(115deg,#101d2a,#172f46));border:1px solid var(--sar-accent,#39546b);border-radius:var(--sar-round,12px);padding:8px 12px}
              header{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-weight:700;font-size:14px}
              article{margin-top:5px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(114px,100%),1fr));gap:6px}
              div{background:#091a2980;padding:5px 3px;border-radius:7px;text-align:center;font-size:12px;color:#bdcfdd}
              b{display:block;font-size:14px;color:#8fdfc1;margin-top:1px}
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
        }).catch(() => { /* Keep existing hours during a transient RPC failure. */ })
          .finally(() => {
              if (token === sequence) timer = window.setTimeout(refresh, 30000);
          });
    }
    return () => mount();
}
