import{F as h,a as $,C as m,M as u,c as y,P as w,l as z,B as d,m as v,d as H,r as P,f as k,j as A,p as E,e as o,n as b}from"./index-BSVmlm04.js";import"./react-D5WaUvqr.js";import"./supabase-gggzLGR4.js";const n=t=>b(t,2);function N(t){return`<div style="display:flex;align-items:flex-start;gap:16px;padding-bottom:12px;border-bottom:2px solid #0f6b5f">
      <img src="${d.logo}" alt="" style="width:120px;height:auto" />
      <div style="flex:1">
          <div style="font-size:19px;font-weight:bold;color:#1c1917">مستخلص أعمال</div>
          <div style="font-size:15px;font-weight:bold;color:#0f6b5f;margin-top:5px">المشروع: ${o(t.project)}</div>
          <div style="font-size:12px;color:#5c4133;margin-top:3px">${o(d.company)}</div>
          ${d.caption?`<div style="font-size:11px;font-weight:bold;color:#0f6b5f;margin-top:3px">${o(d.caption)}</div>`:""}
          <div style="font-size:14px;font-weight:bold;color:#2A1810;margin-top:5px">${o(d.owner)}</div>
          <div style="font-size:12px;font-weight:bold;color:#2A1810;margin-top:2px;text-align:right" dir="ltr">${o(d.ownerPhone)}</div>
      </div>
      <div style="text-align:left;min-width:150px">
          <div style="font-size:12px;color:#6b625c">رقم المستخلص</div>
          <div style="font-size:26px;font-weight:bold;color:#0f6b5f" dir="ltr">${o(String(t.seq))}</div>
          <div style="font-size:12px;color:#6b625c;margin-top:6px">التاريخ</div>
          <div style="font-size:13px;font-weight:bold;color:#1c1917" dir="ltr">${o(t.issuedOn)}</div>
      </div>
  </div>`}function i(t,e,s={}){const a=s.strong?"bold":"normal",p=s.tone||"#1c1917",g=s.sub?"5px 10px 5px 10px":"7px 10px",c=s.sub?"10.5px":"12px";return`<div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:${g};border-bottom:1px solid #ece5dd;font-size:${c}">
      <span style="font-weight:${a};color:#3d3733">${o(t)}</span>
      <span dir="ltr" style="font-weight:${a};color:${p};font-variant-numeric:tabular-nums">${o(e)}</span>
  </div>`}function x(t){return`<div style="margin:16px 0 0;padding:7px 10px;background:#f4efea;border:1px solid #d8d0c8;border-bottom:0;font-size:12px;font-weight:bold;color:#1c1917">${o(t)}</div>`}function T(t){const e=t.figures,s=`${b(e.progress,2)}%`,a=e.other>0?i(t.otherLabel?`خصومات أخرى — ${t.otherLabel}`:"خصومات أخرى",`${n(e.other)} ج.م`,{sub:!0}):"",p=e.retention>0||e.retentionPct>0?i(`محتجز ${b(e.retentionPct,2)}%`,`${n(e.retention)} ج.م`,{sub:!0}):"",g=e.advance>0?i("خصم دفعة مقدمة",`${n(e.advance)} ج.م`,{sub:!0}):"",c=e.penalty>0?i("غرامات تأخير",`${n(e.penalty)} ج.م`,{sub:!0}):"";return`${x("الأعمال")}
    <div style="border:1px solid #e6e1dc;border-bottom:0">
      ${i("قيمة الأعمال (المقايسة)",`${n(e.contract)} ج.م`)}
      ${i("نسبة الإنجاز",s)}
      ${i("قيمة الأعمال المنفذة حتى تاريخه",`${n(e.executed)} ج.م`,{strong:!0})}
      ${i("المستخلصات السابقة",`${n(e.previous)} ج.م`)}
      ${i("قيمة الأعمال الجارية (هذا المستخلص)",`${n(e.current)} ج.م`,{strong:!0,tone:"#0f6b5f"})}
    </div>
    ${x("الخصومات")}
    <div style="border:1px solid #e6e1dc;border-bottom:0">
      ${p||i("محتجز","0.00 ج.م",{sub:!0})}
      ${g}
      ${c}
      ${a}
      ${i("إجمالي الخصومات",`${n(e.deductions)} ج.م`,{strong:!0,tone:"#a33a2b"})}
    </div>
    ${(t.variations||[]).length?`${x("أوامر التغيير المعتمدة")}
    <div style="border:1px solid #e6e1dc;border-bottom:0">
      ${(t.variations||[]).map(l=>i(`أمر ${l.seq} — ${l.title} (${l.issued_on})`,`${n(l.amount)} ج.م`,{sub:!0})).join("")}
      ${i("إجمالي المعتمد",`${n((t.variations||[]).reduce((l,r)=>l+(Number(r.amount)||0),0))} ج.م`,{sub:!0,strong:!0})}
    </div>`:""}
    <div style="margin-top:14px;padding:14px 16px;background:#0f6b5f;color:#fff;border-radius:8px;display:flex;justify-content:space-between;align-items:center">
      <div style="font-size:14px;font-weight:bold">صافي المستخلص المستحق</div>
      <div style="font-size:22px;font-weight:bold" dir="ltr">${n(e.net)} ج.م</div>
    </div>`}function j(t){const e=String(t.note||"").trim();return e?`<div style="margin-top:14px;padding:10px 12px;border:1px solid #e6dccd;border-radius:8px;background:#fffdf9">
      <div style="font-size:11px;font-weight:bold;color:#6b5847;margin-bottom:4px">ملاحظات</div>
      <div style="font-size:11px;line-height:18px;color:#3d3733">${o(e)}</div>
    </div>`:""}function C(t){const e=(s,a)=>`<div style="flex:1;border:1px solid #e6e1dc;border-radius:8px;padding:10px 12px;background:#fff">
      <div style="font-size:11px;color:#6b625c">${o(s)}</div>
      <div style="font-size:12px;font-weight:bold;color:#1c1917;margin-top:2px;min-height:18px">${o(a)}</div>
      <div style="margin-top:22px;border-top:1px dashed #c9c1b8;padding-top:5px;font-size:10px;color:#8a8078">التوقيع</div>
    </div>`;return`<div style="display:flex;gap:10px;margin-top:16px">
      ${e("المقاول",d.company)}
      ${e("الاستشاري","")}
      ${e("المالك","")}
    </div>
    <div style="margin-top:10px;font-size:10px;color:#8a8078">
      أُصدر من برنامج الحصر الشامل${t.author?` — ${o(t.author)}`:""} · ${o(t.dateLabel)}
    </div>`}async function G(t){const e={owner:d.owner,title:`مستخلص رقم ${t.seq}`,date:t.dateLabel},s=await z(d.logo),a={...t},p={html:N(a).replace(`src="${d.logo}"`,`src="${s||d.logo}"`),height:0,kind:"cover"};p.height=v(p.html);const g=[{html:T(t),height:0,kind:"body"},{html:j(t),height:0,kind:"note"},{html:C(t),height:0,kind:"sign"}].filter(r=>r.html);g.forEach(r=>{r.height=v(r.html)});const c=H(g,p),l=[];for(let r=0;r<c.length;r+=1){const f=await P(k(e,c[r],r,c.length));l.push({bytes:A(f),width:f.width,height:f.height})}return E(l)}const O={PAGE_W:w,PAGE_H:y,MARGIN:u,CONTENT_W:m,CONTENT_H:$,FONT:h};export{O as CERTIFICATE_PAGE,G as buildCertificatePdf};
