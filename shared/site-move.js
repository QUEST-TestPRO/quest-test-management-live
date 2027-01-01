/* QUEST Test Management: the move from GitHub Pages to TestPRO's own hosting.
   Work is saved per web address, so visitors to the old address are offered a copy to the new one. */
(function(){'use strict';
  const config=Object.freeze({
    oldOrigin:'https://quest-testpro.github.io',
    newUrl:'https://quest.testproeg.com/',   // the only place the new address is written
    announce:false                           // set to true once the new address is live and checked
  });
  window.QUESTSiteMove=config;
  if(!config.announce||location.origin!==config.oldOrigin||/move-work\.html$/.test(location.pathname))return;
  const page=new URL('../move-work.html',document.currentScript.src).href;
  const show=()=>{
    const bar=document.createElement('div');bar.setAttribute('role','status');
    bar.style.cssText='background:#0b1728;color:#fff;padding:12px 20px;font:600 15px/1.5 "Segoe UI",Arial,sans-serif;text-align:center';
    bar.append('QUEST Test Management has moved to '+new URL(config.newUrl).host+'. ');
    const a=document.createElement('a');a.href=page;a.textContent='Move my work';a.style.cssText='color:#ffb783;text-decoration:underline';
    bar.append(a);document.body.prepend(bar);
  };
  document.body?show():addEventListener('DOMContentLoaded',show);
})();
