// Reading QuickBooks exports and doing the math. No screen code here, so it can be tested on its own.
(function (root) {
  'use strict';
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const SECTIONS = ['income', 'cogs', 'expense', 'otherIncome', 'otherExpense'];
  const SECNAME = { income: 'Income', cogs: 'Cost of goods sold', expense: 'Expenses', otherIncome: 'Other income', otherExpense: 'Other expenses' };
  const isIncome = s => s === 'income' || s === 'otherIncome';

  // "Jan 2026", "January 26", "Dec 1 - Dec 16, 2026", "Dec 1-16, 2026", or a real date cell
  function parseMonth(v) {
    if (v instanceof Date && !isNaN(v)) return { key: v.getUTCFullYear() * 12 + v.getUTCMonth(), partial: false };
    const s = String(v == null ? '' : v).trim().replace(/\s+/g, ' ');
    let m = s.match(/^([a-z]{3,9})\.?[ ,'-]*(\d{4}|\d{2})$/i);
    if (m) { const i = MON.indexOf(m[1].slice(0, 3).toLowerCase()); if (i >= 0) return { key: (m[2].length === 2 ? 2000 + +m[2] : +m[2]) * 12 + i, partial: false }; }
    m = s.match(/^([a-z]{3,9})\.? (\d{1,2}) ?[-–] ?(?:([a-z]{3,9})\.? )?(\d{1,2}),? (\d{4}|\d{2})$/i);
    if (m) {
      const i = MON.indexOf(m[1].slice(0, 3).toLowerCase()), j = m[3] ? MON.indexOf(m[3].slice(0, 3).toLowerCase()) : i;
      if (i >= 0 && i === j) { const y = m[5].length === 2 ? 2000 + +m[5] : +m[5], last = new Date(Date.UTC(y, i + 1, 0)).getUTCDate(); return { key: y * 12 + i, partial: +m[2] !== 1 || +m[4] !== last }; }
    }
    return null;
  }
  const monthLabel = k => MONTHS[k % 12] + ' ' + Math.floor(k / 12);

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v !== 'string') return null;
    let s = v.trim(); if (!s) return null;
    const neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /-$/.test(s);
    s = s.replace(/[()$,\s-]/g, '');
    return /^\d*\.?\d+$/.test(s) ? (neg ? -1 : 1) * parseFloat(s) : null;
  }

  // QuickBooks Online writes every number as a formula ("=1234.50", "=(B7)+(B8)") and often leaves the answer blank.
  // This works them out: plus, minus, times, divide, brackets, cell references, SUM and ROUND only.
  function makeEval(get) {
    const busy = new Set();
    const ref = a => { const m = a.replace(/\$/g, '').match(/^([A-Z]+)(\d+)$/i); let c = 0; for (const ch of m[1].toUpperCase()) c = c * 26 + ch.charCodeAt(0) - 64; return [+m[2], c]; };
    const cell = (r, c) => { const id = r + ':' + c; if (busy.has(id)) throw Error('loop'); busy.add(id); try { const x = get(r, c); return x && x.f != null ? run(x.f) : (num(x ? x.v : null) || 0); } finally { busy.delete(id); } };
    function run(f) {
      const t = f.replace(/^=/, '').match(/\$?[A-Z]+\$?\d+|[A-Z]+|\d*\.?\d+(?:E[+-]?\d+)?|[-+*/(),:]/gi) || []; let i = 0;
      const eat = x => { if (t[i] !== x) throw Error('formula'); i++; };
      const isRef = x => /^\$?[A-Z]+\$?\d+$/i.test(x || '');
      function args() { const out = []; eat('('); while (t[i] !== ')') { if (isRef(t[i]) && t[i + 1] === ':') { const a = ref(t[i]), b = ref(t[i + 2]); i += 3; for (let r = a[0]; r <= b[0]; r++) for (let c = a[1]; c <= b[1]; c++) out.push(cell(r, c)); } else out.push(expr()); if (t[i] === ',') i++; } eat(')'); return out; }
      function atom() {
        const x = t[i];
        if (x === '-') { i++; return -atom(); } if (x === '+') { i++; return atom(); }
        if (x === '(') { i++; const v = expr(); eat(')'); return v; }
        if (isRef(x)) { i++; const a = ref(x); return cell(a[0], a[1]); }
        if (/^[A-Z]+$/i.test(x || '')) { i++; const a = args(), n = x.toUpperCase(); if (n === 'SUM') return a.reduce((p, q) => p + q, 0); if (n === 'ROUND') { const p = Math.pow(10, a[1] || 0); return Math.round(a[0] * p) / p; } throw Error('formula'); }
        if (x == null || !/^[\d.]/.test(x)) throw Error('formula'); i++; return parseFloat(x);
      }
      function term() { let v = atom(); while (t[i] === '*' || t[i] === '/') { const o = t[i++], b = atom(); v = o === '*' ? v * b : v / b; } return v; }
      function expr() { let v = term(); while (t[i] === '+' || t[i] === '-') { const o = t[i++], b = term(); v = o === '+' ? v + b : v - b; } return v; }
      const v = expr(); if (i !== t.length) throw Error('formula'); return v;
    }
    return run;
  }

  // rows: array of rows, each an array of {v, f}
  function parseGrid(rows, fileName, sheetName) {
    const get = (r, c) => (rows[r - 1] || [])[c - 1], ev = makeEval(get);
    const raw = x => (x ? (x.v instanceof Date ? x.v : x.v) : null);
    let h = -1, cols = [];
    for (let r = 0; r < Math.min(rows.length, 40); r++) {
      const found = (rows[r] || []).map((x, c) => ({ c, m: parseMonth(raw(x)) })).filter(x => x.m);
      if (found.length > cols.length) { cols = found; h = r; }
      if (found.length >= 2) break;
    }
    if (!cols.length) throw Error("I couldn't find month columns in this file. In QuickBooks, run Profit and Loss and show columns by month.");
    if (new Set(cols.map(x => x.m.key)).size !== cols.length) throw Error('Two columns have the same month. If this is a "Budget vs. Actuals" report, export Profit and Loss by month and Budget Overview by month as two files.');
    const first = Math.min(...cols.map(x => x.c));
    const title = rows.slice(0, h).map(r => (r || []).map(x => raw(x)).filter(v => typeof v === 'string' && v.trim()).join(' ')).filter(Boolean);
    const kindText = (title.join(' ') + ' ' + fileName + ' ' + sheetName).toLowerCase();
    const kind = /budget/.test(kindText) ? 'budget' : 'actual';

    let sec = null; const lines = [], stack = [], reported = {}, problems = [];
    for (let r = h + 1; r < rows.length; r++) {
      const row = rows[r] || []; let label = '', col = 0;
      for (let c = 0; c < first; c++) { const v = raw(row[c]); if (v != null && String(v).trim()) { label = String(v); col = c; break; } }
      if (!label) continue;
      const indent = col * 3 + (label.match(/^[\s ]*/)[0].length), name = label.trim().replace(/\s+/g, ' '), low = name.toLowerCase();
      if (/^(accrual|cash) basis|^\w+day,? \w+/.test(low)) continue;
      const vals = cols.map(x => { const q = row[x.c]; if (!q) return null; if (q.f != null) { try { return ev(q.f); } catch (e) { const n = num(q.v); if (n == null) problems.push(name); return n; } } return num(q.v); });
      const has = vals.some(v => v != null);
      if (/^(ordinary )?income(\/expenses?)?$|^revenues?$|^sales$/.test(low) && !has) { if (!/\//.test(low)) sec = 'income'; stack.length = 0; continue; }
      if (/^cost of (goods sold|sales)$|^cogs$/.test(low) && !has) { sec = 'cogs'; stack.length = 0; continue; }
      if (/^expenses?$/.test(low) && !has) { sec = 'expense'; stack.length = 0; continue; }
      if (/^other income$/.test(low) && !has) { sec = 'otherIncome'; stack.length = 0; continue; }
      if (/^other expenses?$/.test(low) && !has) { sec = 'otherExpense'; stack.length = 0; continue; }
      if (/^other income\/expenses?$/.test(low)) continue;
      if (/^net income$|^net earnings$/.test(low)) { reported.net = vals; continue; }
      if (/^(gross profit|net (ordinary|operating) income|net other income)$/.test(low)) continue;
      if (/^total\b/.test(low)) { if (/^total (for )?(income|revenues?)$/.test(low)) reported.income = vals; if (/^total (for )?expenses?$/.test(low)) reported.expense = vals; continue; }
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      const path = stack.map(x => x.name).concat(name);
      stack.push({ indent, name });
      if (!has) continue;
      if (!sec) sec = 'income';
      const months = {}; cols.forEach((x, i) => { if (vals[i] != null) months[x.m.key] = vals[i]; });
      lines.push({ key: sec + '|' + path.join(' > '), name, path, section: sec, months });
    }
    if (!lines.length) throw Error("I found the months but no account lines. Make sure it's a Profit and Loss or Budget Overview report.");
    const keys = cols.map(x => x.m.key), partial = cols.filter(x => x.m.partial).map(x => x.m.key);
    const mine = k => lines.reduce((a, l) => a + (isIncome(l.section) ? 1 : -1) * (l.months[k] || 0), 0);
    let check = { ok: null, off: 0, month: null };
    if (reported.net && reported.net.some(v => v != null)) { check = { ok: true, off: 0, month: null }; keys.forEach((k, i) => { const d = Math.abs(mine(k) - (reported.net[i] || 0)); if (d > 1) { check.ok = false; if (d > Math.abs(check.off)) { check.off = d; check.month = k; } } }); }
    return { kind, entity: entityName(fileName), company: title[0] || '', file: fileName, lines, months: keys, partial, check, problems: [...new Set(problems)] };
  }
  function entityName(f) {
    const s = f.replace(/\.[a-z0-9]+$/i, '').replace(/profit ?(and|&) ?loss|p ?& ?l|\bpnl\b|budget( overview)?|actuals?|by month|monthly|quickbooks|export|report|copy of|fy ?\d{2,4}|\b20\d\d\b|\(\d+\)/gi, ' ').replace(/[_\-–,+&.]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s || 'Company';
  }
  function parseCSV(text) {
    const rows = []; let row = [], cur = '', q = false; text = text.replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (c !== '\r') cur += c;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows.map(r => r.map(v => (/^=/.test(v) ? { f: v } : { v })));
  }

  // Add files together: every account once, months summed
  function combine(files) {
    const m = new Map(), months = new Set(), partial = new Set();
    files.forEach(f => { f.months.forEach(k => months.add(k)); f.partial.forEach(k => partial.add(k)); f.lines.forEach(l => { let x = m.get(l.key); if (!x) m.set(l.key, x = { key: l.key, name: l.name, path: l.path, section: l.section, months: {} }); for (const k in l.months) x.months[k] = (x.months[k] || 0) + l.months[k]; }); });
    return { lines: [...m.values()], months: [...months].sort((a, b) => a - b), partial: [...partial] };
  }

  /* The whole model for one view.
     opt: {year, through (last month index 0-11), method: 'avg3'|'budget'|'lastyear', growth: {income, cost}, adj: {key: pct}, next: {income, payroll, other}, nextAdj: {key: pct}} */
  function model(actual, budget, opt) {
    const y = opt.year * 12, all = new Map();
    [actual, budget].forEach((s, w) => s.lines.forEach(l => { let x = all.get(l.key); if (!x) all.set(l.key, x = { key: l.key, name: l.name, path: l.path, section: l.section, a: {}, b: {} }); x[w ? 'b' : 'a'] = l.months; }));
    const T = opt.through, lines = [...all.values()].map(x => {
      const act = [], bud = [], fc = [];
      for (let i = 0; i < 12; i++) { act.push(x.a[y + i] || 0); bud.push(x.b[y + i] || 0); }
      const from = Math.max(0, T - 2), avg = T < 0 ? 0 : act.slice(from, T + 1).reduce((p, q) => p + q, 0) / (T + 1 - from);
      const pct = opt.adj[x.key] != null ? opt.adj[x.key] : isIncome(x.section) ? opt.growth.income : opt.growth.cost;
      for (let i = 0; i < 12; i++) fc.push(i <= T ? act[i] : (opt.method === 'budget' ? bud[i] : opt.method === 'lastyear' ? (x.a[y - 12 + i] || 0) : avg) * (1 + pct / 100));
      const outlook = fc.reduce((p, q) => p + q, 0);
      const pay = /payroll|wage|salar|staff|benefit|teacher/i.test(x.path.join(' '));
      const npct = opt.nextAdj[x.key] != null ? opt.nextAdj[x.key] : isIncome(x.section) ? opt.next.income : pay ? opt.next.payroll : opt.next.other;
      return { key: x.key, name: x.name, path: x.path, section: x.section, act, bud, fc, pct, outlook, budgetYear: bud.reduce((p, q) => p + q, 0), npct, next: fc.map(v => v * (1 + npct / 100)), nextYear: outlook * (1 + npct / 100), sign: isIncome(x.section) ? 1 : -1 };
    }).filter(l => [...l.act, ...l.bud, ...l.fc].some(v => Math.abs(v) > 0.004));
    lines.sort((p, q) => SECTIONS.indexOf(p.section) - SECTIONS.indexOf(q.section));
    return { lines, through: T };
  }
  // good = helps profit. dollars over (or under) budget, and whether it needs a look
  function variance(l, i0, i1, lim) {
    let a = 0, b = 0; for (let i = i0; i <= i1; i++) { a += l.act[i]; b += l.bud[i]; }
    const d = a - b, p = b ? d / Math.abs(b) : null, good = d * l.sign >= 0;
    return { a, b, d, p, good, flag: Math.abs(d) >= lim.usd && (p == null || Math.abs(p) >= lim.pct / 100) };
  }
  const sum = (lines, f) => lines.reduce((p, l) => p + f(l), 0);
  const api = { MONTHS, SECTIONS, SECNAME, isIncome, parseMonth, monthLabel, parseGrid, parseCSV, combine, model, variance, sum, entityName, num };
  if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(typeof window !== 'undefined' ? window : globalThis);
