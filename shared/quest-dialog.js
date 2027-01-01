/** QUEST's own messages, used in place of the browser's alert, confirm and "fill in this field" boxes.
    ask(text) gives true or false. tell(text) ends when the message is closed. A text that starts with a question shows it as the title. */
(function(root){
  'use strict';
  const css=document.createElement('style');
  css.textContent=`dialog.qd{border:0;border-radius:16px;padding:22px 24px;margin:auto;width:min(460px,calc(100vw - 28px));background:#fff;color:#1e293b;font:15px/1.5 'Segoe UI',system-ui,Arial,sans-serif;text-align:left;box-shadow:0 24px 70px rgba(7,17,31,.35)}
dialog.qd::backdrop{background:rgba(7,17,31,.6)}
dialog.qd h2{margin:0 0 6px;font:700 19px/1.35 'Segoe UI',system-ui,Arial,sans-serif;letter-spacing:normal;color:#0b1728;overflow-wrap:anywhere}
dialog.qd p{margin:0;color:#475569;font-size:15px;white-space:pre-line;overflow-wrap:anywhere}
dialog.qd .qd-foot{display:flex;justify-content:flex-end;gap:10px;margin-top:20px}
dialog.qd button{width:auto;margin:0;border:1px solid #cbd5e1;border-radius:9px;padding:9px 18px;background:#fff;color:#334155;font:700 14px/1.4 'Segoe UI',system-ui,Arial,sans-serif;cursor:pointer}
dialog.qd button:hover{background:#f1f5f9}dialog.qd button:focus-visible{outline:3px solid #f9731688;outline-offset:2px}
dialog.qd button.qd-yes{background:#c2410c;border-color:#c2410c;color:#fff}dialog.qd button.qd-yes:hover{background:#9a3412}
.qd-field{margin:5px 0 0;color:#b91c1c;font:700 13px/1.4 'Segoe UI',system-ui,Arial,sans-serif}`;
  document.head.appendChild(css);

  let last=Promise.resolve(),count=0;
  function open(text,asking){
    return new Promise(done=>{
      text=String(text);
      // A name in quotes can hold a question mark of its own, so the title runs to the one after the quotes.
      const parts=asking&&/^([^"“?]*(?:["“][^]*["”][^"”?]*)?\?)(?:\s+([^]*))?$/.exec(text);
      const d=document.createElement('dialog'),id='qd'+(++count),title=parts?parts[1]:'',body=parts?parts[2]||'':text;
      d.className='qd';d.setAttribute('role','alertdialog');d.setAttribute('aria-labelledby',id+(title?'t':'b'));
      if(title){const h=document.createElement('h2');h.id=id+'t';h.dir='auto';h.textContent=title;d.append(h);if(body)d.setAttribute('aria-describedby',id+'b')}
      if(body){const p=document.createElement('p');p.id=id+'b';p.dir='auto';p.textContent=body;d.append(p)}
      const foot=document.createElement('div'),button=(label,value)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>d.close(value);foot.append(b);return b};
      foot.className='qd-foot';if(asking)button('Cancel','');
      const yes=button(asking?title.split(' ')[0]||'Continue':'OK','yes');yes.className='qd-yes';yes.autofocus=true;
      d.append(foot);d.addEventListener('close',()=>{d.remove();done(d.returnValue==='yes')});
      document.body.append(d);d.showModal();
    });
  }
  // One message at a time, in the order they were asked for.
  const queue=(text,asking)=>last=last.catch(()=>{}).then(()=>open(text,asking));
  root.QUESTDialog=Object.freeze({ask:text=>queue(text,true),tell:text=>queue(text,false).then(()=>{})});

  /* The form check: one message under the first field that needs attention. */
  const clear=()=>document.querySelectorAll('.qd-field').forEach(p=>{const f=document.getElementById(p.dataset.for);f?.removeAttribute('aria-invalid');f?.removeAttribute('aria-describedby');p.remove()});
  function reason(f){const v=f.validity;
    if(v.valueMissing)return f.type==='checkbox'?'Tick this box to continue.':f.tagName==='SELECT'?'Choose an option.':f.type==='date'?'Choose a date.':'Fill in this field.';
    if(v.badInput)return f.type==='date'?'Enter a full date.':'Enter a number.';
    if(v.typeMismatch)return f.type==='email'?'Enter a full email address, like name@company.com.':'Check this value.';
    if(v.tooShort)return 'Enter at least '+f.minLength+' characters.';
    if(v.rangeUnderflow)return 'Enter '+f.min+' or more.';
    if(v.rangeOverflow)return 'Enter '+f.max+' or less.';
    if(v.stepMismatch)return f.step&&Number(f.step)!==1?'Enter a value in steps of '+f.step+'.':'Enter a whole number.';
    return 'Check this value.'}
  let handled=false;
  document.addEventListener('invalid',e=>{
    e.preventDefault();if(handled)return;
    handled=true;setTimeout(()=>{handled=false});clear();
    const f=e.target,p=document.createElement('p');if(!f.id)f.id='qdf'+(++count);
    p.className='qd-field';p.id=f.id+'-check';p.dataset.for=f.id;p.setAttribute('role','alert');p.textContent=reason(f);
    (f.closest('label')||f).after(p);f.setAttribute('aria-invalid','true');f.setAttribute('aria-describedby',p.id);f.focus();
  },true);
  ['input','change','reset'].forEach(t=>document.addEventListener(t,clear,true));
})(window);
