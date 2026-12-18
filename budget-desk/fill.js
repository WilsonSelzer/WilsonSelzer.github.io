// Writes into her own Excel file. An .xlsx is a zip of small text files. This opens it, adds cells and tabs, and closes it again.
// Everything it doesn't touch stays exactly as it was: formatting, formulas, charts, pictures and macros.
(function (root) {
  'use strict';
  const dec = new TextDecoder(), enc = new TextEncoder(), NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', RN = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const table = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const pipe = async (b, s) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());

  function unzip(buf) {
    const b = new Uint8Array(buf), v = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw Error("This isn't an .xlsx file.");
    const n = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true); const m = new Map();
    for (let i = 0; i < n; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw Error("I couldn't open this file to fill it in.");
      const method = v.getUint16(p + 10, true), c = v.getUint32(p + 16, true), cs = v.getUint32(p + 20, true), us = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true), name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true); m.set(name, { method, crc: c, us, raw: b.subarray(s, s + cs) }); p += 46 + nl + xl + cl;
    }
    return m;
  }
  const bytes = async x => (x.method === 0 ? x.raw : pipe(x.raw, new DecompressionStream('deflate-raw')));
  const read = async (z, n) => (z.has(n) ? dec.decode(await bytes(z.get(n))) : null);
  async function put(z, n, t) { const u = typeof t === 'string' ? enc.encode(t) : t; z.set(n, { method: 8, crc: crc(u), us: u.length, raw: await pipe(u, new CompressionStream('deflate-raw')) }); }
  function zip(z) {
    const parts = [], dir = []; let at = 0;
    z.forEach((x, n) => { const nm = enc.encode(n), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(8, x.method, true); h.setUint16(12, 0x21, true); h.setUint32(14, x.crc, true); h.setUint32(18, x.raw.length, true); h.setUint32(22, x.us, true); h.setUint16(26, nm.length, true);
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(10, x.method, true); c.setUint16(14, 0x21, true); c.setUint32(16, x.crc, true); c.setUint32(20, x.raw.length, true); c.setUint32(24, x.us, true); c.setUint16(28, nm.length, true); c.setUint32(42, at, true);
      parts.push(new Uint8Array(h.buffer), nm, x.raw); dir.push(new Uint8Array(c.buffer), nm); at += 30 + nm.length + x.raw.length; });
    const size = dir.reduce((p, d) => p + d.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, z.size, true); e.setUint16(10, z.size, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
    return new Blob([...parts, ...dir, new Uint8Array(e.buffer)]);
  }

  const xml = t => { const d = new DOMParser().parseFromString(t, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw Error("I couldn't open this file to fill it in."); return d; };
  const str = d => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + new XMLSerializer().serializeToString(d.documentElement);
  const kids = (n, t) => [...n.childNodes].filter(x => x.localName === t), kid = (n, t) => kids(n, t)[0], el = (n, t, a) => { const x = n.ownerDocument.createElementNS(n.namespaceURI, n.prefix ? n.prefix + ':' + t : t); for (const k in a || {}) x.setAttribute(k, a[k]); return x; };
  const letter = n => { let t = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) t = String.fromCharCode(65 + (n - 1) % 26) + t; return t; }, colOf = a => { let c = 0; for (const ch of a.match(/^[A-Z]+/i)[0].toUpperCase()) c = c * 26 + ch.charCodeAt(0) - 64; return c; };
  const q = n => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(n) && !/^[A-Z]{1,3}\d+$/i.test(n) ? n : "'" + n.replace(/'/g, "''") + "'");

  // formats this adds to the file: a shaded heading, dollars, percents and wrapped text, in the file's own font
  async function styles(z, path) {
    const d = xml(await read(z, path)), R = d.documentElement; let nf = kid(R, 'numFmts'); const fonts = kid(R, 'fonts'), fills = kid(R, 'fills'), xfs = kid(R, 'cellXfs');
    if (!nf) { nf = el(R, 'numFmts', { count: 0 }); R.insertBefore(nf, R.firstChild); }
    const bump = n => n.setAttribute('count', n.children.length), ids = [...nf.children].map(x => +x.getAttribute('numFmtId')), id = Math.max(190, ...ids) + 1;
    nf.append(el(nf, 'numFmt', { numFmtId: id, formatCode: '#,##0;(#,##0);"-"' }), el(nf, 'numFmt', { numFmtId: id + 1, formatCode: '0.0%;(0.0%);"-"' })); bump(nf);
    const f0 = kid(fonts, 'font').cloneNode(true); kids(f0, 'b').forEach(x => x.remove()); const b = f0.cloneNode(true); b.insertBefore(el(b, 'b'), b.firstChild); fonts.append(f0, b); bump(fonts); const F = fonts.children.length - 2;
    const fl = el(fills, 'fill'), pf = el(fl, 'patternFill', { patternType: 'solid' }); pf.append(el(pf, 'fgColor', { rgb: 'FFFFF4D6' }), el(pf, 'bgColor', { indexed: 64 })); fl.append(pf); fills.append(fl); bump(fills); const L = fills.children.length - 1, n0 = xfs.children.length;
    const add = (num, font, fill, al) => { const x = el(xfs, 'xf', { numFmtId: num, fontId: font, fillId: fill, borderId: 0, xfId: 0, applyNumberFormat: 1, applyFont: 1, applyFill: 1, applyAlignment: 1 }); x.append(el(x, 'alignment', al)); xfs.append(x); };
    add(0, F + 1, L, { wrapText: 1, vertical: 'center', horizontal: 'center' }); add(id, F, 0, {}); add(id + 1, F, 0, {}); add(0, F, 0, { wrapText: 1, vertical: 'top' }); add(id, F + 1, 0, {}); add(id + 1, F + 1, 0, {}); add(0, F + 1, 0, { vertical: 'top' }); add(id, F, 0, { vertical: 'top' }); add(id + 1, F, 0, { vertical: 'top' }); add(0, F, 0, { horizontal: 'left', indent: 1 }); add(0, F + 1, L, { vertical: 'center', horizontal: 'left', indent: 1 }); bump(xfs);
    await put(z, path, str(d)); return { head: n0, money: n0 + 1, pct: n0 + 2, text: n0 + 3, moneyB: n0 + 4, pctB: n0 + 5, bold: n0 + 6, moneyT: n0 + 7, pctT: n0 + 8, line: n0 + 9, headL: n0 + 10 };
  }
  function cell(row, ref, c, S) {
    const x = el(row, 'c', { r: ref }); if (c.s) x.setAttribute('s', S[c.s]); if (c.f != null) { const f = el(x, 'f'); f.textContent = c.f; x.append(f); }
    if (typeof c.v === 'string') { if (c.f != null) { x.setAttribute('t', 'str'); const v = el(x, 'v'); v.textContent = c.v; x.append(v); } else { x.setAttribute('t', 'inlineStr'); const i = el(x, 'is'), t = el(i, 't'); t.textContent = c.v; t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); i.append(t); x.append(i); } }
    else if (c.v != null && isFinite(c.v)) { const v = el(x, 'v'); v.textContent = String(c.v); x.append(v); } return x;
  }

  /* jobs: {sheets: {tab name: {cells: [{r, c, v, f, s}], widths: {col: width}, right: first free column is asked for through free()}}, tabs: [{name, rows: [[cell, ...]], widths: [..], freeze: n}]}
     make(free) gets a function that gives the last used column of a tab, and returns the jobs. */
  async function fill(buf, make) {
    const z = unzip(buf), wbp = [...z.keys()].find(k => /(^|\/)workbook\.xml$/.test(k)); if (!wbp || !root.DecompressionStream) throw Error("I couldn't open this file to fill it in.");
    const dir = wbp.replace(/[^/]*$/, ''), relp = dir + '_rels/workbook.xml.rels', wb = xml(await read(z, wbp)), rel = xml(await read(z, relp)), full = t => (t[0] === '/' ? t.slice(1) : dir + t).replace(/[^/]+\/\.\.\//g, '');
    const target = {}; [...rel.documentElement.children].forEach(r => { target[r.getAttribute('Id')] = { t: full(r.getAttribute('Target')), type: r.getAttribute('Type') }; });
    const list = kid(wb.documentElement, 'sheets'), tabs = {}; [...list.children].forEach(s => { const r = target[s.getAttributeNS(RN, 'id') || s.getAttribute('r:id')]; if (r) tabs[s.getAttribute('name')] = r.t; });
    const docs = {}; for (const n in tabs) if (/worksheets\//.test(tabs[n])) docs[n] = null;
    const open = async n => { if (docs[n] === null) docs[n] = xml(await read(z, tabs[n])); return docs[n]; };
    const used = async n => { const d = await open(n); let m = 0; kids(kid(d.documentElement, 'sheetData'), 'row').forEach(r => kids(r, 'c').forEach(c => { if (kid(c, 'v') || kid(c, 'f') || kid(c, 'is')) m = Math.max(m, colOf(c.getAttribute('r') || 'A')); })); return m; };
    const empty = async (n, r, c) => { const row = kids(kid((await open(n)).documentElement, 'sheetData'), 'row').find(x => +x.getAttribute('r') === r), x = row && kids(row, 'c').find(y => y.getAttribute('r') === letter(c) + r); return !x || !(kid(x, 'v') || kid(x, 'f') || kid(x, 'is')); };
    const job = await make({ used, empty, has: n => n in docs, names: Object.keys(tabs) }), sp = (Object.values(target).find(r => /\/styles$/.test(r.type)) || {}).t, S = await styles(z, sp);
    for (const n in job.sheets) {
      const d = await open(n), R = d.documentElement, data = kid(R, 'sheetData'), rows = new Map(kids(data, 'row').map(r => [+r.getAttribute('r'), r])), J = job.sheets[n]; let max = 0;
      J.cells.slice().sort((a, b) => a.r - b.r || a.c - b.c).forEach(c => { let row = rows.get(c.r); if (!row) { row = el(data, 'row', { r: c.r }); const after = [...rows.keys()].filter(k => k > c.r).sort((a, b) => a - b)[0]; data.insertBefore(row, after ? rows.get(after) : null); rows.set(c.r, row); }
        row.removeAttribute('spans'); const ref = letter(c.c) + c.r, old = kids(row, 'c').find(x => x.getAttribute('r') === ref), x = cell(row, ref, c, S); if (old && c.keep) { if (old.getAttribute('s')) x.setAttribute('s', old.getAttribute('s')); else x.removeAttribute('s'); } const next = kids(row, 'c').find(y => colOf(y.getAttribute('r')) > c.c); if (old) old.replaceWith(x); else row.insertBefore(x, next || null); max = Math.max(max, c.c); });
      const dim = kid(R, 'dimension'); if (dim && max) { const a = (dim.getAttribute('ref') || 'A1').split(':'), end = a[1] || a[0], er = Math.max(+end.replace(/\D/g, ''), ...J.cells.map(c => c.r)); dim.setAttribute('ref', a[0] + ':' + letter(Math.max(colOf(end), max)) + er); }
      const W = Object.entries(J.widths || {}).map(([c, w]) => [+c, w]); if (W.length) { // column widths may not overlap, so split any range that covers ours
        let cols = kid(R, 'cols'); if (!cols) { cols = el(R, 'cols'); R.insertBefore(cols, data); } const keep = []; kids(cols, 'col').forEach(x => { const a = +x.getAttribute('min'), b = +x.getAttribute('max'); let from = a; const mine = W.map(w => w[0]).filter(c => c >= a && c <= b).sort((p, o) => p - o); const part = (p, o) => { if (p > o) return; const y = x.cloneNode(true); y.setAttribute('min', p); y.setAttribute('max', o); keep.push(y); }; mine.forEach(c => { part(from, c - 1); from = c + 1; }); part(from, b); x.remove(); });
        W.forEach(([c, w]) => keep.push(el(cols, 'col', { min: c, max: c, width: w, customWidth: 1 }))); keep.sort((a, b) => a.getAttribute('min') - b.getAttribute('min')).forEach(x => cols.append(x)); }
      await put(z, tabs[n], str(d));
    }
    const ct = xml(await read(z, '[Content_Types].xml')), names = new Set(Object.keys(tabs).map(n => n.toLowerCase())); let sid = Math.max(0, ...[...list.children].map(s => +s.getAttribute('sheetId'))), k = 1, rid = 1; const add = [];
    for (const t of job.tabs || []) {
      let name = t.name, i = 2; while (names.has(name.toLowerCase())) name = t.name + ' ' + i++; names.add(name.toLowerCase()); while (z.has(dir + 'worksheets/sheetbd' + k + '.xml')) k++; while (target['rIdbd' + rid]) rid++;
      const d = xml(`<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0" showGridLines="0">${t.freeze ? `<pane ySplit="${t.freeze}" topLeftCell="A${t.freeze + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${t.widths.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData/></worksheet>`), data = kid(d.documentElement, 'sheetData');
      t.rows.forEach((r, a) => { const row = el(data, 'row', { r: a + 1 }); r.forEach((c, b) => { if (c && (c.v != null || c.f != null)) row.append(cell(row, letter(b + 1) + (a + 1), c, S)); }); data.append(row); });
      const file = 'worksheets/sheetbd' + k + '.xml', id = 'rIdbd' + rid; target[id] = { t: file }; await put(z, dir + file, str(d));
      const s = el(list, 'sheet', { name, sheetId: ++sid }); s.setAttributeNS(RN, (wb.documentElement.lookupPrefix(RN) || 'r') + ':id', id); add.push(s);
      rel.documentElement.append(el(rel.documentElement, 'Relationship', { Id: id, Type: RN + '/worksheet', Target: (wbp[0] === '/' ? '' : '') + file })); ct.documentElement.append(el(ct.documentElement, 'Override', { PartName: '/' + dir + file, ContentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml' })); k++; rid++;
    }
    list.append(...add); // after her own tabs, so nothing that points at a tab by position moves
    let calc = kid(wb.documentElement, 'calcPr'); if (!calc) { calc = el(wb.documentElement, 'calcPr'); const before = ['oleSize', 'customWorkbookViews', 'pivotCaches', 'smartTagPr', 'smartTagTypes', 'webPublishing', 'fileRecoveryPr', 'webPublishObjects', 'extLst'].map(t => kid(wb.documentElement, t)).find(Boolean); wb.documentElement.insertBefore(calc, before || null); } calc.setAttribute('fullCalcOnLoad', '1');
    await put(z, wbp, str(wb)); await put(z, relp, str(rel)); await put(z, '[Content_Types].xml', str(ct)); return zip(z);
  }
  // several filled-in files in one download
  async function bundle(files) { const z = new Map(); for (const [n, b] of files) { const u = new Uint8Array(await b.arrayBuffer()); z.set(n, { method: 0, crc: crc(u), us: u.length, raw: u }); } return zip(z); }
  root.Fill = { fill, bundle, letter, colOf, q };
})(window);
