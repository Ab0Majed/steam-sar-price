import { callable } from '@steambrew/webkit';
import { reply } from './reply';

const getSales = callable<[],string>('getSeasonalSales');
const names:Record<string,string> = {Winter:'الشتاء',Spring:'الربيع',Summer:'الصيف',Autumn:'الخريف'};
const offline = `Winter 2026 17 December, 2026 - 4 January, 2027
Spring 2027 18 March, 2027 - 25 March, 2027
Summer 2027 24 June, 2027 - 8 July, 2027
Autumn 2027 TBD`;
const months = 'January February March April May June July August September October November December'.split(' ');
const day = 86400000;
const pacific = new Intl.DateTimeFormat('en-GB',{timeZone:'America/Los_Angeles',hour:'2-digit',hourCycle:'h23'});
const local = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn',{day:'numeric',month:'short',year:'numeric'});

// Valve lists dates. Estimate the standard 10 a.m. Pacific changeover, including DST.
function parseDate(raw:string) {
    const parts = raw.replace(/,/g,'').trim().split(/\s+/);
    const month = months.indexOf(parts[0]) >= 0 ? months.indexOf(parts[0]) : months.indexOf(parts[1]);
    const d = Number(parts[month >= 0 && parts[0] === months[month] ? 1 : 0]);
    const y = Number(parts[2]);
    if (month < 0 || !(d >= 1 && d <= 31 && y >= 2020 && y <= 2100)) return NaN;
    const at = Date.UTC(y,month,d,18);
    if (new Date(at).getUTCMonth() !== month) return NaN;
    return at + (10 - Number(pacific.format(at))) * 3600000;
}

export function events(raw:string, now:number) {
    const map = new Map<string,{label:string,start:number,end:number}>();
    for (const line of (offline+'\n'+raw).split('\n')) {
        const match = /^(Winter|Spring|Summer|Autumn) (\d{4}) (.+)$/.exec(line.trim());
        if (!match) continue;
        const [,season,year,dates] = match;
        const label = 'تخفيضات '+names[season]+' '+year;
        if (dates === 'TBD') {
            if (+year >= new Date(now).getFullYear() && !map.has(label))
                map.set(label,{label,start:Infinity,end:Infinity});
            continue;
        }
        const [start,end] = dates.split(/\s+[-–]\s+/).map(parseDate);
        if (end > start && end-start < 35*day && new Date(start).getUTCFullYear() === +year)
            map.set(label,{label,start,end});
    }
    return [...map.values()].filter(e=>e.end>now).sort((a,b)=>a.start-b.start);
}

function remaining(ms:number) {
    const days = Math.ceil(ms/day);
    if (ms < day) return 'أقل من يوم';
    if (days === 1) return 'يوم واحد';
    if (days === 2) return 'يومان';
    return days + (days <= 10 ? ' أيام' : ' يومًا');
}

export function salesPanel(box:HTMLElement, fetchSales = getSales) {
    let raw = '', last = -Infinity, timer = 0;
    box.style.cssText='margin:5px 0 0;padding:7px 9px;border-radius:8px;background:#08172799;border:1px solid var(--rim,#39546b);color:#edf5fc;text-align:right;font-size:12px;line-height:1.4';
    const draw = () => {
        const now = Date.now();
        const rows = events(raw,now);
        box.innerHTML = '<strong style="color:#82d5ff">تخفيضات Steam الموسمية</strong>';
        if (!rows.length) box.append(document.createTextNode(' · بانتظار إعلان المواعيد'));
        for (const sale of rows) {
            const active = sale.start <= now;
            const item = document.createElement('div');
            item.style.cssText='margin-top:4px;padding-top:4px;border-top:1px solid #ffffff1c';
            const title = document.createElement('b');
            title.textContent = sale.label;
            const note = document.createElement('div');
            note.style.color = active ? '#8ff0c6' : '#aedcff';
            item.append(title,note);
            if (Number.isFinite(sale.start)) {
                note.textContent = (active ? 'جارية · تنتهي بعد ' : 'تبدأ بعد ') + remaining((active?sale.end:sale.start)-now);
                const dates = document.createElement('small');
                dates.style.color='#bccdda';
                dates.textContent = local.format(sale.start)+' – '+local.format(sale.end);
                item.append(dates);
            } else note.textContent='لم يُعلن الموعد بعد';
            box.append(item);
        }
        const link = document.createElement('a');
        link.href='https://partner.steamgames.com/doc/marketing/discounts/seasonalsales';
        link.target='_blank'; link.rel='noopener noreferrer';
        link.style.cssText='display:block;margin-top:8px;color:#8eb5cf;font-size:11px';
        link.textContent=(raw ? 'تقويم Steam الرسمي' : 'المواعيد المحفوظة')+' · العدّ تقريبي ↗';
        box.append(link);
    };
    function refresh() {
        draw();
        if (Date.now()-last >= 3600000) {
            last = Date.now();
            fetchSales().then(value=>{
                const result = reply(value);
                if (typeof result === 'string' && result) raw=result;
                draw();
            }).catch(()=>{});
        }
        window.clearTimeout(timer);
        timer = window.setTimeout(()=>{ if (box.isConnected && box.getClientRects().length) refresh(); },60000);
    }
    return refresh;
}
