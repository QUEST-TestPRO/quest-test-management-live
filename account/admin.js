/* Draws the admin dashboard from the numbers that api.php returns. */
(function(){'use strict';
  const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
  const NAMES={'index.html':'Home','management-suite.html':'Test Management Suite','management-dashboard.html':'Project dashboard','risk-toolkit.html':'Risk-Based Testing Toolkit','estimation-toolkit.html':'Estimation Toolkit','move-work.html':'Move my work','tools/fmea.html':'FMEA','tools/prisma-matrix.html':'PRISMA Matrix','tools/risk-based-testing.html':'Risk-Based Testing'};
  const pageName=p=>NAMES[p]||p.replace(/^.*\/|\.html$/g,'').replace(/-/g,' ').replace(/^./,c=>c.toUpperCase());
  const date=(d,o)=>new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',...o}),short={day:'numeric',month:'short'},long={day:'numeric',month:'short',year:'numeric'};
  const num=n=>Number(n).toLocaleString('en-US');

  function tiles(box,list){box.replaceChildren(...list.map(([label,value,note])=>{const t=el('div',null,'tile');t.append(el('span',label),el('b',num(value)),el('em',note||''));return t}))}
  function change(now,before){if(before==null)return'';const d=now-before;return d===0?'Same as the period before':(d>0?'▲ ':'▼ ')+num(Math.abs(d))+(d>0?' more':' fewer')+' than the period before'}
  function rows(box,list,name){
    const max=Math.max(...list.map(r=>+r.count));
    box.replaceChildren(...(list.length?list.map(r=>{const e=el('div',null,'row'),t=el('div'),bar=el('i');t.append(el('span',name(r.name)),el('b',num(r.count)));bar.style.width=r.count/max*100+'%';e.append(t,bar);return e}):[el('p','Nothing yet','empty')]));
  }
  // Days up to a month, then weeks, then months, so the bars stay readable.
  function group(series,days){
    if(days<=30)return series.map(s=>({...s,label:date(s.day,short),full:date(s.day,{weekday:'short',...long})}));
    const out=[];
    series.forEach((s,i)=>{
      const key=days===365?s.day.slice(0,7):Math.floor((i+(7-series.length%7)%7)/7);let g=out[out.length-1];
      if(!g||g.key!==key)out.push(g={key,day:s.day,visits:0,guestVisits:0,registrations:0});
      g.visits+=s.visits;g.guestVisits+=s.guestVisits;g.registrations+=s.registrations;g.end=s.day;
    });
    return out.map(g=>({...g,label:date(g.day,days===365?{month:'short'}:short),full:date(g.day,short)+' to '+date(g.end,long)}));
  }
  function chart(box,data,key,one,many){
    const W=Math.max(300,box.clientWidth),H=220,left=38,bottom=26,topY=14,plot=H-bottom-topY,max=Math.max(...data.map(d=>d[key]));
    const raw=Math.max(max,4)/4,p=10**Math.floor(Math.log10(raw)),step=Math.max(1,[1,2,5,10].find(m=>m*p>=raw)*p),ceil=step*Math.ceil(Math.max(max,1)/step);
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.setAttribute('role','group');svg.setAttribute('aria-label',many+' over time');
    const add=(tag,a,text)=>{const e=document.createElementNS(ns,tag);for(const k in a)e.setAttribute(k,a[k]);if(text!=null)e.textContent=text;svg.append(e);return e};
    const y=v=>topY+plot-v/ceil*plot;
    for(let v=0;v<=ceil;v+=step){add('line',{x1:left,x2:W,y1:y(v),y2:y(v),stroke:v?'#e6ebf1':'#b6c2d0'});add('text',{x:left-8,y:y(v)+4,'text-anchor':'end'},num(v))}
    const band=(W-left)/data.length,w=Math.max(2,Math.min(24,band-4)),every=Math.ceil(data.length/Math.max(2,Math.floor((W-left)/64))),tip=el('div',null,'tip');tip.hidden=true;
    data.forEach((d,i)=>{
      const x=left+band*i,cx=x+band/2,v=d[key],top=y(v),r=Math.min(4,w/2,y(0)-top),words=num(v)+' '+(v===1?one:many);
      const hit=add('rect',{class:'hit',x,y:topY,width:band,height:plot,tabindex:0,role:'img','aria-label':d.full+': '+words});
      if(v)add('path',{class:'bar',fill:'#2370cd','pointer-events':'none',d:`M${cx-w/2} ${y(0)}V${top+r}q0-${r} ${r}-${r}H${cx+w/2-r}q${r} 0 ${r} ${r}V${y(0)}z`});
      if((data.length-1-i)%every===0)add('text',{x:cx,y:H-6,'text-anchor':i===data.length-1&&band<40?'end':'middle'},d.label);
      const show=()=>{tip.replaceChildren(el('b',words),d.full);tip.hidden=false;const scale=box.clientWidth/W,half=tip.offsetWidth/2;tip.style.left=Math.min(Math.max(cx*scale,half),box.clientWidth-half)+'px';tip.style.top=Math.max(top-8,40)+'px'},hide=()=>{tip.hidden=true};
      hit.onmouseenter=hit.onfocus=show;hit.onmouseleave=hit.onblur=hide;
    });
    box.replaceChildren(svg,tip);
  }
  function table(box,head,lines,numeric){
    const tr=(cells,tag)=>{const r=el('tr');cells.forEach((c,i)=>r.append(el(tag,c,numeric.includes(i)?'n':'')));return r},h=el('thead'),b=el('tbody');
    h.append(tr(head,'th'));b.append(...lines.map(l=>tr(l,'td')));box.replaceChildren(h,b);
  }
  let last=null,turn=0;
  function draw(d){
    const m=d.members,mb=d.membersBefore||{},g=d.guests,gb=d.guestsBefore||{},u=d.users,data=group(d.series,d.days);
    $('since').textContent=d.since?'Visits counted since '+date(d.since,long)+'. Dates are in Cairo time.':'No visits counted yet.';
    tiles($('memberTiles'),[['People',m.people,change(m.people,mb.people)],['Visits',m.visits,change(m.visits,mb.visits)],['Pages opened',m.pages,change(m.pages,mb.pages)],['Pages in each visit',m.visits?Math.round(m.pages/m.visits*10)/10:0,'On average']]);
    tiles($('guestTiles'),[['Visitors',g.visitors,change(g.visitors,gb.visitors)],['Visits',g.visits,change(g.visits,gb.visits)],['Pages opened',g.pages,change(g.pages,gb.pages)]]);
    tiles($('userTiles'),[['New registrations',u.new,change(u.new,u.newBefore)],['All users',u.total,u.paused?num(u.paused)+' paused':''],['Confirmed',u.confirmed,'Logged in at least once'],['Waiting',u.waiting,'Code sent, not used yet']]);
    tiles($('activityTiles'),[['Active today',u.today,''],['Active in 7 days',u.week,''],['Active in 30 days',u.month,''],['Stopped coming',u.quiet,'No visit for more than 30 days']]);
    chart($('visitsChart'),data,'visits','visit','visits');chart($('joinChart'),data,'registrations','registration','registrations');
    rows($('pages'),d.pages,pageName);rows($('sources'),d.sources,s=>s||'Direct, or not known');rows($('devices'),d.devices,s=>s.replace(/^./,c=>c.toUpperCase()));
    const status={active:'Confirmed',pending:'Waiting',blocked:'Paused'};
    table($('recent'),['Date','Name','Email','Company','Job role','Status'],d.recent.map(r=>[date(r.day,long),r.name,r.email,r.company,r.job_role,status[r.status]]),[]);
    table($('table'),['Date','Visits by registered users','Visits without login','New registrations'],data.slice().reverse().map(x=>[x.full,num(x.visits),num(x.guestVisits),num(x.registrations)]),[1,2,3]);
  }
  function drawSwitch(on){
    $('loginState').textContent=on?'Login is on. Only registered users can open the tools.':'Login is off. Anyone can open the tools without an account.';
    $('loginSwitch').textContent=on?'Turn login off':'Turn login on';$('loginSwitch').dataset.on=on?'':'1';
  }
  $('loginSwitch').onclick=async e=>{
    const b=e.currentTarget;b.disabled=true;$('message').textContent='';
    try{const d=await QUESTRequest('switch',{on:!!b.dataset.on});if(!d.ok)throw new Error(d.message);drawSwitch(d.loginOn)}
    catch(x){$('message').textContent=x instanceof SyntaxError||x instanceof TypeError?'The change could not be saved. Try again.':x.message}
    finally{b.disabled=false}
  };
  async function load(days){
    const mine=++turn;$('message').textContent='';
    document.querySelectorAll('[data-days]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.days===days)));
    try{const d=await(await fetch('api.php?action=stats&days='+days)).json();if(mine!==turn)return;if(!d.ok)throw new Error(d.message);$('content').hidden=false;last=d;draw(d);drawSwitch(d.loginOn)}
    catch(e){if(mine===turn)$('message').textContent=e instanceof SyntaxError||e instanceof TypeError?'The numbers could not be loaded. Refresh the page to try again.':e.message}
  }
  document.querySelectorAll('[data-days]').forEach(b=>b.onclick=()=>load(+b.dataset.days));
  let wait;addEventListener('resize',()=>{clearTimeout(wait);wait=setTimeout(()=>{if(last)draw(last)},150)});
  load(30);
})();
