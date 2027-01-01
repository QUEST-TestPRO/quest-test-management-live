/* The register and login forms. */
(function(){'use strict';
  const $=id=>document.getElementById(id),message=$('message'),params=new URLSearchParams(location.search);
  const say=(text,good)=>{message.textContent=text;message.classList.toggle('good',!!good)};
  async function send(action,body,button){
    say('');button.disabled=true;
    try{
      const d=await QUESTRequest(action,body);if(!d.ok)say(d.message);return d.ok;
    }catch(e){say('QUEST could not be reached. Check your connection and try again.');return false}
    finally{button.disabled=false}
  }
  // Only a page of this site can follow the login.
  const next=/^((?:[\w-]+\/)*[\w-]+\.html|account\/admin\.php)$/.test(params.get('next')||'')?params.get('next'):'';
  document.querySelectorAll('[data-keep-next]').forEach(a=>{if(next)a.href+='?next='+encodeURIComponent(next)});
  const register=$('register'),login=$('login');
  if(register)register.onsubmit=async e=>{
    e.preventDefault();const email=$('email').value.trim();
    if(await send('register',{name:$('name').value,email,company:$('company').value,role:$('role').value,privacy:$('privacy').checked},$('submit'))){
      try{sessionStorage.setItem('quest_login_email',email)}catch(x){}
      location.href='login.html?sent=1'+(next?'&next='+encodeURIComponent(next):'');
    }
  };
  if(login){
    try{$('email').value=sessionStorage.getItem('quest_login_email')||''}catch(x){}
    // The link in the code email carries both after the #. They are removed from the address bar at once.
    const sent=new URLSearchParams(location.hash.slice(1));
    if(sent.get('code')){
      $('email').value=sent.get('email')||'';$('code').value=sent.get('code').replace(/^(.{4})(.{4})$/,'$1-$2');
      history.replaceState(null,'',location.pathname+location.search);say('Your email and code are filled in. Press Log in.',true);
    }
    if(params.get('sent'))say('We sent a code to '+($('email').value||'your email')+'. Open the link in that email, or enter the code below. If you do not see the email, look in the spam folder.',true);
    login.onsubmit=async e=>{e.preventDefault();if(await send('login',{email:$('email').value,code:$('code').value,stay:$('stay').checked},$('submit')))location.href='../'+(next||'index.html')};
    $('resend').onclick=async()=>{
      if(!$('email').reportValidity())return;
      if(await send('code',{email:$('email').value},$('resend')))say('If this email is registered, a new code is on its way to it. Nothing after a few minutes? Look in the spam folder, or register with this email.',true);
    };
  }
})();
