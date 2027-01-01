/** Project Mode / Training Mode. Training Mode offers the built-in examples; Project Mode hides them. It never changes saved project data. */
(function(root){
  'use strict';
  const KEY='quest_test_management_mode',html=document.documentElement,NAMES={project:'Project Mode',training:'Training Mode'};
  let mode=null;
  try{mode=localStorage.getItem(KEY)}catch(e){console.warn('The mode cannot be remembered in this browser.',e)}
  // A mode carried in the address still works where browser storage is blocked.
  const asked=new URLSearchParams(location.search).get('mode');
  if(!NAMES[mode])mode=NAMES[asked]?asked:null;
  html.dataset.questMode=mode||'project';
  const css=document.createElement('style');
  css.textContent=`html[data-quest-mode=project] [data-training-only],html[data-quest-mode=project] .tp-preset-dropdown{display:none!important}
.qm-badge{border:1px solid #f3c99e;border-radius:99px;padding:8px 13px;background:#fff8ef;color:#9a4b0b;font:800 12px 'Segoe UI',system-ui,Arial,sans-serif;cursor:pointer;white-space:nowrap}
.qm-dialog{border:0;border-radius:16px;padding:24px;width:min(640px,calc(100vw - 28px));color:#1e293b;font:15px/1.5 'Segoe UI',system-ui,Arial,sans-serif;box-shadow:0 24px 70px rgba(7,17,31,.35)}
.qm-dialog::backdrop{background:rgba(7,17,31,.6)}
.qm-head{display:flex;justify-content:space-between;align-items:center;gap:12px}.qm-head h2{margin:0;font-size:21px;letter-spacing:normal;color:#0b1728}
.qm-close{border:0;background:none;color:#475569;font-size:24px;line-height:1;padding:6px 10px;cursor:pointer}
.qm-choices{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:16px 0 14px}
.qm-choice{display:block;text-align:left;border:2px solid #cbd5e1;border-radius:12px;background:#fff;color:inherit;padding:16px;font:inherit;cursor:pointer}
.qm-choice:hover,.qm-choice:focus-visible{border-color:#c2410c;background:#fff8ef;outline:0}.qm-choice[aria-current=true]{border-color:#c2410c}
.qm-choice b{display:block;font-size:17px;color:#0b1728;margin-bottom:4px}.qm-choice span{color:#475569;font-size:14px}
.qm-note{margin:0;color:#475569;font-size:13px}@media(max-width:560px){.qm-choices{grid-template-columns:1fr}}`;
  document.head.appendChild(css);
  function set(next){mode=next;html.dataset.questMode=next;try{localStorage.setItem(KEY,next)}catch(e){console.warn('The mode cannot be remembered in this browser.',e)}document.querySelectorAll('.qm-badge').forEach(label)}
  function label(b){b.textContent=(NAMES[mode]||'Choose Mode')+' ▾'}
  function choose(done){
    const d=document.createElement('dialog');d.className='qm-dialog';d.setAttribute('aria-labelledby','qmTitle');
    d.innerHTML='<div class="qm-head"><h2 id="qmTitle">How do you want to work?</h2><button class="qm-close" type="button" aria-label="Close">×</button></div><div class="qm-choices"><button class="qm-choice" type="button" data-mode="project"><b>Project Mode</b><span>Start with empty screens and enter your own project data.</span></button><button class="qm-choice" type="button" data-mode="training"><b>Training Mode</b><span>Learn the tools with ready-made examples you can load.</span></button></div><p class="qm-note">You can switch at any time. Your saved projects stay as they are.</p>';
    d.querySelectorAll('.qm-choice').forEach(b=>{if(b.dataset.mode===mode)b.setAttribute('aria-current','true');b.onclick=()=>{set(b.dataset.mode);d.close();if(done)done(b.dataset.mode)}});
    d.querySelector('.qm-close').onclick=()=>d.close();d.addEventListener('close',()=>d.remove());
    document.body.appendChild(d);d.showModal();
  }
  root.QUESTMode=Object.freeze({choose,isTraining:()=>mode==='training'});
  function ready(){
    const card=document.querySelector('[data-choose-mode]');
    if(card){card.addEventListener('click',e=>{if(e.ctrlKey||e.metaKey||e.shiftKey)return;e.preventDefault();choose(m=>{location.href=card.getAttribute('href')+'?mode='+m})});return}
    const host=document.querySelector('.quest-master-actions')||document.querySelector('header .head > div:last-child')||document.querySelector('header .head');
    if(host){const b=document.createElement('button');b.type='button';b.className='qm-badge';b.title='Switch between Project Mode and Training Mode';label(b);b.onclick=()=>choose();host===document.querySelector('header .head')?host.insertBefore(b,host.lastElementChild):host.prepend(b)}
    if(!mode)choose(()=>location.reload());
  }
  document.readyState==='loading'?document.addEventListener('DOMContentLoaded',ready):ready();
})(window);
