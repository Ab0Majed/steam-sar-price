export const dealStyle = `
:host{display:block;margin:0 0 16px;direction:rtl;text-align:right;color:#eaf4ff;font:14px/1.55 "Segoe UI",Tahoma,sans-serif;container-type:inline-size}
*{box-sizing:border-box}
section{background:linear-gradient(115deg,#101d2a,#172f46);border:1px solid #39546b;border-radius:12px;padding:16px 18px;box-shadow:0 5px 16px #06121f33;overflow-wrap:anywhere}
header,h2,strong,footer,footer>button,.values,.meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
header,footer{justify-content:space-between}
h2{margin:0;font-size:18px;gap:10px}
svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.8}
h2 svg{width:32px;height:32px;background:#244863;color:#82d5ff;padding:6px;border-radius:9px}
strong{color:var(--tone);font-size:13px;background:color-mix(in srgb,currentColor 10%,transparent);padding:4px 11px;border-radius:20px}
strong:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));background:#08162570;border-radius:9px;margin:14px 0 10px;padding:13px 0}
article{padding:0 16px;display:grid;align-content:start;gap:4px}
article+article{border-inline-start:1px solid #ffffff20}
article:only-child{grid-column:1/-1}
.meta{color:#bfd3e5;font-size:13px;min-height:23px}
em{font:700 12px/20px "Segoe UI",sans-serif;direction:ltr;color:#b8ec75;background:#344d2b;border-radius:4px;padding:0 6px}
.values{gap:10px;font-variant-numeric:tabular-nums;line-height:1.25}
b{font-size:24px;color:#fff}
article+article b{color:#b6dfff}
del{color:#9bb1c4;font-size:14px}
small{display:block;color:#adc3d6;font-size:13px;line-height:1.65;margin-top:4px}
small.delta{color:var(--tone);font-weight:600}
small.family{color:#c5baff}
small.time{color:#ffda9f}
footer{margin-top:13px;padding-top:12px;border-top:1px solid #ffffff1a}
button,input{font:600 14px "Segoe UI",sans-serif;border-radius:6px;padding:8px 13px;border:0}
button{background:#294965;color:#d5efff;cursor:pointer}
footer>button{color:#082336;background:linear-gradient(105deg,#65b9ed,#95ddff);justify-content:center}
button:hover{filter:brightness(1.13)}
summary{cursor:pointer;color:#9bd8fc;font-size:13px;padding:4px 0}
summary:hover{color:white}
details[open]{flex-basis:100%}
input{background:#091929;color:white;border:1px solid #527695;width:94px;margin:5px}
:focus-visible{outline:2px solid #a8e0ff;outline-offset:3px}
@container (max-width:460px){section{padding:12px}article{padding:0 10px}b{font-size:20px}.values{gap:3px 8px}footer>button{width:100%}}
@container (max-width:330px){main{grid-template-columns:1fr;gap:10px}article+article{border:0;border-top:1px solid #ffffff20;padding-top:9px}}
`;
