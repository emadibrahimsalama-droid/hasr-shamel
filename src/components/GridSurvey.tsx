// The surveyed grid: import an SDR file, choose the grid size and the design
// level, and see the cut and fill of every cell. The plan carries the numbers so
// the site can be checked against the paper before anything is priced.

import { useEffect, useMemo, useRef, useState } from 'react';
import { gridCalc, fmt, parseNum } from '../lib/calc';
import { parseSdr, parseDxfBoundary, parseBoundaryText, parseLandXml, boundaryArea, designSurfaceFromPoints } from '../lib/survey';

const SIZES = ['1', '2', '5', '10', '20'];

// A phone keyboard set to numbers often has no minus key, so the sign gets its
// own button: type 3, tap ±, and the design level is -3.
function flipSign(raw: any): string {
  const text = String(raw ?? '').trim();
  if (!text) return '-';
  if (text.startsWith('-')) return text.slice(1);
  if (text.startsWith('+')) return `-${text.slice(1)}`;
  return `-${text}`;
}

export function SurveyImport({ value, onChange }: { value: any; onChange: (patch: any) => void }) {
  const [message, setMessage] = useState('');
  const [pasted, setPasted] = useState('');
  const [boundaryText, setBoundaryText] = useState('');
  const [boundaryEdit, setBoundaryEdit] = useState(false);
  const dragIndex = useRef<number | null>(null);
  // A picker that opens and comes back with nothing leaves the screen silent.
  // The phone hides the page while the picker is up, so when the page comes
  // back with no file chosen the person is told what to try instead.
  const pendingPick = useRef(false);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !pendingPick.current) return;
      window.setTimeout(() => {
        if (!pendingPick.current) return;
        pendingPick.current = false;
        setMessage('نافذة اختيار الملف اتقفلت من غير ملف. لو الملف مش ظاهر في النافذة، افتح «الصق محتوى الملف» تحت والصق الكلام، أو نزّل الملف على الجهاز الأول وجرّب تاني.');
      }, 1500);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  const [cornerE, setCornerE] = useState('');
  const [cornerN, setCornerN] = useState('');

  // The site is a list of regions, each with its own outline and design level.
  // The panel edits one at a time; the totals add them up.
  const regions: any[] = Array.isArray(value.regions) ? value.regions : [];
  const active = Math.max(0, Math.min(Number(value.activeRegion) || 0, Math.max(regions.length - 1, 0)));
  const region = regions[active] || null;
  const regionPoints: Array<{ e: number; n: number }> = region && Array.isArray(region.points) ? region.points : [];
  // a region is only a place to type a design level once it has an outline:
  // an outline-less region measures nothing, and then the section's own level
  // is the one that counts (the same fallback the calculation makes)
  const outlinedRegions = regions.filter((item) => item && Array.isArray(item.points) && item.points.length >= 3).length;

  function patchRegion(patch: any) {
    const next = regions.slice();
    const base = next[active] || { id: `r${Date.now()}`, name: `منطقة ${active + 1}`, points: [], design: '', refArea: '', refCut: '', refFill: '' };
    next[active] = { ...base, ...patch };
    onChange({ regions: next, activeRegion: active });
  }

  function addRegion() {
    const next = regions.concat([{ id: `r${Date.now()}`, name: `منطقة ${regions.length + 1}`, points: [], design: value.design || '', refArea: '', refCut: '', refFill: '' }]);
    onChange({ regions: next, activeRegion: next.length - 1 });
    setBoundaryEdit(true);
  }
  const g = gridCalc(value);
  const grid = g.grid;
  // a survey with no design level anywhere has nothing to measure against: said
  // out loud instead of measuring the site against its own mean ground
  const designMissing = Boolean((g as any).designMissing);

  const plan = useMemo(() => {
    if (!grid || !grid.cols || !grid.rows) return null;
    const cellPx = Math.max(14, Math.min(34, Math.floor(560 / Math.max(grid.cols, grid.rows))));
    return { cellPx, width: grid.cols * cellPx, height: grid.rows * cellPx };
  }, [grid]);

  // Reading a picked file on a phone: Blob.text() is missing on older Android
  // WebViews, so fall back to FileReader, and say what went wrong instead of
  // staying quiet. A read that never finishes is reported too, so the person
  // never sits in front of a screen that does nothing.
  function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('timeout')), ms);
      work.then(
        (value) => { window.clearTimeout(timer); resolve(value); },
        (error) => { window.clearTimeout(timer); reject(error); },
      );
    });
  }

  function readText(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      if (typeof file.text === 'function') {
        file.text().then(resolve).catch(() => readWithReader());
        return;
      }
      readWithReader();
      function readWithReader() {
        try {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('reader'));
          reader.readAsText(file);
        } catch (error) {
          reject(error instanceof Error ? error : new Error('reader'));
        }
      }
    });
  }

  async function importFile(file: File | null) {
    pendingPick.current = false;
    if (!file) {
      console.info('[SDR] no file was chosen');
      setMessage('مافيش ملف اتختار. لو مفيش نافذة اختيار بتفتح، افتح «الصق محتوى الملف» تحت.');
      return;
    }
    setMessage('بقرا الملف…');
    console.info('[SDR] chosen', { name: file.name || '(بدون اسم)', type: file.type || '(بدون نوع)', size: file.size });
    try {
      if (!file.size) {
        setMessage('الملف فاضي (0 بايت). جرّب تبعته تاني أو تختاره من مكان تاني.');
        return;
      }
      const text = await withTimeout(readText(file), 30000);
      if (!text.trim()) {
        setMessage('الملف اتقرا لكن مافيهوش نص. اتأكد إنه ملف SDR مش صورة أو PDF.');
        return;
      }
      const parsed = parseSdr(text);
      console.info('[SDR] parsed', { points: parsed.points.length, skipped: parsed.skipped, format: parsed.format, firstLine: text.split(/\r?\n/)[0] });
      if (parsed.points.length < 3) {
        // a binary file reads as control characters: show the line and the
        // record codes as readable text, never as raw bytes on the screen
        const readable = (value: string) =>
          value.replace(/[\u0000-\u001F\u007F-\u009F]/g, '·').replace(/\s+/g, ' ').trim();
        const first = readable((text.split(/\r?\n/).find((line) => line.trim()) || '').slice(0, 60));
        // what the file actually holds, so a file in another shape is named
        // instead of being called empty
        const codes = new Map<string, number>();
        for (const raw of text.split(/\r?\n/)) {
          const line = raw.trim();
          if (!line) continue;
          const code = line.slice(0, 2);
          codes.set(code, (codes.get(code) || 0) + 1);
        }
        const summary = Array.from(codes.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([code, count]) => `${readable(code)}×${fmt(count, 0)}`)
          .join(' · ');
        setMessage(
          `الملف اتقرا لكن مافيهوش نقاط SDR صالحة (لقي ${fmt(parsed.points.length, 0)} نقطة). أول سطر في الملف: «${first}». ` +
            (summary ? `السجلات اللي في الملف: ${summary}. ` : '') +
            'المطلوب سطور بتبدأ بـ 08TP وفيها رقم النقطة والإحداثي والمنسوب. لو السجلات كلها 09F1 أو رموز غريبة، الملف ده رفع خام من الجهاز أو ملف ثنائي — اطلب من المساح يصدّر النقاط (08TP) في ملف SDR33 نصي.',
        );
        return;
      }
      // the design level is the site's own number, not the file's: a level
      // typed before the import stays, so importing the shots is enough to get
      // cut and fill instead of zeros
      onChange({
        survey: parsed.points,
        surveyName: file.name || 'ملف بدون اسم',
        gridSize: value.gridSize || '5',
        surveyControl: parsed.control.map((point) => point.id),
      });
      const control = parsed.control.length
        ? ` · ${fmt(parsed.control.length, 0)} نقطة منسوبها 0.000 (نقاط تحكم) اتستبعدت من السطح`
        : '';
      setMessage(`اتقرأ ${fmt(parsed.points.length, 0)} نقطة من ${file.name || 'ملف بدون اسم'}${parsed.skipped ? ` · ${fmt(parsed.skipped, 0)} سطر اتخطى` : ''}${control}.`);
    } catch (error) {
      console.error('[SDR] read failed', error);
      setMessage('مش قادر أقرا الملف ده من المتصفح. جرّب تنزّله على الجهاز تاني، أو افتح «الصق محتوى الملف» تحت والصق الكلام.');
    }
  }

  function importText(text: string) {
    setMessage('');
    const parsed = parseSdr(text);
    console.info('[SDR] pasted text parsed', { points: parsed.points.length, skipped: parsed.skipped });
    if (parsed.points.length < 3) {
      setMessage(`الكلام الملصوق مافيهوش نقاط SDR صالحة (لقي ${fmt(parsed.points.length, 0)} نقطة).`);
      return;
    }
    onChange({ survey: parsed.points, surveyName: 'نص ملصوق', design: '', gridSize: value.gridSize || '5' });
    setMessage(`اتقرأ ${fmt(parsed.points.length, 0)} نقطة من النص الملصوق.`);
  }

  function applyBoundary(points: Array<{ e: number; n: number }>, source: string) {
    if (points.length < 3) {
      setMessage(`${source}: مالقيتش حدود صالحة (لقي ${fmt(points.length, 0)} نقطة). الحدود محتاجة ٣ نقاط على الأقل.`);
      return;
    }
    const area = boundaryArea(points);
    patchRegion({ points });
    setMessage(`${source}: حدود الموقع اتقرأت — ${fmt(points.length, 0)} نقطة · المساحة ${fmt(area, 0)} م².`);
  }

  async function importBoundaryFile(file: File | null) {
    if (!file) return;
    try {
      const text = await readText(file);
      const points = parseDxfBoundary(text);
      applyBoundary(points, file.name || 'DXF');
    } catch (error) {
      console.error('[SDR] boundary read failed', error);
      setMessage('مش قادر أقرا ملف الحدود ده. جرّب تصدّره DXF تاني، أو الصق نقاط الحدود تحت.');
    }
  }

  // A point on the plan maps straight back to a coordinate: the grid already
  // knows its origin, its size and how many pixels a cell gets.
  function planPoint(event: React.PointerEvent<SVGSVGElement | SVGCircleElement>) {
    const target = event.currentTarget as any;
    const svg: SVGSVGElement = target.ownerSVGElement || target;
    const rect = svg.getBoundingClientRect();
    if (!grid || !plan) return null;
    const x = ((event.clientX - rect.left) / rect.width) * plan.width;
    const y = ((event.clientY - rect.top) / rect.height) * plan.height;
    const e = grid.originE + (x / plan.cellPx) * grid.size;
    const n = grid.originN + (grid.rows - y / plan.cellPx) * grid.size;
    return { e: Math.round(e * 100) / 100, n: Math.round(n * 100) / 100 };
  }

  // a tap near a survey shot lands on that shot, so a corner can be put exactly
  // on a measured point instead of a pixel beside it
  function snap(point: { e: number; n: number } | null) {
    if (!point || !grid) return point;
    const tolerance = grid.size * 0.75;
    let best = point;
    let bestDistance = tolerance * tolerance;
    for (const shot of g.points || []) {
      const distance = (shot.e - point.e) ** 2 + (shot.n - point.n) ** 2;
      if (distance < bestDistance) {
        best = { e: shot.e, n: shot.n };
        bestDistance = distance;
      }
    }
    return best;
  }

  function addCorner(event: React.PointerEvent<SVGSVGElement>) {
    if (!boundaryEdit) return;
    const point = snap(planPoint(event));
    if (!point) return;
    patchRegion({ points: regionPoints.concat([point]), name: region ? region.name : `منطقة ${active + 1}` });
  }

  function moveCorner(event: React.PointerEvent<SVGSVGElement>) {
    if (dragIndex.current === null) return;
    const point = snap(planPoint(event));
    if (!point) return;
    const next = regionPoints.slice();
    next[dragIndex.current] = point;
    patchRegion({ points: next });
  }

  // The finished levels are a surface, not a number. The file can be the second
  // SDR the surveyor exports (the design levels on the same shots) or a LandXML
  // surface out of Civil 3D; both end up as points and triangles, and the grid
  // reads a level per cell off it.
  async function readDesignSurfaceFile(file: File): Promise<{ surface?: any; note?: string; error?: string }> {
    const text = await readText(file);
    if (!text.trim()) return { error: 'الملف فاضي (0 بايت). جرّب تختاره تاني.' };
    if (/<landxml/i.test(text)) {
      const parsed = parseLandXml(text, g.points && g.points.length ? g.points : undefined);
      if (!parsed || !parsed.faces.length) return { error: 'ملف LandXML مافيهوش سطح مثلثات. من Civil 3D: اختار سطح التصميم، وبعدين Output ← Export LandXML.' };
      return { surface: { name: parsed.name || 'سطح التشطيب', points: parsed.points, faces: parsed.faces }, note: 'LandXML' };
    }
    const parsed = parseSdr(text);
    if (!parsed.points.length) {
      return {
        error:
          'مافيش نقاط SDR صالحة في ملف منسوب التشطيب. المطلوب نفس شكل ملف الرفع: سطور بتبدأ بـ 08TP وفيها رقم النقطة والإحداثي والمنسوب. ' +
          'لو الملف ده من Civil 3D، صدّره LandXML واستورده من هنا.',
      };
    }
    const built = designSurfaceFromPoints(file.name || 'سطح التشطيب', parsed.points);
    if (!built.surface) return { error: built.error };
    const notes = [
      built.duplicates ? `${fmt(built.duplicates, 0)} نقطة مكررة على نفس الإحداثي اتحسبت مرة واحدة` : '',
      built.maxZ - built.minZ < 1e-9 ? `كل المناسيب في الملف ${fmt(built.minZ, 3)} م — يعني منسوب واحد، ونفس نتيجة الخانة اليدوية` : '',
    ].filter(Boolean);
    return { surface: built.surface, note: notes.join(' · ') };
  }

  // What the imported surface covers against the ground survey: said out loud,
  // because a design file that stops short of the site leaves real work outside
  // the number, and the person has to know that instead of seeing a total.
  function surfaceCoverage(surface: any): string {
    const points = (surface && Array.isArray(surface.points) ? surface.points : []) as Array<{ e: number; n: number; z: number }>;
    if (!points.length) return '';
    let minE = Infinity; let maxE = -Infinity; let minN = Infinity; let maxN = -Infinity; let minZ = Infinity; let maxZ = -Infinity;
    for (const point of points) {
      if (point.e < minE) minE = point.e;
      if (point.e > maxE) maxE = point.e;
      if (point.n < minN) minN = point.n;
      if (point.n > maxN) maxN = point.n;
      if (point.z < minZ) minZ = point.z;
      if (point.z > maxZ) maxZ = point.z;
    }
    const parts = [`المناسيب من ${fmt(minZ, 3)} لـ ${fmt(maxZ, 3)} م`];
    const bounds = g.bounds;
    if (bounds) {
      const shortE = minE > bounds.minE + 0.01 || maxE < bounds.maxE - 0.01;
      const shortN = minN > bounds.minN + 0.01 || maxN < bounds.maxN - 0.01;
      if (shortE || shortN) {
        parts.push(
          `الملف بيغطي من ${fmt(minE, 0)} لـ ${fmt(maxE, 0)} شرق ومن ${fmt(minN, 0)} لـ ${fmt(maxN, 0)} شمال، والرفع من ${fmt(bounds.minE, 0)} لـ ${fmt(bounds.maxE, 0)} شرق ومن ${fmt(bounds.minN, 0)} لـ ${fmt(bounds.maxN, 0)} شمال — الجزء اللي بره السطح مش هيتحسب وهيبان رمادي على الرسم`,
        );
      } else {
        parts.push('السطح بيغطي امتداد الرفع كله');
      }
    }
    return parts.join(' · ');
  }

  async function importDesignLevels(file: File | null) {
    if (!file) return;
    setMessage('بقرا ملف منسوب التشطيب…');
    try {
      const read = await readDesignSurfaceFile(file);
      if (!read.surface) {
        setMessage(`ملف منسوب التشطيب: ${read.error}`);
        return;
      }
      onChange({ designSurface: read.surface });
      const count = (read.surface.points || []).length;
      const faces = (read.surface.faces || []).length;
      setMessage(
        `سطح التشطيب «${read.surface.name}»: ${fmt(count, 0)} نقطة · ${fmt(faces, 0)} مثلث · ${surfaceCoverage(read.surface)}.` +
          (read.note ? ` (${read.note})` : '') +
          ' الحساب بقى بين سطح الأرض وسطح التشطيب، والمنسوب المكتوب تحت مش مستخدم.',
      );
    } catch (error) {
      console.error('[SDR] design levels read failed', error);
      setMessage('مش قادر أقرا ملف منسوب التشطيب ده من المتصفح. جرّب تنزّله على الجهاز تاني، أو صدّره SDR33 نصي.');
    }
  }

  async function importDesignSurface(file: File | null) {
    if (!file) return;
    try {
      const read = await readDesignSurfaceFile(file);
      if (!read.surface) {
        setMessage(`سطح تصميم المنطقة: ${read.error}`);
        return;
      }
      patchRegion({ designSurface: read.surface });
      setMessage(
        `سطح تصميم المنطقة «${read.surface.name}»: ${fmt((read.surface.points || []).length, 0)} نقطة و${fmt((read.surface.faces || []).length, 0)} مثلث. الحساب بقى بين السطحين.`,
      );
    } catch (error) {
      console.error('[SDR] design surface read failed', error);
      setMessage('مش قادر أقرا ملف سطح التصميم. جرّب تصدّره SDR أو LandXML تاني.');
    }
  }

  async function importSurfaceFile(file: File | null) {
    if (!file) return;
    try {
      const text = await readText(file);
      const surface = parseLandXml(text, g.points && g.points.length ? g.points : undefined);
      if (!surface) {
        setMessage('الملف ده مش LandXML فيه سطح TIN. من Civil 3D: اختار السطح، وبعدين Output ← Export LandXML.');
        return;
      }
      onChange({
        survey: surface.points,
        surveyName: file.name || 'LandXML',
        surfaceFaces: surface.faces,
        surfaceName: surface.name,
        boundary: surface.boundary,
        boundaryName: surface.boundary.length ? `${surface.name} (LandXML)` : '',
        surveyControl: [],
      });
      setMessage(
        `سطح «${surface.name}»: ${fmt(surface.points.length, 0)} نقطة و${fmt(surface.faces.length, 0)} مثلث` +
          `${surface.boundary.length ? ` · حدود الموقع ${fmt(surface.boundary.length, 0)} نقطة` : ' · الملف مافيهوش حدود، فالحساب على امتداد السطح'}` +
          `. الإحداثيات اتقرأت ${surface.order === 'NEZ' ? 'شمال ثم شرق' : 'شرق ثم شمال'}.`,
      );
    } catch (error) {
      console.error('[SDR] landxml read failed', error);
      setMessage('مش قادر أقرا ملف الـ LandXML ده. جرّب تصدّره من Civil 3D تاني.');
    }
  }

  return (
    <div className="hz-survey">
      <span className="hz-label">الرفع المساحي (SDR)</span>
      <div className="hz-survey-import">
        <label className="hz-file-btn">
          استورد ملف SDR
          <input
            type="file"
            onClick={() => { pendingPick.current = true; }}
            onChange={(event) => {
              const picked = event.target.files && event.target.files[0] ? event.target.files[0] : null;
              void importFile(picked);
              // clearing the value lets the same file be picked again; the File
              // object above is already held, so the read is not affected
              window.setTimeout(() => { event.target.value = ''; }, 0);
            }}
          />
        </label>
        <label className="hz-file-btn">
          استورد LandXML
          <input
            type="file"
            onChange={(event) => {
              const picked = event.target.files && event.target.files[0] ? event.target.files[0] : null;
              void importSurfaceFile(picked);
              window.setTimeout(() => { event.target.value = ''; }, 0);
            }}
          />
        </label>
        {g.points.length > 0 && (
          <button type="button" className="hz-account-out" onClick={() => { onChange({ survey: [], surveyName: '', design: '', boundary: [], boundaryName: '' }); setMessage(''); }}>
            امسح الرفع
          </button>
        )}
        {value.surveyName && <span className="hz-hint hz-survey-name" dir="ltr">{value.surveyName}</span>}
      </div>
      {message && <p className="hz-copymsg" role="status">{message}</p>}

      <details className="hz-survey-paste">
        <summary>الصق محتوى الملف</summary>
        <textarea
          className="hz-text"
          rows={6}
          dir="ltr"
          value={pasted}
          onChange={(event) => setPasted(event.target.value)}
          placeholder={'00NMSDR33 ...\n08TP   1  683155.546  805485.025  2.038'}
        />
        <button type="button" className="hz-projects-btn" onClick={() => importText(pasted)}>اقرأ النص</button>
        <span className="hz-hint">
          لو نافذة اختيار الملف مش بتفتح على الموبايل: افتح ملف SDR بأي برنامج نصوص، انسخ الكلام كله، والصقه هنا.
        </span>
      </details>

      {g.survey && g.bounds && (
        <>
          <div className="hz-survey-facts">
            <span>النقاط <b>{fmt(g.points.length, 0)}</b></span>
            <span>الامتداد <b dir="ltr">{fmt(g.bounds.maxE - g.bounds.minE, 1)} × {fmt(g.bounds.maxN - g.bounds.minN, 1)}</b> م</span>
            <span>المناسيب <b dir="ltr">{fmt(g.bounds.minZ, 3)} – {fmt(g.bounds.maxZ, 3)}</b> م</span>
            <span>المتوسط <b>{fmt(g.bounds.avgZ, 3)}</b> م</span>
            {(value.surveyControl || []).length > 0 && (
              <span>نقاط تحكم بدون منسوب <b>{fmt((value.surveyControl || []).length, 0)}</b></span>
            )}
            {(value.surfaceFaces || []).length > 0 && (
              <span>مثلثات السطح <b>{fmt((value.surfaceFaces || []).length, 0)}</b></span>
            )}
          </div>
          {(value.surveyControl || []).length > 0 && (
            <p className="hz-hint" dir="auto">
              نقاط منسوبها 0.000 ({(value.surveyControl || []).join('، ')}) اتستبعدت من السطح ومن المتوسط: دي نقاط تحكم من غير منسوب، ولو اتحسبت صفر كانت هتشد الأرض لتحت.
            </p>
          )}

          {/* The finished surface: a second survey file carrying the design
              levels. A street with a fall is not one number, so the design is a
              surface and every cell reads its own level off it. */}
          <div className="hz-design-surface">
            <div className="hz-survey-import">
              <label className="hz-file-btn">
                استورد منسوب التشطيب (SDR)
                <input
                  type="file"
                  onChange={(event) => {
                    const picked = event.target.files && event.target.files[0] ? event.target.files[0] : null;
                    void importDesignLevels(picked);
                    window.setTimeout(() => { event.target.value = ''; }, 0);
                  }}
                />
              </label>
              {value.designSurface && (
                <button
                  type="button"
                  className="hz-account-out"
                  onClick={() => { onChange({ designSurface: null }); setMessage('سطح التشطيب اتشال — الحساب رجع للمنسوب اليدوي.'); }}
                >
                  امسح سطح التشطيب
                </button>
              )}
            </div>
            {value.designSurface ? (
              <p className="hz-hint" dir="auto">
                سطح التشطيب «{value.designSurface.name}»: {fmt((value.designSurface.points || []).length, 0)} نقطة · {fmt((value.designSurface.faces || []).length, 0)} مثلث ·{' '}
                المناسيب من <b dir="ltr">{fmt(g.designMin, 3)}</b> لـ <b dir="ltr">{fmt(g.designMax, 3)}</b> م
                {g.designUncovered > 0
                  ? ` · ${fmt(g.designUncovered, 0)} م² جوّه الموقع برّه سطح التشطيب ومش داخلة في الحساب`
                  : ' · السطح بيغطي الموقع كله'}
              </p>
            ) : (
              <p className="hz-hint">
                لو معاك ملف رفع تاني فيه مناسيب التشطيب (الشارع بميوله)، استورده هنا والحساب يبقى بين السطحين خانة خانة. من غير الملف، المنسوب اللي بتكتبه تحت هو اللي بيحسب.
              </p>
            )}
          </div>

          {/* The level the site is dug to. A survey on its own measures nothing:
              with no level the section shows zeros, so the field sits right
              under the file it belongs to instead of hiding behind «أضف منطقة»
              (which is what made an import look like it stopped). */}
          {outlinedRegions === 0 && (
            <div className="hz-fields hz-survey-controls">
              <label className="hz-field">
                <span className="hz-label">منسوب التصميم (م)</span>
                <span className="hz-design-row">
                  <input
                    className="hz-input hz-section-design"
                    inputMode="decimal"
                    dir="ltr"
                    value={value.design ?? ''}
                    onChange={(event) => onChange({ design: event.target.value })}
                  />
                  <button
                    type="button"
                    className="hz-account-out hz-design-sign"
                    aria-label="اقلب إشارة المنسوب"
                    title="سالب / موجب"
                    onClick={() => onChange({ design: flipSign(value.design) })}
                  >
                    ±
                  </button>
                </span>
              </label>
            </div>
          )}
          {value.designSurface && outlinedRegions === 0 && (
            <p className="hz-hint">سطح التشطيب شغال دلوقتي، والمنسوب المكتوب فوق مش مستخدم. لو مسحت السطح يرجع المنسوب اليدوي.</p>
          )}

          <div className="hz-fields hz-survey-controls">
            <label className="hz-field">
              <span className="hz-label">مقاس الشبكة (م)</span>
              <select className="hz-input" value={value.gridSize || '5'} onChange={(event) => onChange({ gridSize: event.target.value })}>
                {SIZES.map((size) => (
                  <option value={size} key={size}>{size}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="hz-survey-boundary">
            <span className="hz-label">مناطق الموقع</span>
            <div className="hz-regions">
              {regions.map((item, index) => (
                <button
                  type="button"
                  key={item.id || index}
                  className={`hz-region-chip${index === active ? ' is-on' : ''}`}
                  onClick={() => onChange({ activeRegion: index })}
                >
                  {item.name || `منطقة ${index + 1}`}
                  {(g.regions || [])[index] ? ` · ${fmt((g.regions || [])[index].area, 0)} م²` : ''}
                </button>
              ))}
              <button type="button" className="hz-projects-btn" onClick={addRegion}>أضف منطقة</button>
            </div>

            {region && (
              <>
                <div className="hz-fields hz-survey-controls">
                  <label className="hz-field">
                    <span className="hz-label">اسم المنطقة</span>
                    <input className="hz-input hz-region-name" value={region.name || ''} onChange={(event) => patchRegion({ name: event.target.value })} />
                  </label>
                  <label className="hz-field">
                    <span className="hz-label">منسوب التصميم (م)</span>
                    <span className="hz-design-row">
                      <input
                        className="hz-input hz-region-design"
                        inputMode="decimal"
                        dir="ltr"
                        value={region.design ?? ''}
                        onChange={(event) => patchRegion({ design: event.target.value })}
                      />
                      <button
                        type="button"
                        className="hz-account-out hz-design-sign"
                        aria-label="اقلب إشارة المنسوب"
                        title="سالب / موجب"
                        onClick={() => patchRegion({ design: flipSign(region.design) })}
                      >
                        ±
                      </button>
                    </span>
                  </label>
                </div>
                <p className="hz-hint">لو الكيبورد مافيهوش علامة سالب، اكتب 3 وبعدين اضغط ± يبقى ‎-3.</p>
                {String(region.design ?? '').trim() !== '' && !Number.isFinite(parseNum(region.design)) && (
                  <p className="hz-survey-warn" role="alert">
                    المنسوب «{String(region.design)}» مش رقم مقروء، فمفيش حساب عليه. اكتبه أرقام بس، أو اكتب 3 واضغط ±.
                  </p>
                )}
                {String(region.design ?? '').trim() === '' && (
                  <p className="hz-hint">منسوب التصميم غير محدد — مفيش حفر ولا ردم لحد ما تكتبه.</p>
                )}

                <div className="hz-survey-import">
                  <label className="hz-file-btn">
                    استورد حدود DXF
                    <input
                      type="file"
                      onChange={(event) => {
                        const picked = event.target.files && event.target.files[0] ? event.target.files[0] : null;
                        void importBoundaryFile(picked);
                        window.setTimeout(() => { event.target.value = ''; }, 0);
                      }}
                    />
                  </label>
                  <label className="hz-file-btn">
                    استورد سطح التصميم
                    <input
                      type="file"
                      onChange={(event) => {
                        const picked = event.target.files && event.target.files[0] ? event.target.files[0] : null;
                        void importDesignSurface(picked);
                        window.setTimeout(() => { event.target.value = ''; }, 0);
                      }}
                    />
                  </label>
                  {(() => {
            const result = (g.regions || [])[active];
            if (!result || !(result.cut > 0 || result.fill > 0)) return null;
            const over = result.checkDiff > 0.5;
            return (
              <p className={over ? 'hz-survey-warn' : 'hz-hint'} role={over ? 'status' : undefined}>
                مراجعة الرقم: الحساب الدقيق <b dir="ltr">{fmt(result.cut, 2)}</b> م³ · العينة على شبكة ١ م{' '}
                <b dir="ltr">{fmt(result.checkCut, 2)}</b> م³ · الفرق <b dir="ltr">{result.checkDiff.toFixed(2)}%</b>
                {over ? ' — الرقم محتاج مراجعة' : ''}
              </p>
            );
          })()}

          {region && region.designSurface && (
                    <button type="button" className="hz-account-out" onClick={() => patchRegion({ designSurface: null })}>
                      امسح سطح التصميم
                    </button>
                  )}
                  {regionPoints.length > 0 && (
                    <button type="button" className="hz-account-out" onClick={() => patchRegion({ points: [] })}>
                      امسح حدود المنطقة
                    </button>
                  )}
                  {regions.length > 1 && (
                    <button
                      type="button"
                      className="hz-account-out"
                      onClick={() => {
                        const next = regions.filter((_, index) => index !== active);
                        onChange({ regions: next, activeRegion: Math.max(0, active - 1) });
                      }}
                    >
                      امسح المنطقة
                    </button>
                  )}
                </div>

                <div className="hz-fields">
                  <label className="hz-field">
                    <span className="hz-label">إحداثي ١ (شرق)</span>
                    <input className="hz-input hz-corner-e" inputMode="decimal" dir="ltr" value={cornerE} onChange={(event) => setCornerE(event.target.value)} placeholder="682520" />
                  </label>
                  <label className="hz-field">
                    <span className="hz-label">إحداثي ٢ (شمال)</span>
                    <input className="hz-input hz-corner-n" inputMode="decimal" dir="ltr" value={cornerN} onChange={(event) => setCornerN(event.target.value)} placeholder="805010" />
                  </label>
                  <button
                    type="button"
                    className="hz-projects-btn"
                    onClick={() => {
                      const e = Number(cornerE);
                      const n = Number(cornerN);
                      if (!Number.isFinite(e) || !Number.isFinite(n)) return;
                      patchRegion({ points: regionPoints.concat([{ e, n }]) });
                      setCornerE('');
                      setCornerN('');
                    }}
                  >
                    أضف ركن
                  </button>
                </div>

                <details className="hz-survey-paste">
                  <summary>الصق نقاط الحدود</summary>
                  <textarea
                    className="hz-text"
                    rows={5}
                    dir="ltr"
                    value={boundaryText}
                    onChange={(event) => setBoundaryText(event.target.value)}
                    placeholder={'682520 805010\n682700 805010\n682700 805240\n682520 805240'}
                  />
                  <button type="button" className="hz-projects-btn" onClick={() => applyBoundary(parseBoundaryText(boundaryText), 'النقاط الملصوقة')}>اقرأ الحدود</button>
                  <span className="hz-hint">كل سطر: الإحداثي الأول وبعده الثاني، بينهم مسافة أو فاصلة. الترتيب هو ترتيب الدورة حول الموقع.</span>
                </details>

                {regionPoints.length > 0 && (
                  <p className="hz-hint">
                    حدود المنطقة: <b>{fmt(regionPoints.length, 0)}</b> نقطة · مساحة الحدود <b>{fmt(boundaryArea(regionPoints), 0)}</b> م²
                  </p>
                )}
              </>
            )}
          </div>

          {designMissing ? (
            <p className="hz-survey-warn" role="status">
              منسوب التصميم غير محدد: مفيش حفر ولا ردم يتحسبوا. اكتب منسوب المنطقة، أو استورد ملف منسوب التشطيب فوق لو الشارع فيه ميول، أو اكتب منسوب القسم لو الموقع كله على منسوب واحد.
            </p>
          ) : (
            <div className="hz-grid-out hz-survey-out">
              <span>المساحة <b>{fmt(g.area, 0)}</b> م²</span>
              <span>حفر <b>{fmt(g.cut, 2)}</b> م³</span>
              <span>ردم <b>{fmt(g.fill, 2)}</b> م³</span>
              <span>{g.net >= 0 ? 'حفر صافي' : 'ردم صافي'} <b>{fmt(Math.abs(g.net), 2)}</b> م³</span>
            </div>
          )}

          {region && region.designSurface && (
            <p className="hz-hint">
              المقارنة بسطح التصميم «{region.designSurface.name}» · {fmt((region.designSurface.faces || []).length, 0)} مثلث
              {(g.regions || [])[active] && (g.regions || [])[active].uncovered > 0
                ? ` · ${fmt((g.regions || [])[active].uncovered, 0)} م² من المنطقة برّه سطح التصميم ومش داخلة في الحساب`
                : ' · سطح التصميم بيغطي المنطقة كلها'}
            </p>
          )}

          {g.bounded ? (
            <p className="hz-hint">
              الحساب بطريقة TIN: سطح مثلثات من النقاط مقصوص على حدود الموقع، والحجم بينه وبين منسوب التصميم — أو بينه وبين سطح التشطيب لو استوردت ملفه — نفس طريقة Civil 3D.
            </p>
          ) : (
            <p className="hz-survey-warn" role="status">
              مافيش حدود موقع محددة: الأرقام دي على امتداد نقاط الرفع، مش على حدود الموقع. لو الرفع فيه نقاط برّه الأرض،
              استورد حدود الموقع (DXF) أو الصق نقاطها فوق، والأرقام هتتقص على الأرض بس.
            </p>
          )}

          <details className="hz-survey-ref">
            <summary>أرقام المرجع من Civil 3D (اختياري)</summary>
            <div className="hz-fields">
              <label className="hz-field">
                <span className="hz-label">المساحة (م²)</span>
                <input className="hz-input hz-ref-area" inputMode="decimal" dir="ltr"
                value={(region && region.refArea) ?? ''} onChange={(event) => patchRegion({ refArea: event.target.value })} placeholder="7473.09" />
              </label>
              <label className="hz-field">
                <span className="hz-label">الحفر (م³)</span>
                <input className="hz-input hz-ref-cut" inputMode="decimal" dir="ltr"
                value={(region && region.refCut) ?? ''} onChange={(event) => patchRegion({ refCut: event.target.value })} placeholder="66970.10" />
              </label>
              <label className="hz-field">
                <span className="hz-label">الردم (م³)</span>
                <input className="hz-input hz-ref-fill" inputMode="decimal" dir="ltr"
                value={(region && region.refFill) ?? ''} onChange={(event) => patchRegion({ refFill: event.target.value })} placeholder="0" />
              </label>
            </div>
            {(() => {
              const ours = (g.regions || [])[active] || { area: g.area, cut: g.cut, fill: g.fill };
              const rows = [
                { label: 'المساحة', ours: ours.area, theirs: Number(region && region.refArea) },
                { label: 'الحفر', ours: ours.cut, theirs: Number(region && region.refCut) },
                { label: 'الردم', ours: ours.fill, theirs: Number(region && region.refFill) },
              ].filter((row) => Number.isFinite(row.theirs) && row.theirs !== 0);
              if (!rows.length) return <p className="hz-hint">اكتب أرقام المرجع وهنقارنها بأرقامنا ونقول الفرق في المية.</p>;
              return (
                <div className="hz-survey-out">
                  {rows.map((row) => {
                    const percent = ((row.ours - row.theirs) / row.theirs) * 100;
                    const near = Math.abs(percent) <= 1;
                    return (
                      <span key={row.label}>
                        {row.label}: عندنا <b>{fmt(row.ours, 2)}</b> · المرجع <b dir="ltr">{fmt(row.theirs, 2)}</b> · الفرق{' '}
                        <b dir="ltr" style={{ color: near ? '#0f6b5f' : '#a33b3b' }}>
                          {percent >= 0 ? '+' : ''}{percent.toFixed(2)}%
                        </b>
                      </span>
                    );
                  })}
                </div>
              );
            })()}
          </details>

          <p className="hz-hint">
            تقدير بالشبكة (تقريبي للمراجعة): الخلايا <b>{fmt(g.cells, 0)}</b> من <b>{fmt(g.cells + g.cellsOutside, 0)}</b> ·
            المساحة <b>{fmt(g.gridArea, 0)}</b> م² · حفر <b>{fmt(g.gridCut, 2)}</b> م³ · ردم <b>{fmt(g.gridFill, 2)}</b> م³.
          </p>

          {grid && plan && (
            <div className="hz-plan-wrap">
              <div className="hz-survey-actions">
                <button type="button" className="hz-projects-btn" onClick={() => setBoundaryEdit((open) => !open)}>
                  {boundaryEdit ? 'خلصت الرسم' : 'ارسم حدود الموقع'}
                </button>
                {boundaryEdit && (
                  <button
                    type="button"
                    className="hz-account-out"
                    onClick={() => {
                      patchRegion({ points: regionPoints.slice(0, -1) });
                    }}
                  >
                    امسح آخر نقطة
                  </button>
                )}
                {boundaryEdit && <span className="hz-hint">دوس على الرسم يضيف ركن، واسحب أي ركن يتحرك.</span>}
              </div>
              <svg
                className={`hz-plan${boundaryEdit ? ' is-editing' : ''}`}
                viewBox={`0 0 ${plan.width} ${plan.height}`}
                width={plan.width}
                height={plan.height}
                role="img"
                aria-label="مخطط الشبكة بالحفر والردم"
                onPointerDown={addCorner}
                onPointerMove={moveCorner}
                onPointerUp={() => { dragIndex.current = null; }}
                onPointerLeave={() => { dragIndex.current = null; }}
              >
                {grid.cells.map((cell) => {
                  const x = cell.i * plan.cellPx;
                  const y = (grid.rows - 1 - cell.j) * plan.cellPx;
                  const fillColor = !cell.inside
                    ? '#efe9e1'
                    // inside the site but outside the finished surface: grey, not
                    // a zero, because nobody measured that cell
                    : cell.covered === false
                      ? '#e3d8c9'
                      : cell.cut > 0
                        ? `rgba(196, 90, 44, ${0.12 + 0.5 * (grid.maxCut ? cell.cut / grid.maxCut : 0)})`
                        : cell.fill > 0
                          ? `rgba(52, 96, 150, ${0.12 + 0.5 * (grid.maxFill ? cell.fill / grid.maxFill : 0)})`
                          : '#f7f2ea';
                  // no minus signs in the plan: the colour says which one it is
                  const value = cell.inside && cell.covered !== false ? (cell.cut > 0 ? cell.cut : cell.fill) : null;
                  const isCut = cell.cut > 0;
                  const showNumber = plan.cellPx >= 24;
                  return (
                    <g key={`${cell.i}-${cell.j}`}>
                      <rect x={x} y={y} width={plan.cellPx} height={plan.cellPx} fill={fillColor} stroke="#d9cfc2" strokeWidth={0.5} />
                      {showNumber && value !== null && (
                        <text x={x + plan.cellPx / 2} y={y + plan.cellPx / 2 + 3} textAnchor="middle" direction="ltr" unicodeBidi="bidi-override" fontSize={plan.cellPx * 0.32} fill="#4a3a2c">
                          {Math.abs(value) < 0.05 ? '0' : `${isCut ? '+' : ''}${fmt(value, 1)}`}
                        </text>
                      )}
                      {showNumber && value === null && (
                        <text x={x + plan.cellPx / 2} y={y + plan.cellPx / 2 + 3} textAnchor="middle" fontSize={plan.cellPx * 0.32} fill="#b9a89a">
                          —
                        </text>
                      )}
                    </g>
                  );
                })}
                {boundaryEdit &&
                  regionPoints.map((point, index) => (
                    <circle
                      key={`corner-${index}`}
                      cx={((point.e - grid.originE) / grid.size) * plan.cellPx}
                      cy={(grid.rows - (point.n - grid.originN) / grid.size) * plan.cellPx}
                      r={Math.max(6, plan.cellPx * 0.35)}
                      fill="#7a2f2f"
                      stroke="#fffdf9"
                      strokeWidth={2}
                      style={{ cursor: 'grab' }}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        dragIndex.current = index;
                      }}
                    />
                  ))}
                {regions.map((item, index) =>
                  Array.isArray(item.points) && item.points.length >= 3 ? (
                    <polygon
                      key={`region-${item.id || index}`}
                      points={item.points
                        .map((point: any) => `${(((point.e - grid.originE) / grid.size) * plan.cellPx).toFixed(1)},${((grid.rows - (point.n - grid.originN) / grid.size) * plan.cellPx).toFixed(1)}`)
                        .join(' ')}
                      fill="none"
                      stroke={index === active ? '#7a2f2f' : '#9a7b5f'}
                      strokeWidth={Math.max(1.4, plan.cellPx * 0.09)}
                      strokeDasharray={index === active ? undefined : '5 3'}
                      strokeLinejoin="round"
                    />
                  ) : null,
                )}
              </svg>
              <p className="hz-hint">
                البرتقالي حفر والأزرق ردم، والرقم كمية الخانة بالمتر المكعب. الخانات الرمادية الفاتحة برّه حدود الرفع،
                والرمادي الغامق جوّه الموقع بس برّه سطح التشطيب ومش داخل في الحساب.
                كل خانة {fmt(g.size, 0)} × {fmt(g.size, 0)} م = {fmt(g.size * g.size, 0)} م².
              </p>
            </div>
          )}

          <details className="hz-survey-table">
            <summary>جدول الخانات ({fmt(g.cells + g.cellsOutside, 0)})</summary>
            <div className="hz-survey-scroll">
              <table dir="ltr">
                <thead>
                  <tr>
                    <th>E</th>
                    <th>N</th>
                    <th>ground</th>
                    <th>design</th>
                    <th>cut m³</th>
                    <th>fill m³</th>
                  </tr>
                </thead>
                <tbody>
                  {grid.cells.map((cell) => (
                    <tr key={`${cell.i}-${cell.j}`} className={cell.inside ? (cell.covered === false ? 'is-uncovered' : undefined) : 'is-out'}>
                      <td>{fmt(cell.e, 2)}</td>
                      <td>{fmt(cell.n, 2)}</td>
                      <td>{cell.ground === null ? '—' : fmt(cell.ground, 3)}</td>
                      <td>{cell.design === null || cell.design === undefined ? '—' : fmt(cell.design, 3)}</td>
                      <td>{cell.cut > 0 ? fmt(cell.cut, 2) : ''}</td>
                      <td>{cell.fill > 0 ? fmt(cell.fill, 2) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
