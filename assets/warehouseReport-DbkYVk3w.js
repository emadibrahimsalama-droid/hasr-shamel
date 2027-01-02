import{C as I,s as U,l as k,a as T,r as _,j as F,p as z,B as x,b as v,z as D,m as E,e as s,P as N,c as R,M as y,F as C}from"./index-BSVmlm04.js";import"./react-D5WaUvqr.js";import"./supabase-gggzLGR4.js";const g={in:"وارد",out:"منصرف",void:"إلغاء"};function a(e){return(Math.round((Number(e)||0)*1e3)/1e3).toLocaleString("en-US",{maximumFractionDigits:3})}function h(e){const n=new Date(e.length<=10?`${e}T00:00:00`:e);try{return n.toLocaleDateString("ar-EG-u-nu-latn",{day:"numeric",month:"long",year:"numeric"})}catch{return e.slice(0,10)}}function $(e){const n=new Date(e);try{return n.toLocaleTimeString("ar-EG-u-nu-latn",{hour:"2-digit",minute:"2-digit"})}catch{return e.slice(11,16)}}function O(e,n){return`<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;padding-bottom:10px;border-bottom:2px solid #0f6b5f">
      <div style="flex:1">
        <div style="font-size:19px;font-weight:bold;color:#1c1917">تقرير المخازن</div>
        <div style="font-size:11px;color:#5c4133;margin-top:4px">${s(e.org)}</div>
        <div style="font-size:11px;color:#5c4133">${s(x.owner)} <span dir="ltr">${s(x.ownerPhone)}</span></div>
      </div>
      <div style="text-align:left">
        ${n?`<img src="${n}" alt="" style="width:104px;height:auto;display:block;margin-bottom:4px" />`:""}
        <div style="font-size:10px;color:#6b625c">${s(h(e.date))}</div>
      </div>
    </div>`}function P(e){const n=(o,l)=>`<div style="flex:1;padding:8px 10px;border:1px solid #e6e1dc;border-radius:6px;background:#f8f5f2">
        <div style="font-size:9.5px;color:#6b625c">${o}</div>
        <div style="font-size:15px;font-weight:bold;color:#0f6b5f" dir="ltr">${l}</div>
      </div>`;return`<div style="display:flex;gap:8px;margin-top:12px">
      ${n("أصناف في المخزن",a(e.totals.items))}
      ${n("حركات اليوم",a(e.totals.movements))}
      ${n("وارد اليوم (حركات)",a(e.totals.in))}
      ${n("منصرف اليوم (حركات)",a(e.totals.out))}
      ${n("إلغاء",a(e.totals.void))}
      ${n("أصناف اتجردت",a(e.totals.counted||0))}
      ${n("فروق في الجرد",a(e.totals.variances||0))}
    </div>`}function b(e,n){return`<div style="margin-top:16px;font-size:12px;font-weight:bold;color:#1c1917;padding-bottom:6px">${s(e)}</div>
    <div style="display:flex;background:#0f6b5f;color:#fff;font-size:9.5px;font-weight:bold;padding:6px 8px;border-radius:4px 4px 0 0">
      ${n.map(o=>`<div style="flex:1;text-align:center">${s(o)}</div>`).join("")}
    </div>`}function A(e){const n=(o,l=!1)=>`<div style="flex:1;text-align:center;${l?"font-weight:bold;":""}" dir="ltr">${o}</div>`;return`<div style="display:flex;align-items:center;padding:6px 8px;border:1px solid #e6e1dc;border-top:0;font-size:10px">
      <div style="flex:2;text-align:right;font-weight:bold">${s(e.name)}</div>
      <div style="flex:0.6;text-align:center;color:#6b625c">${s(e.unit)}</div>
      ${n(a(e.opening))}
      ${n(a(e.in))}
      ${n(a(e.out))}
      ${n(e.returned?a(e.returned):"—")}
      ${n(e.cancelled?a(e.cancelled):"—")}
      ${n(a(e.closing),!0)}
      ${n(e.counted===null||e.counted===void 0?"—":a(e.counted))}
      ${n(e.variance===null||e.variance===void 0?"—":`<span style="color:${e.variance===0?"#0f6b5f":"#a3432a"};font-weight:bold">${e.variance>0?"+":""}${a(e.variance)}</span>`)}
    </div>`}function S(e){return`<div style="display:flex;align-items:flex-start;gap:6px;padding:6px 8px;border:1px solid #e6e1dc;border-top:0;font-size:9.5px">
      <div style="flex:0.8;text-align:center;font-weight:bold;color:${e.kind==="in"?"#0f6b5f":e.kind==="out"?"#a3432a":"#78716c"}">${g[e.kind]||e.kind}</div>
      <div style="flex:1.2;text-align:center" dir="ltr">${a(e.qty)} ${s(e.unit)}</div>
      <div style="flex:2;text-align:right">
        <div style="font-weight:bold">${s(e.item)}</div>
        <div style="color:#6b625c;margin-top:2px">
          ${s(h(e.occurred_on))} ${s($(e.created_at))}
          ${e.engineer?` · استلم: ${s(e.engineer)}`:""}
          ${e.place?` · مكان الصرف: ${s(e.place)}`:""}
          ${e.supplier?` · المورد: ${s(e.supplier)}`:""}
          · سجّلها: ${s(e.created_by_name||e.created_by_email||"—")}
        </div>
        ${e.note?`<div style="color:#6b625c">${s(e.note)}</div>`:""}
        ${e.void_reason?`<div style="color:#a3432a">سبب الإلغاء: ${s(e.void_reason)}</div>`:""}
      </div>
    </div>`}function j(e){const n=String(e.mime_type||"").indexOf("image/")===0&&e.data_url,o=`<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:9.5px;color:#3d3733">
      <span style="font-weight:bold">${s(e.item)} · ${s(g[e.kind]||e.kind)} ${a(e.qty)} ${s(e.unit)}</span>
      <span style="color:#6b625c">${s(h(e.occurred_on))} · ${s(e.file_name)}</span>
    </div>`;return n?{height:268,html:`<div style="border:1px solid #e6e1dc;border-radius:6px;padding:6px;margin-top:6px">
          ${o}
          <div style="margin-top:4px;text-align:center"><img src="${e.data_url}" alt="" style="max-width:100%;max-height:220px;object-fit:contain" /></div>
        </div>`}:{height:44,html:`<div style="border:1px solid #e6e1dc;border-radius:6px;padding:8px;margin-top:6px">
        ${o}
        <div style="margin-top:3px;font-size:9px;color:#6b625c">مرفق ${String(e.mime_type||"").indexOf("pdf")!==-1?"PDF":"ملف"} — مفتوح من البرنامج</div>
      </div>`}}function B(e,n,o,l){return`<div xmlns="http://www.w3.org/1999/xhtml" dir="rtl" style="position:relative;width:${N}px;height:${R}px;box-sizing:border-box;padding:${y}px;background:#ffffff;font-family:${C};color:#1c1917">
      ${e}
      <div style="position:absolute;bottom:18px;left:${y}px;right:${y}px;display:flex;justify-content:space-between;font-size:9px;color:#8a8078;border-top:1px solid #e6e1dc;padding-top:6px">
          <span dir="rtl">${s(x.owner)}</span>
          <span>تقرير المخازن · ${s(h(l))}</span>
          <span dir="ltr">${n+1} / ${o}</span>
      </div>
    </div>`}async function X(e){const n=await k(x.logo),o=[],l=(i,d)=>o.push({html:i,height:E(i),kind:d});l(O(e,n),"head"),l(P(e),"summary"),l(b("أرصدة الأصناف والجرد",["الصنف","الوحدة","أول اليوم","وارد","منصرف","مرتجع","ملغي","آخر اليوم","الجرد","الفرق"]),"thead"),e.items.length===0&&l('<div style="padding:10px;font-size:10px;color:#6b625c;border:1px solid #e6e1dc;border-top:0">مفيش أصناف مسجلة.</div>',"row"),e.items.forEach(i=>l(A(i),"row")),e.movements.length&&(l(b("حركات اليوم بالتفصيل",["النوع","الكمية","الصنف والتفاصيل"]),"thead"),e.movements.forEach(i=>l(S(i),"row"))),(e.permits||[]).length&&(l(b("أذون اليوم (مرفقات الحركات)",["الإذن","","الحركة"]),"thead"),(e.permits||[]).forEach(i=>{const d=j(i);o.push({html:d.html,height:d.height,kind:"row"})}));const r=[];let p=[],c=0;o.forEach(i=>{if(c+i.height>T&&p.length&&(r.push(p),p=[],c=0,i.kind==="row")){const d=o.find(u=>u.kind==="thead"&&u.height>0);d&&(p.push(d.html),c+=d.height)}p.push(i.html),c+=i.height}),p.length&&r.push(p);const m=[];for(let i=0;i<r.length;i+=1){const d=await _(B(r[i].join(""),i,r.length,e.date));m.push({bytes:F(d),width:d.width,height:d.height})}return new Blob([z(m)],{type:"application/pdf"})}async function G(e){const n=new TextEncoder,o=t=>Math.round((Number(t)||0)*1e3)/1e3,l=[];l.push([null,null,{v:`تقرير المخازن — ${h(e.date)}`,s:2}]),l.push([null,null,{v:e.org,s:1}]),l.push([null,null,{v:x.owner,s:4}]),l.push([]),l.push(["الصنف","الوحدة","أول اليوم","وارد","منصرف","مرتجع بإلغاء","وارد ملغي","آخر اليوم","الجرد","الفرق","ملاحظة الجرد"].map(t=>({v:t,s:3}))),e.items.forEach(t=>{l.push([{v:t.name},{v:t.unit},{v:o(t.opening)},{v:o(t.in)},{v:o(t.out)},{v:o(t.returned)},{v:o(t.cancelled)},{v:o(t.closing)},{v:t.counted===null||t.counted===void 0?null:o(t.counted)},{v:t.variance===null||t.variance===void 0?null:o(t.variance)},{v:t.count_note||""}])});const r=[];r.push([null,null,{v:`حركات ${h(e.date)}`,s:2}]),r.push([]),r.push(["الصنف","الوحدة","النوع","الكمية","المهندس","مكان الصرف","المورد","التاريخ","الوقت","سجلها","ملاحظات","الأذون"].map(t=>({v:t,s:3})));const p=new Map;(e.permits||[]).forEach(t=>{const f=p.get(t.movement_id)||[];f.push(t),p.set(t.movement_id,f)}),e.movements.forEach(t=>{r.push([{v:t.item},{v:t.unit},{v:g[t.kind]||t.kind},{v:o(t.qty)},{v:t.engineer||""},{v:t.place||""},{v:t.supplier||""},{v:t.occurred_on},{v:$(t.created_at)},{v:t.created_by_name||t.created_by_email||""},{v:t.note||(t.void_reason?`سبب الإلغاء: ${t.void_reason}`:"")},{v:(p.get(t.id)||[]).map(f=>f.file_name).join(" · ")}])});const c=[];c.push([null,null,{v:`أذون ${h(e.date)}`,s:2}]),c.push([]),c.push(["الصنف","الحركة","الكمية","الوحدة","التاريخ","نوع الإذن","اسم الملف"].map(t=>({v:t,s:3}))),(e.permits||[]).forEach(t=>{const f=String(t.mime_type||"");c.push([{v:t.item},{v:g[t.kind]||t.kind},{v:o(t.qty)},{v:t.unit},{v:t.occurred_on},{v:f.indexOf("image/")===0?"صورة":f.indexOf("pdf")!==-1?"PDF":"ملف"},{v:t.file_name}])}),(e.permits||[]).length||c.push([{v:"مفيش أذون مرفقة على حركات اليوم."}]);const m=v(l,[28,10,12,12,12,14,14,12,12,12,26],{freeze:5,print:!0}),i=v(r,[28,10,10,12,20,24,18,12,10,26,26,30],{freeze:3,print:!0}),d=v(c,[28,10,12,10,12,10,40],{freeze:3,print:!0}),u=[{name:"[Content_Types].xml",data:n.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`)},{name:"_rels/.rels",data:n.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)},{name:"xl/workbook.xml",data:n.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="الأرصدة" sheetId="1" r:id="rId1"/><sheet name="الحركات" sheetId="2" r:id="rId2"/><sheet name="الأذون" sheetId="3" r:id="rId4"/></sheets></workbook>`)},{name:"xl/_rels/workbook.xml.rels",data:n.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/></Relationships>`)},{name:"xl/styles.xml",data:n.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="5"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font><font><b/><sz val="14"/><name val="Arial"/></font><font><b/><sz val="16"/><color rgb="FF2A1810"/><name val="Arial"/></font><font><b/><sz val="12"/><color rgb="FF2A1810"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2EDE7"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFD8D0C8"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`)},{name:"xl/worksheets/sheet1.xml",data:n.encode(m)},{name:"xl/worksheets/sheet2.xml",data:n.encode(i)},{name:"xl/worksheets/sheet3.xml",data:n.encode(d)}],w=D(u);return new Blob([w],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"})}const q=I;export{q as WAREHOUSE_CONTENT_WIDTH,X as buildWarehousePdf,G as buildWarehouseXlsx,U as saveBlob};
