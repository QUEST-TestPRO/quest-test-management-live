/* Shows who is logged in, at the top of each QUEST page served with a login. */
(function(){'use strict';
  const base=new URL('.',document.currentScript.src).href;
  const link=(text,href)=>{const a=document.createElement('a');a.textContent=text;a.href=href;a.style.cssText='color:#ffb783;font-weight:700;margin-left:16px';return a};
  async function show(){
    let data;try{data=await(await fetch(base+'api.php?action=me')).json()}catch(e){return}
    if(!data.ok)return;
    const bar=document.createElement('div');bar.id='questAccount';
    bar.style.cssText='background:#0b1728;color:#fff;padding:9px 20px;font:14px/1.5 "Segoe UI",Arial,sans-serif;text-align:right';
    if(data.user){
      bar.append(data.user.name);
      if(data.user.admin)bar.append(link('Dashboard',base+'admin.php'));
      const out=document.createElement('button');out.type='button';out.textContent='Log out';
      out.style.cssText='width:auto;margin:0;background:none;border:0;padding:0;color:#ffb783;font:inherit;font-weight:700;margin-left:16px;text-decoration:underline;cursor:pointer';
      out.onclick=async()=>{try{await QUESTRequest('logout')}finally{location.href=base+'login.html'}};
      bar.append(out);
    }else bar.append(link('Log in',base+'login.html'),link('Register',base+'register.html'));
    document.body.prepend(bar);
  }
  document.readyState==='loading'?addEventListener('DOMContentLoaded',show):show();
})();
