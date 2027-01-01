/** Keeps an entry that is not saved yet when the page closes, and puts it back on the next visit. It replaces the browser's "Leave site?" box. */
(function(root){
  'use strict';
  const key=(project,tool)=>'quest_draft:'+project+':'+tool;
  /* get() gives the unsaved entry, or nothing. set(entry) puts it back in the page. Call this once the project's data is on screen. */
  function keep(project,tool,get,set){
    const k=key(project,tool);
    try{const saved=JSON.parse(localStorage.getItem(k));localStorage.removeItem(k);if(saved)set(saved)}catch(e){console.warn('The unsaved entry could not be put back.',e)}
    addEventListener('pagehide',()=>{try{const now=get();now?localStorage.setItem(k,JSON.stringify(now)):localStorage.removeItem(k)}catch(e){console.warn('The unsaved entry could not be kept.',e)}});
  }
  const name=f=>f.id||(f.dataset.f?f.dataset.f+'/'+f.dataset.i:''),fields=form=>[...form.elements].filter(f=>f.matches('input,select,textarea')&&name(f));
  const read=form=>Object.fromEntries(fields(form).map(f=>[name(f),f.value]));
  const write=(form,values)=>fields(form).forEach(f=>{if(name(f) in values)f.value=values[name(f)]});
  function forget(project){try{Object.keys(localStorage).filter(k=>k.startsWith(key(project,''))).forEach(k=>localStorage.removeItem(k))}catch(e){console.warn('The unsaved entries could not be removed.',e)}}
  root.QUESTDraft=Object.freeze({keep,read,write,forget,message:'The entry you had not saved is back.'});
})(window);
