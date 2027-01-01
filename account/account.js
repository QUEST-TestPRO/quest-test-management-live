/* On each QUEST page served with a login: shows who is logged in, and makes the logo open the projects page. */
(function(){'use strict';
  const base=new URL('.',document.currentScript.src).href;
  const link=(text,href)=>{const a=document.createElement('a');a.textContent=text;a.href=href;a.style.cssText='color:#ffb783;font-weight:700;white-space:nowrap';return a};
  const projects=new URL('../management-suite.html',base).href;
  function linkLogo(){
    document.querySelectorAll('img[src*="quest-logo"]').forEach(img=>{
      const a=img.closest('a'),e=a||img;
      e.title='My projects';e.setAttribute('aria-label','QUEST, go to my projects');
      if(a){a.href=projects;return}
      // The tool pages style this picture by its place in the header, so it becomes a link without a new element around it.
      img.tabIndex=0;img.setAttribute('role','link');img.style.cursor='pointer';
      img.onclick=()=>{location.href=projects};img.onkeydown=k=>{if(k.key==='Enter')location.href=projects};
    });
  }
  async function show(){
    linkLogo();
    let data;try{data=await(await fetch(base+'api.php?action=me')).json()}catch(e){return}
    if(!data.ok)return;
    const bar=document.createElement('div');bar.id='questAccount';
    bar.style.cssText='background:#0b1728;color:#fff;padding:9px 20px;font:14px/1.5 "Segoe UI",Arial,sans-serif;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px 16px';
    if(data.user){
      bar.append(data.user.name);
      bar.append(link('My projects',projects));
      if(data.user.admin)bar.append(link('Dashboard',base+'admin.php'));
      const out=document.createElement('button');out.type='button';out.textContent='Log out';
      out.style.cssText='width:auto;margin:0;background:none;border:0;padding:0;color:#ffb783;font:inherit;font-weight:700;white-space:nowrap;text-decoration:underline;cursor:pointer';
      out.onclick=async()=>{try{await QUESTRequest('logout')}finally{location.href=base+'login.html'}};
      bar.append(out);
    }else bar.append(link('Log in',base+'login.html'),link('Register',base+'register.html'));
    document.body.prepend(bar);
  }
  document.readyState==='loading'?addEventListener('DOMContentLoaded',show):show();
})();
