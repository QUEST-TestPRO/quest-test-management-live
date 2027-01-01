/* TestPRO Unified Excel Export Standard v1.3
   Offline XLSX writer shared by every tool page. Captures visible result tables,
   common project/model context, and optional tool-specific semantic worksheets. */
(function () {
  'use strict';
  const VERSION = '1.3';
  const PRODUCT_VERSION = 'TestPRO v7.3';
  const BRAND = { navy: '10243A', navy2: '1D3857', orange: 'F47721', pale: 'FFF2E8', light: 'F3F6FA', ink: '1F2937', white: 'FFFFFF', muted: '64748B', line: 'E2E8F0' };
  const esc = v => String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
  const col = n => { let s=''; for(n++;n;n=Math.floor((n-1)/26)) s=String.fromCharCode(65+(n-1)%26)+s; return s; };
  const xmlText = v => esc(v).replace(/\r?\n/g,'&#10;');
  function crc32(bytes){let c=-1;for(let i=0;i<bytes.length;i++){c^=bytes[i];for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xEDB88320:0);}return (c^-1)>>>0;}
  const u16=n=>[n&255,(n>>>8)&255], u32=n=>[n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255];
  function zipStore(files){
    const enc=new TextEncoder(), local=[], central=[]; let offset=0;
    for(const f of files){const name=enc.encode(f.name), data=typeof f.data==='string'?enc.encode(f.data):f.data, crc=crc32(data);
      const lh=new Uint8Array([...u32(0x04034b50),...u16(20),...u16(0),...u16(0),...u16(0),...u16(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0),...name]);
      local.push(lh,data); const ch=new Uint8Array([...u32(0x02014b50),...u16(20),...u16(20),...u16(0),...u16(0),...u16(0),...u16(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(offset),...name]);
      central.push(ch); offset+=lh.length+data.length;
    }
    const csize=central.reduce((a,b)=>a+b.length,0), count=files.length;
    const end=new Uint8Array([...u32(0x06054b50),...u16(0),...u16(0),...u16(count),...u16(count),...u32(csize),...u32(offset),...u16(0)]);
    return new Blob([...local,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  function worksheet(rows, kind){
    const max=Math.max(1,...rows.map(r=>r.length));
    const widths=Array.from({length:max},(_,i)=>Math.min(56,Math.max(13,...rows.map(r=>String(r[i]??'').length+2))));
    const body=rows.map((row,ri)=>'<row r="'+(ri+1)+'" customHeight="1" ht="'+(ri===0?25:20)+'">'+row.map((v,ci)=>{
      const value=String(v==null?'':v); let style=ri===0?1:(kind==='summary'&&ci===0?3:(ri%2?2:0));
      return '<c r="'+col(ci)+(ri+1)+'" t="inlineStr" s="'+style+'"><is><t xml:space="preserve">'+xmlText(value)+'</t></is></c>';
    }).join('')+'</row>').join('');
    const filter = kind==='summary' ? '' : '<autoFilter ref="A1:'+col(max-1)+Math.max(1,rows.length)+'"/>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="20"/><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+body+'</sheetData>'+filter+'</worksheet>';
  }
  function safeSheetName(s,used){let n=(s||'Data').replace(/[\\/*?:\[\]]/g,' ').trim().slice(0,31)||'Data',base=n,i=2;while(used.has(n.toLowerCase())){n=(base.slice(0,27)+' '+i++).slice(0,31);}used.add(n.toLowerCase());return n;}
  function visible(el){return !!(el.offsetWidth||el.offsetHeight||el.getClientRects().length) && getComputedStyle(el).visibility!=='hidden';}
  function cleanText(el){return (el?.innerText||el?.textContent||'').trim().replace(/\s+/g,' ').slice(0,32767);}
  function getToolName(){const h=document.querySelector('h1');return (h&&cleanText(h))||document.title.replace(/^TestPRO\s*[|—-]\s*/,'')||'TestPRO Tool';}
  function labelledValue(patterns){
    const controls=[...document.querySelectorAll('input,select,textarea')].filter(el=>visible(el));
    for(const el of controls){const label=el.id?document.querySelector(`label[for="${CSS.escape(el.id)}"]`):null;const key=[label?.innerText,el.getAttribute('aria-label'),el.name,el.id,el.placeholder].filter(Boolean).join(' ').toLowerCase();if(patterns.some(p=>key.includes(p))){const v=el.tagName==='SELECT'?el.selectedOptions?.[0]?.textContent:el.value;if(String(v||'').trim())return String(v).trim();}}
    return 'Not provided';
  }
  function collect(){
    const tool=getToolName(), sheets=[];
    const tables=[...document.querySelectorAll('table')].filter(t=>visible(t)&&!t.closest('[hidden],[aria-hidden="true"]')&&!t.closest('#testproExportOverlay')).slice(0,40);
    tables.forEach((t,i)=>{
      const cap=cleanText(t.querySelector('caption'))||cleanText(t.closest('section')?.querySelector('h2,h3,h4'))||cleanText(t.closest('.card,.panel,.section')?.querySelector('h2,h3,h4'))||`Results ${i+1}`;
      const rows=[...t.querySelectorAll('tr')].slice(0,20000).map(tr=>[...tr.querySelectorAll('th,td')].slice(0,80).map(cleanText)).filter(r=>r.length);
      if(rows.length)sheets.push({name:cap,rows,kind:'data'});
    });
    if(typeof window.TestPROExportData==='function'){
      try{const extra=window.TestPROExportData();if(Array.isArray(extra))extra.slice(0,12).forEach(sheet=>{
        if(sheet&&Array.isArray(sheet.rows)&&sheet.rows.length){const rows=sheet.rows.slice(0,20001).map(row=>Array.isArray(row)?row.slice(0,80).map(v=>String(v==null?'':v).slice(0,32767)):[]).filter(row=>row.length);if(rows.length)sheets.push({name:sheet.name||'Tool Details',rows,kind:'data'});}
      });}catch(err){console.warn('TestPRO export adapter could not provide its detail sheet.',err);}
    }
    const context=[];
    [...document.querySelectorAll('input,select,textarea')].filter(el=>visible(el)&&!['button','submit','file','checkbox','radio','hidden'].includes(el.type)).forEach(el=>{
      const label=el.id?document.querySelector(`label[for="${CSS.escape(el.id)}"]`):null;
      const key=(cleanText(label)||el.getAttribute('aria-label')||el.name||el.id||'Input').trim();
      const value=el.tagName==='SELECT'?el.selectedOptions?.[0]?.textContent:el.value;
      if(String(value||'').trim())context.push([key,String(value).trim()]);
    });
    const criterion=labelledValue(['coverage criterion','coverage method','coverage type']);
    const model=labelledValue(['model name','scenario name','case study','model/scenario']);
    const project=labelledValue(['project name','application name','project/application']);
    const meta=[
      ['TESTPRO | EXPORT REPORT',''],
      ['Product',PRODUCT_VERSION],['Platform','TestPRO'],['Tool',tool],
      ['Project / Application',project],['Model / Scenario',model],['Coverage Criterion',criterion],
      ['Export Date',new Date().toLocaleString()],['Source Page',location.pathname.split('/').pop()||'tool'],
      ['Result Worksheets',String(sheets.length)],['Workbook Standard','TestPRO Unified Excel Export v1.2'],
      ['Export Notes','Only currently visible result tables and available tool-specific export data are included.']
    ];
    const out=[{name:'Report Summary',rows:meta,kind:'summary'},...sheets];
    if(context.length)out.push({name:'Inputs & Context',rows:[['Field','Current Value'],...context],kind:'data'});
    return {tool,sheets:out};
  }
  function buildWorkbook(sheets){
    const used=new Set(), names=sheets.map(s=>safeSheetName(s.name,used));
    const files=[
      {name:'[Content_Types].xml',data:'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'},
      {name:'_rels/.rels',data:'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
      {name:'xl/workbook.xml',data:'<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+names.map((n,i)=>'<sheet name="'+esc(n)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>'},
      {name:'xl/_rels/workbook.xml.rels',data:'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(sheets.length+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'},
      {name:'xl/styles.xml',data:'<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="10"/><name val="Aptos"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Aptos Display"/></font><font><color rgb="FF1F2937"/><sz val="10"/><name val="Aptos"/></font><font><b/><color rgb="FFF47721"/><sz val="10"/><name val="Aptos"/></font></fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF10243A"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF2E8"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3F6FA"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><bottom style="thin"><color rgb="FFE2E8F0"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf xfId="0" fontId="0" fillId="0" borderId="1" applyBorder="1"/><xf xfId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf xfId="0" fontId="2" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf xfId="0" fontId="3" fillId="4" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf xfId="0" fontId="2" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf xfId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/></styleSheet>'}
    ];
    sheets.forEach((s,i)=>files.push({name:'xl/worksheets/sheet'+(i+1)+'.xml',data:s.xml}));
    return zipStore(files);
  }
  /* Typed worksheet: numbers stay numbers and {f,v} cells stay live formulas, so a
     tool can hand over a working sheet. headerRow is the 1-based table header row. */
  function typedWorksheet(sheet){
    const head=sheet.headerRow||1, rows=sheet.rows, max=Math.max(1,...rows.map(r=>r.length));
    const body=rows.map((row,ri)=>'<row r="'+(ri+1)+'">'+row.map((v,ci)=>{
      if(v==null||v==='')return '';
      const ref='r="'+col(ci)+(ri+1)+'" s="'+(ri+1===head?5:(ri+1<head&&ci===0?3:4))+'"';
      if(typeof v==='number')return '<c '+ref+'><v>'+v+'</v></c>';
      if(typeof v==='object')return '<c '+ref+(typeof v.v==='string'?' t="str"':'')+'><f>'+esc(v.f)+'</f><v>'+esc(v.v)+'</v></c>';
      return '<c '+ref+' t="inlineStr"><is><t xml:space="preserve">'+xmlText(v)+'</t></is></c>';
    }).join('')+'</row>').join('');
    const cols=Array.from({length:max},(_,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+((sheet.widths||[])[i]||16)+'" customWidth="1"/>').join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="'+head+'" topLeftCell="A'+(head+1)+'" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>'+cols+'</cols><sheetData>'+body+'</sheetData><autoFilter ref="A'+head+':'+col(max-1)+Math.max(head,rows.length)+'"/></worksheet>';
  }
  function saveWorkbook(fileName,sheets){
    const blob=buildWorkbook(sheets.map(s=>({name:s.name,xml:typedWorksheet(s)}))),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=fileName;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function download(){
    const {tool,sheets}=collect();
    if(sheets.length===1){QUESTDialog.tell('There are no visible result tables yet. Generate or display results, then export again.');return;}
    const blob=buildWorkbook(sheets.map(s=>({name:s.name,xml:worksheet(s.rows,s.kind)}))),url=URL.createObjectURL(blob),a=document.createElement('a');
    const slug=tool.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,45)||'tool';
    a.href=url;a.download='TestPRO_'+slug+'_Report.xlsx';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  // Excel export is exposed through the shared toolbar only. Do not inject
  // duplicate per-workspace buttons beside CSV controls.
  function install(){ return; }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
  window.addEventListener('pageshow',install);
  window.TestPROExport={download,collect,saveWorkbook,version:VERSION};
})();
