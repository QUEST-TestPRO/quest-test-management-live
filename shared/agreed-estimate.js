/** One agreed test estimate per project. Every estimation tool saves it here, and Test Effort Variance reads it as the planned hours. */
(function(root){
  'use strict';
  const data=()=>root.QUESTToolData;
  /* The first version of the Three-Point Estimator kept the agreed hours in its own data. */
  async function load(){const saved=await data().load('estimate',undefined);if(saved!==undefined)return saved;const old=(await data().load('threepoint',null))?.agreed;return old?{hours:old.hours,date:old.date,tool:'Three-Point Estimator',basis:old.from}:null}
  async function save(hours,tool,basis){const d=new Date(),value={hours:Math.round(hours*10)/10,tool,basis,date:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};await data().save('estimate',value);return value}
  async function remove(){await data().save('estimate',null);return null}
  /* Line under the button. now is the current result of this tool, to show when its data has changed since. */
  function text(value,tool,now){if(!value)return'';const n=v=>v.toLocaleString('en-US',{maximumFractionDigits:1});return'<b>Agreed for this project: '+n(value.hours)+' h</b> on '+String(value.date).replace(/[^0-9-]/g,'')+(value.tool===tool?(Number.isFinite(now)&&Math.abs(value.basis-now)>.05?'. The data has changed since then: the result was '+n(value.basis)+' h.':'.'):', from the '+String(value.tool).replace(/[<>&"]/g,'')+'. Saving here replaces it.')}
  root.QUESTAgreedEstimate=Object.freeze({load,save,remove,text});
})(window);
