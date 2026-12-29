import { callable } from '@steambrew/webkit';
import { reply } from './reply';

const fetchGifts = callable<[{cc:string}],string>('getGiveaways');
type Gift = {id:string; name:string; ends:number};
const storeLink = (id:string) => 'https://store.steampowered.com/app/' + id + '/';

export const GIFT_CSS = `
#gift i:empty,#giftList[hidden]{display:none}
#gift{position:relative;background:#2c3744;color:#b2bfcb;border-color:#ffffff26}
#gift:hover,#gift[aria-expanded=true]{background:#415162;color:#fff}
#gift.available{background:#15664f;border-color:#68e5ac88;color:#c5ffe1}
#gift.available:hover,#gift.available[aria-expanded=true]{background:#218261}
#gift svg{transform:none}
#gift i{position:absolute;top:-5px;right:-5px;min-width:19px;height:19px;padding:0 4px;background:#ffda85;color:#152b34;border-radius:16px;font:700 11px/19px "Segoe UI",Tahoma}
#giftList{padding:14px;width:min(300px,calc(100vw - 36px));background:#152638;border:1px solid #385166;border-radius:10px;box-shadow:0 6px 22px #0009;color:#e5eff7;max-height:60vh;overflow:auto;font-size:14px}
#giftList b{display:block;margin-bottom:10px;color:#92edbe}
#giftList a{display:block;padding:10px 12px;border-radius:6px;background:#213a50;color:#fff;text-decoration:none;overflow-wrap:anywhere}
#giftList a+a{margin-top:7px}
#giftList a:hover,#giftList a:focus-visible{background:#30516d;outline:1px solid #a7f3cd}
#giftList small{display:block;color:#b9d9ec;margin-top:4px}`;

export function startGifts(root:ShadowRoot, cc:()=>string, closePanel:()=>void) {
    const bar = root.querySelector('.bar')!;
    const button = document.createElement('button');
    const list = document.createElement('div');
    list.id = 'giftList';
    list.hidden = true;
    list.setAttribute('aria-live','polite');
    button.setAttribute('aria-controls',list.id);
    button.setAttribute('aria-expanded','false');
    button.type = 'button';
    button.id = 'gift';
    button.innerHTML = `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8C12 2 5 1 5 5c0 2 2 3 7 3Zm0 0c0-6 7-7 7-3 0 2-2 3-7 3Z"/></svg><i></i>`;
    root.querySelector('#b')!.after(button);
    bar.before(list);
    let offers:Gift[]=[];
    let state:'loading'|'ok'|'error'='loading';
    let checked=0;
    let request=0;
    let timer=0;
    function close(){
        list.hidden=true;
        button.setAttribute('aria-expanded','false');
    }
    function draw(){
        clearTimeout(timer);
        const now=Date.now();
        offers=offers.filter(g=>g.ends*1000>now);
        const count=offers.length;
        button.classList.toggle('available',count>0);
        const status=state==='loading'?'جاري التحقق من العروض…':state==='error'
            ?'تعذّر التحقق من العروض. بنحاول مرة ثانية تلقائيًا.'
            :'ما فيه ألعاب مجانية للاحتفاظ حاليًا.';
        const label=count===1 ? 'مجانية للاحتفاظ • '+offers[0].name
            :count ? 'ألعاب مجانية للاحتفاظ ('+count+')' : 'عروض الهدايا • '+status;
        button.title=label;
        button.setAttribute('aria-label',label);
        button.querySelector('i')!.textContent=count?String(count):'';
        list.replaceChildren();
        const heading=document.createElement('b');
        heading.textContent='ألعاب مجانية للاحتفاظ';
        list.append(heading);
        if(!count || state==='error'){
            const info=document.createElement('div');
            info.textContent=status;
            list.append(info);
        }
        if(checked>0){
            const stamp=document.createElement('small');
            stamp.textContent='آخر فحص ناجح • '+new Date(checked*1000).toLocaleString('ar-SA-u-ca-gregory-nu-latn',
                {day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
            stamp.style.marginBottom=count?'10px':'0';
            list.append(stamp);
        }
        if(!count) return;
        for(const g of offers){
            const link=document.createElement('a');
            const name=document.createElement('span');
            const end=document.createElement('small');
            name.dir='auto';
            name.textContent=g.name;
            end.textContent='ينتهي '+new Date(g.ends*1000).toLocaleString('ar-SA-u-ca-gregory-nu-latn',{day:'numeric',month:'long',hour:'numeric',minute:'2-digit'});
            link.append(name,end);
            link.href=storeLink(g.id);
            link.onclick=e=>{if(g.ends*1000<=Date.now()){e.preventDefault();draw();}};
            list.append(link);
        }
        timer=window.setTimeout(draw,Math.min(2147483647,Math.max(1,Math.min(...offers.map(g=>g.ends))*1000-now+50)));
    }
    button.onclick=()=>{
        draw();
        if(offers.length===1){ window.location.assign(storeLink(offers[0].id)); return; }
        closePanel();
        list.hidden=!list.hidden;
        button.setAttribute('aria-expanded',String(!list.hidden));
    };
    document.addEventListener('pointerdown',e=>{
        if(!e.composedPath().includes(button)&&!e.composedPath().includes(list))close();
    },true);
    document.addEventListener('keydown',e=>{
        if(e.key==='Escape'&&!list.hidden){close();button.focus();}
    });
    root.querySelector('#b')!.addEventListener('click',close);
    let country='';
    async function update(){
        const current=cc();
        if(current!==country){country=current;offers=[];state='loading';checked=0;close();draw();}
        const serial=++request;
        const raw=reply<{state:string;checked:number;offers:Gift[]}|null>(await fetchGifts({cc:current}).catch(()=>null));
        if(serial!==request || current!==cc())return;
        state='error';
        if(raw && Array.isArray(raw.offers)){
            if(raw.state==='ok'||raw.state==='loading')state=raw.state;
            if(Number.isSafeInteger(raw.checked)&&raw.checked>0)checked=raw.checked;
            offers=raw.offers.filter(g=>g && typeof g.id==='string' && /^[1-9]\d{0,9}$/.test(g.id)
                && typeof g.name==='string' && Number.isSafeInteger(g.ends));
        }
        draw();
    }
    window.setInterval(()=>{if(!document.hidden) void update();},300000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden) void update();});
    void update();
    return update;
}
