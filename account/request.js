/* Sends one request to the account service. */
(function(){'use strict';
  const url=new URL('api.php',document.currentScript.src).href;
  window.QUESTRequest=async function(action,body){
    const post=()=>fetch(url+'?action='+action,{method:'POST',headers:{'Content-Type':'application/json','X-Quest':'1'},body:JSON.stringify(body||{})});
    let r=await post();
    // Bluehost sometimes answers first with a small page that sets a cookie, to check that the visitor uses a real browser.
    // A form sent in the background never runs that page, so its cookie is set here and the form is sent once more.
    if(r.status===409){
      const check=/document\.cookie\s*=\s*"(humans_\d+=\d+)"/.exec(await r.text());
      if(check){document.cookie=check[1]+'; path=/; secure; samesite=lax';r=await post()}
    }
    return r.json();
  };
})();
