// Reading QuickBooks exports and doing the math. No screen code here, so it can be tested on its own.
(function (root) {
  'use strict';
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const FULL = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const SECTIONS = ['income', 'cogs', 'expense', 'otherIncome', 'otherExpense'];
  const SECNAME = { income: 'Income', cogs: 'Cost of goods sold', expense: 'Expenses', otherIncome: 'Other income', otherExpense: 'Other expenses' };
  const isIncome = s => s === 'income' || s === 'otherIncome';

  // "Jan 2026", "January 26", "Dec 1 - Dec 16, 2026", "Dec 1-16, 2026", "1/2026", a plain "Jan", or a real date cell.
  // A plain month comes back as {bare: 0-11}; the year is worked out later from the tab, title or file name.
  function parseMonth(v) {
    if (v instanceof Date && !isNaN(v)) return { key: v.getUTCFullYear() * 12 + v.getUTCMonth(), partial: false };
    const s = String(v == null ? '' : v).trim().replace(/\s+/g, ' ');
    const mon = t => { const i = MON.indexOf(t.slice(0, 3).toLowerCase()); return i >= 0 && (t.length === 3 || t.toLowerCase() === 'sept' || FULL[i].startsWith(t.toLowerCase())) ? i : -1; };
    let m = s.match(/^([a-z]{3,9})\.?$/i);
    if (m) { const i = mon(m[1]); return i >= 0 ? { bare: i, partial: false } : null; }
    m = s.match(/^([a-z]{3,9})\.?[ ,'-]*(\d{4}|\d{2})$/i);
    if (m) { const i = mon(m[1]); if (i >= 0) return { key: (m[2].length === 2 ? 2000 + +m[2] : +m[2]) * 12 + i, partial: false }; }
    m = s.match(/^(\d{1,2})[/-](20\d\d)$/);
    if (m && +m[1] >= 1 && +m[1] <= 12) return { key: +m[2] * 12 + +m[1] - 1, partial: false };
    m = s.match(/^([a-z]{3,9})\.? (\d{1,2}) ?[-–] ?(?:([a-z]{3,9})\.? )?(\d{1,2}),? (\d{4}|\d{2})$/i);
    if (m) {
      const i = mon(m[1]), j = m[3] ? mon(m[3]) : i;
      if (i >= 0 && i === j) { const y = m[5].length === 2 ? 2000 + +m[5] : +m[5], last = new Date(Date.UTC(y, i + 1, 0)).getUTCDate(); return { key: y * 12 + i, partial: +m[2] !== 1 || +m[4] !== last }; }
    }
    return null;
  }
  const monthLabel = k => MONTHS[k % 12] + ' ' + Math.floor(k / 12);
  const yearIn = t => { const m = String(t || '').match(/\b(20\d\d)\b/) || String(t || '').match(/\bFY ?'?(\d{2})\b/i); return m ? (m[1].length === 2 ? 2000 + +m[1] : +m[1]) : null; };
  // the same account, however it was typed: "6010 · Teacher Wages" and "Teacher wages"
  const norm = t => t.toLowerCase().replace(/^\d{3,6}(\.\d+)?\s*[·:.\-–]?\s*(?=[a-z])/, '').replace(/&/g, ' and ').replace(/[^a-z0-9%]+/g, ' ').trim();
  // left out of EBITDA: interest, income taxes, depreciation, amortization (payroll and property taxes stay in)
  const ITDA = /\binterest\b|\bdepreciation\b|\bamorti[sz]ation\b|\b(income|federal|state|corporate|franchise)( income)? tax(es)?\b/i;
  // costs that usually rise with each child; she can change any of them
  const PERKID = /\b(food|snacks?|meals?|classroom|curriculum|diapers?|activit(y|ies)|field trips?|program supplies|kids? supplies|credit card|merchant|card processing)\b/i;
  // office and admin costs, as a starting guess; she can change which accounts count
  const ADMIN = /\badmin|\boffice\b|software|computers?\b|\btechnology\b|telephone|\bphones?\b|internet|postage|\bbank (fees?|charges?|service)|accounting|bookkeeping|\blegal\b|professional (fees?|services?)|\bdues\b|subscriptions?|payroll (processing|service)|management fees?/i;
  const PAY = /payroll|wages?\b|salar|benefits?\b|\b(holiday|vacation|sick|overtime|bonus)( pay)?\b|\bpto\b|\bteachers?$|\bstaff(ing)?$|workers'? comp/i;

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
    const cell = (r, c) => { const id = r + ':' + c; if (busy.has(id)) throw Error('loop'); busy.add(id); try { const x = get(r, c); return value(x) || 0; } finally { busy.delete(id); } };
    // Excel's own saved answer wins. QuickBooks often leaves it blank or 0, and then we work it out.
    function value(x) { if (!x) return null; const n = num(x.v); if (x.f == null || n) return n; try { return run(x.f); } catch (e) { if (n == null) throw e; return n; } }
    function run(f) {
      if (/[^\s\w$.+\-*\/(),:=]/.test(f)) throw Error('formula');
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
    return value;
  }

  const A1 = (r, c) => { let t = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) t = String.fromCharCode(65 + (n - 1) % 26) + t; return t + (r + 1); };
  const text = v => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
  const isRange = t => { const w = String(t || '').match(MONTHWORD); return !!w && !parseMonth(t) && new Set(w.map(x => x.slice(0, 3).toLowerCase())).size > 1 && /\d{2}/.test(t); };
  const YTD = /\bytd\b|year.to.date/i;
  // "Jan - Nov 26" is year to date through November 2026. Anything that doesn't start in January isn't.
  const ytdKey = t => { const w = (String(t || '').match(MONTHWORD) || []).map(x => MON.indexOf(x.slice(0, 3).toLowerCase())), y = String(t || '').match(/(\d{4}|\d{2})\D*$/); return isRange(t) && w[0] === 0 && y ? (y[1].length === 2 ? 2000 + +y[1] : +y[1]) * 12 + w[w.length - 1] : null; };
  const LUMP = 'This report adds several months together in one column. Run it for a single month, or with one column per month.';
  // Desktop writes a class as "Mill" with its parent on the next line, "(Arizona)"
  const nameOf = v => text(typeof v === 'string' ? v.replace(/\n\s*\([^)]*\)\s*$/, '') : v);
  const subKind = t => (/^(actuals?|act)$/i.test(t) ? 'actual' : /^(budget(ed)?|bud|plan(ned)?)$/i.test(t) ? 'budget' : null);

  // rows: array of rows, each an array of {v, f, i}. Returns a list: one entry per school and per actuals or budget.
  // ctx: {today: Date}
  function parseAll(rows, fileName, sheetName, ctx) {
    const raw = x => (x ? x.v : null), now = (ctx && ctx.today) || new Date(), thisMonth = now.getFullYear() * 12 + now.getMonth();
    let h = -1, found = [];
    for (let r = 0; r < Math.min(rows.length, 40); r++) {
      const f = Array.from(rows[r] || [], (x, c) => ({ c, m: parseMonth(raw(x)) })).filter(x => x.m);
      if (f.length > found.length) { found = f; h = r; }
      if (f.length >= 2) break;
    }
    // QuickBooks Desktop keeps the company, report name and dates in the page header, not in the cells
    const top = ((ctx && ctx.header) || []).filter(t => !/^\d{1,2}[:/]\d/.test(t));
    const titles = n => top.concat(rows.slice(0, n).map(r => Array.from(r || [], raw).filter(v => typeof v === 'string' && v.trim()).join(' ')).filter(Boolean));
    const notes = [];
    const told = ctx && ctx.month != null ? { key: ctx.month, partial: false } : null; // she told us the month
    const G = groups(); if (G) return G;
    if (found.length < 2) { const w = oneMonth(true) || acrossTop() || oneMonth(false); if (w) return w; }
    if (!found.length) throw Error("I couldn't find month columns. The report needs one column per month, like Jan, Feb, Mar.");
    const title = titles(h), hr = rows[h] || [], first = found[0].c;

    // plain month names need a year
    if (found.some(x => x.m.bare != null)) {
      let y = yearIn(sheetName) || yearIn(title.join(' ')) || yearIn(fileName);
      if (!y) { y = now.getFullYear(); notes.push(`There's no year in the file, so I used ${y}`); }
      const seq = found.filter(x => x.m.bare != null).map(x => x.m.bare), uniq = seq.filter((b, i) => i === 0 || b !== seq[i - 1]);
      const wrap = uniq.findIndex((b, i) => i > 0 && b === 0 && uniq[i - 1] === 11), fiscal = wrap > 0 && uniq.length <= 12;
      let past = false, prev = null; found.forEach(x => { if (x.m.bare == null) return; if (fiscal && prev === 11 && x.m.bare === 0) past = true; prev = x.m.bare; x.m = { key: (fiscal && !past ? y - 1 : y) * 12 + x.m.bare, partial: false }; });
    }
    // which columns are actuals and which are budget
    let cols = found.map(x => ({ c: x.c, key: x.m.key, partial: x.m.partial, kind: null })), body = h + 1;
    const below = Array.from(rows[h + 1] || [], x => subKind(text(raw(x))));
    if (below.filter(Boolean).length >= 2) {
      const out = []; let cur = null; const width = Math.max(hr.length, below.length);
      for (let c = first; c < width; c++) { const hit = found.find(x => x.c === c), t = raw(hr[c]); if (hit) cur = hit.m; else if (t != null && String(t).trim()) cur = null; if (cur && below[c]) out.push({ c, key: cur.key, partial: cur.partial, kind: below[c] }); }
      cols = out; body = h + 2;
    } else if (new Set(cols.map(x => x.key)).size !== cols.length) {
      for (let r = h - 1; r >= Math.max(0, h - 3); r--) { const up = Array.from(rows[r] || [], x => subKind(text(raw(x)).replace(/\b(20\d\d|fy ?\d\d)\b/gi, '').trim())); if (up.filter(Boolean).length < 2) continue; let k = null; const at = {}; for (let c = 0; c <= cols[cols.length - 1].c; c++) { if (up[c]) k = up[c]; at[c] = k; } cols.forEach(x => (x.kind = at[x.c])); break; }
      if (cols.some(x => !x.kind)) throw Error("Two columns have the same month and I can't tell which is actuals and which is budget. Put Actual or Budget above or below the month names.");
    }
    const kinds = [...new Set(cols.map(x => x.kind))];
    return kinds.map(k => {
      const mine = cols.filter(x => x.kind === k), kind = k || kindOf(sheetName, title.join(' '), fileName);
      if (new Set(mine.map(x => x.key)).size !== mine.length) throw Error('Two columns have the same month. Remove one and try again.');
      const yc = mine.length === 1 ? Array.from(hr, (x, c) => ({ c, t: text(raw(x)) })).find(x => x.c > 0 && x.c !== mine[0].c && (ytdKey(x.t) === mine[0].key || YTD.test(x.t))) : null;
      return readLines(body, first, mine, kind, entityFor(fileName, sheetName, title), title[0] || '', yc ? { c: yc.c, key: mine[0].key } : null);
    });

    function looksPL() { const t = rows.map(r => Array.from(r || [], x => text(raw(x)).toLowerCase()).find(Boolean) || ''); return t.some(x => /income|revenue|tuition/.test(x)) && t.some(x => /expense|^net |profit/.test(x)); }
    function ask() { return Object.assign(Error("I can't tell which month this is."), { ask: true }); }

    // QuickBooks puts "Nov 26 | Budget | $ Over Budget | % of Budget" in one row, and often a school above each group
    function groups() {
      for (let r = 0; r < Math.min(rows.length, 40); r++) {
        const heads = Array.from(rows[r] || [], (x, c) => ({ c, t: text(raw(x)), m: parseMonth(raw(x)) })).filter(x => x.c > 0 && (x.t || x.m)); heads.forEach(x => { x.k = subKind(x.t); });
        const bud = heads.filter(x => x.k === 'budget'), act = heads.filter(x => x.k === 'actual'), mon = heads.filter(x => x.m);
        if (!bud.length || !(mon.length || act.length || heads.some(x => isRange(x.t)))) continue;
        const first = Math.min(...[...bud, ...act, ...mon, ...heads.filter(x => isRange(x.t))].map(x => x.c)), above = [1, 2].map(d => rows[r - d]).find(q => q && q.some((x, c) => c >= first && x && text(raw(x))));
        const names = Array.from(above || [], (x, c) => (c >= first ? nameOf(raw(x)) : '')), real = [...new Set(names.filter(n => n && !parseMonth(n) && !isRange(n) && !subKind(n) && !/\bytd\b|year.to.date|\bmonth\b|current/i.test(n)))];
        const tier = real.length > 1; if (!tier && !mon.length) { if (heads.some(x => isRange(x.t)) && !act.length) throw Error(LUMP); continue; }
        const t = titles(r), out = new Map(); let who = null, cur = null, lump = false, per = null, yr = null, last = null;
        for (let c = first; c < Math.max((rows[r] || []).length, names.length); c++) {
          if (tier && names[c] && names[c] !== who) { who = names[c]; cur = null; yr = null; last = null; }
          const x = heads.find(q => q.c === c); if (!x) continue; let kind = null, yk = null;
          if (x.m) { if (x.m.key == null) { const y = yearIn(t.join(' ')) || yearIn(sheetName) || yearIn(fileName) || now.getFullYear(); x.m = { key: y * 12 + x.m.bare, partial: false }; } cur = x.m; last = cur.key; yr = null; kind = 'actual'; }
          else if (isRange(x.t) || /^(grand )?total/i.test(x.t)) { cur = null; lump = lump || isRange(x.t); yr = ytdKey(x.t); if (yr != null) { kind = 'actual'; yk = yr; } }
          else if (YTD.test(x.t) && last != null) { const k = subKind(x.t.replace(/\bytd\b|year.to.date/gi, '').trim()) || (/^(ytd|year.to.date)$/i.test(x.t) ? 'actual' : null); if (k) { kind = k; yk = last; } }
          else if (x.k && !mon.length && tier && !lump) { if (!per) { per = told || period([...t, sheetName || '', fileName.replace(/\.[a-z0-9]+$/i, '')], yearIn(t.join(' ')) || yearIn(sheetName) || yearIn(fileName), notes, now); if (!per) throw ask(); } cur = per; kind = x.k; }
          else if (x.k === 'budget' && cur) kind = 'budget';
          else if (x.k === 'budget' && yr != null) { kind = 'budget'; yk = yr; }
          if (!kind || (tier && (!who || /^(grand )?total/i.test(who)))) continue;
          const id = (tier ? who : '') + '|' + kind; if (!out.has(id)) out.set(id, { who, kind, cols: [] }); if (yk != null) { out.get(id).y = out.get(id).y || { c, key: yk }; continue; } out.get(id).cols.push({ c, key: cur.key, partial: cur.partial });
        }
        const list = [...out.values()].filter(g => rows.slice(r + 1).some(q => q && g.cols.some(x => q[x.c] && (q[x.c].f != null || num(q[x.c].v) != null))));
        if (!list.length) { if (lump) throw Error(LUMP); continue; }
        const nb = list.filter(g => g.kind === 'budget').reduce((p, g) => p + g.cols.length, 0); if (!tier && (!nb || nb < mon.length / 2)) return null; // a lone yearly budget column at the end
        if (list.some(g => new Set(g.cols.map(x => x.key)).size !== g.cols.length)) throw Error('Two columns have the same month. Remove one and try again.');
        return list.map(g => readLines(r + 1, first, g.cols, g.kind, tier ? g.who : entityFor(fileName, sheetName, t), t[0] || '', g.y && g.cols.length === 1 && g.cols[0].key === g.y.key ? g.y : null));
      }
      return null;
    }

    // One month per file: "Actual" and "Budget" side by side, or just one column of numbers
    function oneMonth(pair) {
      const nums = (r, c) => rows.slice(r + 1).filter(q => q && q[c] && (q[c].f != null || num(q[c].v) != null)).length;
      let h = -1, use = [];
      for (let r = 0; pair && r < Math.min(rows.length, 40) && !use.length; r++) {
        const heads = Array.from(rows[r] || [], (x, c) => ({ c, t: text(raw(x)) })).filter(x => x.c > 0 && x.t); let ytd = {}, on = false;
        const up = Array.from(rows[r - 1] || [], x => text(raw(x))); for (let c = 0; c < 60; c++) { if (up[c]) on = YTD.test(up[c]) || isRange(up[c]); ytd[c] = on; }
        const isY = x => !!ytd[x.c] || YTD.test(x.t), pick = (k, y) => heads.find(x => isY(x) === !!y && subKind(x.t.replace(MONTHWORD, '').replace(/\b20\d\d\b|\bcurrent( month)?\b|\bmonth\b|\bmtd\b|\bytd\b|year.to.date/gi, '').trim()) === k && nums(r, x.c) >= 2);
        const a = pick('actual'), b = pick('budget'); if (a || b) { h = r; use = [a && { c: a.c, kind: 'actual', y: pick('actual', 1) }, b && { c: b.c, kind: 'budget', y: pick('budget', 1) }].filter(Boolean); }
      }
      if (!pair) { // a plain one-column report
        for (let r = 0; r < Math.min(rows.length, 40) && !use.length; r++) { const k = []; for (let c = 1; c < 30; c++) if (nums(r, c) >= 3) k.push(c); const first = Array.from(rows[r + 1] || []).some((x, c) => c > 0 && x && (num(x.v) != null || x.f != null)); const hd = c => text(raw((rows[r] || [])[c])), two = k.length === 2 && YTD.test(hd(k[1])) && !YTD.test(hd(k[0])); if ((k.length === 1 && (first || r > 8 || hd(k[0]))) || two) { h = r; use = [{ c: k[0], kind: null, y: two ? { c: k[1] } : null }]; } }
      }
      if (!use.length) return null;
      const head = titles(h + 1), per = told || period([...head, sheetName || '', fileName.replace(/\.[a-z0-9]+$/i, '')], yearIn(head.join(' ')) || yearIn(sheetName) || yearIn(fileName), notes, now);
      if (!per) { if (looksPL()) throw ask(); return null; }
      const left = Math.min(...use.flatMap(u => [u.c, u.y ? u.y.c : u.c]));
      return use.map(u => readLines(h + 1, left, [{ c: u.c, key: per.key, partial: per.partial }], u.kind || kindOf(sheetName, head.join(' '), fileName), entityFor(fileName, sheetName, head), head[0] || '', u.y ? { c: u.y.c, key: per.key } : null));
    }

    // One column per school, for a single month ("Profit and Loss by Location" or "by Class")
    function acrossTop() {
      for (let r = 0; r < Math.min(rows.length, 40); r++) {
        const heads = Array.from(rows[r] || [], (x, c) => ({ c, n: nameOf(raw(x)) })).filter(x => x.c > 0 && x.n);
        if (heads.length < 2) continue;
        const filled = heads.filter(x => rows.slice(r + 1).filter(q => q && q[x.c] && (q[x.c].f != null || num(q[x.c].v) != null)).length >= 2);
        if (filled.length < 2 || filled.some(x => subKind(x.n) || parseMonth(x.n) || isRange(x.n) || /%|variance|differen|over budget|q[1-4]\b|year.to.date|ytd|\bmonth\b/i.test(x.n))) continue;
        const t = titles(r), joined = t.concat(sheetName || '', fileName.replace(/\.[a-z0-9]+$/i, ''));
        let per = told; if (!per) for (const l of joined) { const p = parseMonth(l); if (p && p.key != null) { per = p; break; } const m = l.match(/([a-z]{3,9}\.? (?:\d{1,2} ?[-–] ?(?:[a-z]{3,9}\.? )?\d{1,2},? )?20\d\d)/i), q = m && !/[-–]\s*[a-z]+,? 20\d\d/i.test(l) && parseMonth(m[1]); if (q && q.key != null) { per = q; break; } }
        if (!per && !joined.some(isRange)) { try { per = period(joined, yearIn(joined.join(' ')), notes, now); } catch (e) { /* more than one month: explained below */ } if (!per) { if (looksPL()) throw ask(); continue; } }
        if (!per) throw Error('This report has one column per school but covers more than one month, so I can\'t split it by month. Run it for a single month, or run Profit and Loss by month for each school.');
        const kind = kindOf(sheetName, t.join(' '), fileName);
        return filled.filter(x => !/^(grand )?total/i.test(x.n)).map(x => readLines(r + 1, filled[0].c, [{ c: x.c, key: per.key, partial: per.partial }], kind, x.n, t[0] || ''));
      }
      return null;
    }

    function readLines(from, first, cols, kind, entity, company, y) {
      const get = (r, c) => (rows[r - 1] || [])[c - 1], ev = makeEval(get), problems = [], said = notes.slice();
      let sec = null, cost = false; const lines = [], stack = [], reported = {}, stats = { kids: {}, cap: {} }, sums = [];
      for (let r = from; r < rows.length; r++) {
        const row = rows[r] || []; let label = '', col = 0, pad = 0;
        for (let c = 0; c < first; c++) { const v = raw(row[c]); if (v == null || !String(v).trim()) continue; if (label && !/^[\d.\-]+$/.test(label.trim())) break; label = String(v); col = c; pad = row[c].i || 0; }
        if (!label || /^[\d.\-]+$/.test(label.trim())) continue;
        const indent = (col + pad) * 3 + label.match(/^[\s\u00a0]*/)[0].length, name = label.trim().replace(/\s+/g, ' '), low = name.toLowerCase().replace(/[:*]+$/, '').trim();
        if (/^(accrual|cash) basis|^(mon|tues|wednes|thurs|fri|satur|sun)day,? .*\d/.test(low)) continue;
        const vals = cols.map(x => { const q = row[x.c]; if (!q) return null; try { return ev(q); } catch (e) { problems.push(name); return null; } });
        let yv = null; if (y && row[y.c]) try { yv = ev(row[y.c]); } catch (e) { problems.push(name + ', year to date'); }
        const has = vals.some(v => v != null) || yv != null, go = s => { sec = s; stack.length = 0; if (s === 'expense' || s === 'cogs') cost = true; };
        if (!has || (!yv && vals.every(v => !v))) {
          if (/^(ordinary )?income\/expenses?$/.test(low)) { stack.length = 0; continue; }
          if (/^((operating|gross) )?(income|revenues?)$|^sales$/.test(low)) { go('income'); continue; }
          if (/^cost of (goods sold|sales)$|^cogs$/.test(low)) { go('cogs'); continue; }
          if (/^((operating|general) )?(expenses?|expenditures?|costs?)$/.test(low)) { go('expense'); continue; }
          if (/^(other|non-?operating) income$/.test(low)) { go('otherIncome'); continue; }
          if (/^(other|non-?operating) expenses?$/.test(low)) { go('otherExpense'); continue; }
          if (/^other income\/expenses?$/.test(low)) continue;
        }
        if (/^net (income|earnings|profit|surplus)\b|^(profit|surplus)( ?[/(].*)?$|^net$/.test(low)) { if (has) { reported.net = vals; reported.netY = yv; sums.push({ r: r + 1, t: 'net' }); } continue; }
        if (/^gross (profit|margin)\b|^net (ordinary|operating|other) (income|profit)|^operating (income|profit)\b|^ebitda?\b/.test(low)) { if (has && !/ebitda|other/.test(low)) sums.push({ r: r + 1, t: /^gross/.test(low) ? 'gross' : 'operating' }); if (sec === 'income') sec = 'expense'; continue; }
        if (/^total\b|\btotals?$|^sub-?total/.test(low)) {
          if (has) sums.push({ r: r + 1, t: 'total', n: low.replace(/^(sub-?)?total (for |of )?|^sub-?total$| (sub-?)?totals?$/g, '').trim(), sec });
          if (/^total (for )?(operating |gross )?(income|revenues?|sales)$|^(income|revenues?) totals?$/.test(low)) { reported.income = vals; if (sec === 'income' || !sec) { sec = 'expense'; stack.length = 0; } }
          if (/^total (for )?(operating )?(expenses?|expenditures?|costs?)$|^expenses? totals?$/.test(low)) reported.expense = vals;
          continue;
        }
        const hc = has && (!sec || reported.net || reported.expense) && (/^(total )?(enrollment|enrolled|children|kids|students|head ?count)( count| enrolled)?$/.test(low) ? 'kids' : /^(licensed |total )?capacity$/.test(low) ? 'cap' : null);
        if (hc) { cols.forEach((x, i) => { if (vals[i] > 0) stats[hc][x.key] = vals[i]; }); continue; }
        if (reported.net && sec !== 'otherIncome' && sec !== 'otherExpense' && /^[a-z ]*(ratio|rate|fte|count|occupancy|utilization)s?$/.test(low)) continue;
        if (/^%|% ?(of|change|to)\b|\bpercent(age)? of\b|^(ftes?|occupancy)( ?%| count)?$/.test(low)) continue;
        while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
        const path = stack.map(x => x.name).concat(name);
        stack.push({ indent, name });
        if (!has) continue;
        if (!sec) sec = 'income';
        const months = {}, cells = {}; cols.forEach((x, i) => { if (vals[i] != null) { months[x.key] = vals[i]; cells[x.key] = [A1(r, x.c)]; } }); const ytd = yv == null ? null : yv;
        const twin = lines.find(l => l.section === sec && l.path.join('>') === path.join('>'));
        if (twin && ytd != null) { twin.ytd = (twin.ytd || 0) + ytd; twin.ycells = (twin.ycells || []).concat(A1(r, y.c)); }
        if (twin) for (const k in months) { twin.months[k] = (twin.months[k] || 0) + months[k]; twin.cells[k] = (twin.cells[k] || []).concat(cells[k]); }
        else lines.push({ key: sec + '|' + path.map(norm).join(' > '), name, path, section: sec, months, cells, ytd, ycells: ytd == null ? [] : [A1(r, y.c)] });
      }
      if (!lines.length) throw Error("I found the columns but no account lines. Make sure it's a Profit and Loss or a budget.");
      let flip = false; const total = l => Object.values(l.months).reduce((p, q) => p + q, 0) + (l.ytd || 0), costs = lines.filter(l => !isIncome(l.section));
      if (!costs.length && lines.length > 3) problems.push("where costs start. Put the word Expenses on its own row above them");
      if (costs.length && costs.reduce((p, l) => p + total(l), 0) < 0) { flip = true; costs.forEach(l => { for (const k in l.months) l.months[k] = -l.months[k]; if (l.ytd) l.ytd = -l.ytd; }); if (reported.expense) reported.expense = reported.expense.map(v => (v == null ? v : -v)); said.push('Costs were typed as negatives, so I flipped them'); }
      const keys = cols.map(x => x.key), mine = k => lines.reduce((a, l) => a + (isIncome(l.section) ? 1 : -1) * (l.months[k] || 0), 0);
      const simple = !lines.some(l => l.section !== 'income' && l.section !== 'expense');
      const net = reported.net && reported.net.some(v => v != null) ? reported.net : simple && reported.income && reported.expense ? reported.income.map((v, i) => (v || 0) - (reported.expense[i] || 0)) : null;
      const check = { ok: null, off: 0, month: null };
      if (net) { check.ok = true; keys.forEach((k, i) => { const d = Math.abs(mine(k) - (net[i] || 0)); if (d > 1) { check.ok = false; if (d > check.off) { check.off = d; check.month = k; } } }); }
      if (y && reported.netY != null) { const d = Math.abs(lines.reduce((a, l) => a + (isIncome(l.section) ? 1 : -1) * (l.ytd || 0), 0) - reported.netY); if (d > 1) { check.ok = false; if (d > check.off) { check.off = d; check.month = y.key; check.ytd = true; } } else if (check.ok == null) check.ok = true; }
      // a month that isn't over yet would look like a terrible month, so actuals leave it out
      const partial = cols.filter(x => x.partial || (kind === 'actual' && x.key >= thisMonth && lines.some(l => l.months[x.key]))).map(x => x.key);
      return { kind, entity, company, file: fileName, sheet: sheetName || '', lines, months: keys, partial, check, problems: [...new Set(problems)], notes: said, stats, ytdAt: y && lines.some(l => l.ytd) ? y.key : null, head: from, heads: Array.from(rows[from - 1] || [], x => text(raw(x))), sums, flip };
    }
  }
  const MONTHWORD = /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)\b\.?/gi;
  // which single month a report covers, from its title, tab or file name
  function period(texts, year, notes, now) {
    for (const t0 of texts) {
      const t = String(t0).replace(/_/g, ' ').replace(/([a-z])(\d)/gi, '$1 $2').replace(/(\d)([a-z])/gi, '$1 $2'), w = (t.match(MONTHWORD) || []).map(x => MON.indexOf(x.slice(0, 3).toLowerCase())), u = [...new Set(w)];
      if (u.length > 1) throw Error(`This report puts ${FULL[u[0]][0].toUpperCase() + FULL[u[0]].slice(1)} through ${FULL[u[u.length - 1]][0].toUpperCase() + FULL[u[u.length - 1]].slice(1)} in one column. I need one column per month, or one file per month.`);
      let m = null, y = yearIn(t) || year;
      if (u.length === 1) m = u[0]; else { const d = t.match(/\b(20\d\d)[-/. ](0?[1-9]|1[0-2])\b(?![-/]?\d{3})/) || null, e = t.match(/\b(0?[1-9]|1[0-2])[-/. ](?:\d{1,2}[-/. ])?(20\d\d)\b/); if (d) { m = +d[2] - 1; y = +d[1]; } else if (e) { m = +e[1] - 1; y = +e[2]; } }
      if (m == null) continue;
      if (!y) { y = now.getFullYear(); notes.push(`There's no year in the file, so I used ${y}`); }
      return { key: y * 12 + m, partial: false };
    }
    return null;
  }
  const headerLines = t => String(t || '').replace(/&&/g, '\u0001').replace(/&"[^"]*"/g, '').replace(/&[LCR]/g, '\n').replace(/&(\d+|[A-Z])/g, '').replace(/\u0001/g, '&').split(/[\r\n]+/).map(x => x.trim()).filter(Boolean);
  const parseGrid = (rows, file, sheet, ctx) => parseAll(rows, file, sheet, ctx)[0];

  // the tab name counts most, then the report title, then the file name
  function kindOf(...texts) {
    for (const t of texts) { const s = String(t || '').toLowerCase(), b = /budget|\bplan\b/.test(s), a = /actual|profit ?(and|&) ?loss|p ?& ?l\b|\bpnl\b|income statement/.test(s); if (a !== b) return b ? 'budget' : 'actual'; }
    return 'actual';
  }
  function entityName(f) {
    const s = f.replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ').replace(/budget ?(vs?\.?|versus|and|to) ?actuals?|actuals? ?(vs?\.?|versus|and|to) ?budget|profit ?(and|&) ?loss|income statement|p ?& ?l|\bpnl\b|\bpl\b|budget( overview)?|actuals?|by (month|class|location)|monthly|quickbooks|export|report|\b(performance|comparison|overview|standard)\b|copy of|fy ?'?\d{2,4}|\b20\d\d\b|\(\d+\)|\b(final|draft|updated|ytd|v\d+|month(ly)?|variance|financials?|for the (month|period) end(ed|ing))\b|\b\d{1,2}[-/.]\d{1,2}([-/.]\d{2,4})?\b/gi, ' ').replace(/\(\s*\)/g, ' ').replace(/[\-–,+&.]+/g, ' ').replace(/\s+/g, ' ').trim();
    // "Mill Nov" and "Mill Dec" are the same school a month apart
    const t = s.replace(/\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?|thru|through)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    return t || s || 'Company';
  }
  // a tab's own name is the school, unless it says nothing ("Sheet1", "P&L", "Budget 2026")
function entityFor(file, sheet, titles) {
    const t = entityName(sheet || ''), dull = s => s === 'Company' || /^(sheet|table|report|page) ?\d*$/i.test(s) || /^[\d\s]*$/.test(s);
    if (sheet && !dull(t)) return t;
    const f = entityName(file); if (!dull(f)) return f;
    for (const x of titles || []) { const n = entityName(String(x).slice(0, 60)); if (!dull(n) && !/basis|^(income|expenses?|total|account)/i.test(n) && n.length < 45) return n; }
    return 'Company';
  }

  // Several tabs from one workbook: leave out a tab that just adds up the others
  function dropTotals(list) {
    const out = [], left = [];
    ['actual', 'budget'].forEach(kind => {
      const g = list.filter(p => p.kind === kind); if (g.length < 3) { const named = g.filter(p => isRoll(p)); if (g.length === 2 && named.length === 1) { left.push(named[0]); out.push(...g.filter(p => p !== named[0])); } else out.push(...g); return; }
      const net = p => p.lines.reduce((a, l) => a + (isIncome(l.section) ? 1 : 0) * Object.values(l.months).reduce((x, y) => x + y, 0), 0), N = g.map(net), all = N.reduce((a, b) => a + b, 0);
      const i = g.findIndex((p, j) => Math.abs(N[j]) > 1 && (Math.abs(all - 2 * N[j]) <= Math.max(2, Math.abs(N[j]) * 1e-6) || isRoll(p)));
      g.forEach((p, j) => (j === i ? left : out).push(p));
    });
    return { keep: list.filter(p => out.includes(p)), left };
  }
  const isRoll = p => /\b(consolidated?|combined|roll ?-?up|summary|all (schools|locations|centers|sites)|totals?|company ?wide)\b/i.test(p.sheet);

  // Match "Mill Ave" in the budget to "Mill Avenue" in the actuals
  function pairSchools(files) {
    const W = { ave: 'avenue', st: 'street', rd: 'road', blvd: 'boulevard', ctr: 'center', sch: 'school' }, tok = s => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map(t => W[t] || t).filter(t => !/^(school|center|campus|the|location|academy|preschool)$/.test(t));
    // "Mill" in one file and "Mill School" in another are the same place
    const seen = new Map(); files.forEach(f => { const k = tok(f.entity).join(' '); if (!k) return; const s = seen.get(k); if (!s || f.entity.length > s.length) seen.set(k, f.entity); }); files.forEach(f => { const k = tok(f.entity).join(' '); if (k) f.entity = seen.get(k); });
    const ent = k => [...new Set(files.filter(f => f.kind === k).map(f => f.entity))], A = ent('actual'), B = ent('budget');
    const sub = (p, q) => p.length && p.every(t => q.includes(t)), free = A.filter(a => !B.includes(a));
    B.filter(b => !A.includes(b)).forEach(b => { const tb = tok(b), hit = free.filter(a => { const ta = tok(a); return sub(ta, tb) || sub(tb, ta); }); const to = hit.length === 1 ? hit[0] : A.length === 1 && B.length === 1 ? A[0] : null; if (to) { files.forEach(f => { if (f.kind === 'budget' && f.entity === b) f.entity = to; }); free.splice(free.indexOf(to), 1); } });
  }

  // Give the same account one key everywhere, even if one file nests it and another doesn't. map: {budget key: actual key} set by hand
  function canon(files, map) {
    const G = new Map();
    files.forEach(f => f.lines.forEach(l => { if (!l.o) l.o = { key: l.key, name: l.name, path: l.path, section: l.section }; Object.assign(l, l.o); const k = (isIncome(l.section) ? '+' : '-') + norm(l.name); if (!G.has(k)) G.set(k, []); G.get(k).push({ f, l }); }));
    G.forEach(g => { if (new Set(g.map(x => x.f)).size !== g.length) return; const best = g.slice().sort((p, q) => (p.f.kind === 'budget') - (q.f.kind === 'budget') || q.l.o.path.length - p.l.o.path.length)[0].l.o; g.forEach(x => Object.assign(x.l, best)); });
    const byKey = new Map(); files.forEach(f => f.lines.forEach(l => { if (!byKey.has(l.key)) byKey.set(l.key, { key: l.key, name: l.name, path: l.path, section: l.section }); }));
    if (map) files.forEach(f => f.lines.forEach(l => { const to = map[l.key] && byKey.get(map[l.key]); if (to) Object.assign(l, to); }));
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

  /* Add files together: every account once, months summed.
     at: {y: year, T: month index}. Each account also gets yt, its year to date through T, worked out one school at a time:
     the months added up when they're all there, otherwise the newest year-to-date column plus any months after it. */
  function combine(files, at) {
    const m = new Map(), months = new Set(), partial = new Set();
    files.forEach(f => { f.months.forEach(k => months.add(k)); f.partial.forEach(k => partial.add(k)); f.lines.forEach(l => { let x = m.get(l.key); if (!x) m.set(l.key, x = { key: l.key, name: l.name, path: l.path, section: l.section, months: {}, src: {} }); for (const k in l.months) { x.months[k] = (x.months[k] || 0) + l.months[k]; (x.src[k] = x.src[k] || []).push({ file: f.file, sheet: f.sheet, cells: (l.cells && l.cells[k]) || [] }); } }); });
    const cover = {};
    if (at && at.y && at.T != null && at.T >= 0) {
      const base = at.y * 12, live = (g, i) => g.some(f => f.lines.some(l => l.months[base + i]));
      new Set(files.map(f => f.entity)).forEach(e => {
        const g = files.filter(f => f.entity === e), miss = [], after = []; for (let i = 0; i < 12; i++) if (!live(g, i)) (i <= at.T ? miss : after).push(i);
        let k = null; if (miss.length) for (let i = at.T; i >= 0 && k == null; i--) if (g.some(f => f.ytdAt === base + i)) k = i;
        cover[e] = { miss, after, y: k != null };
        g.forEach(f => f.lines.forEach(l => { const x = m.get(l.key); x.yt = x.yt || 0; x.ysrc = x.ysrc || [];
          for (let i = k == null ? 0 : k + 1; i <= at.T; i++) if (l.months[base + i] != null) { x.yt += l.months[base + i]; x.ysrc.push({ file: f.file, sheet: f.sheet, cells: (l.cells && l.cells[base + i]) || [] }); }
          if (k != null && f.ytdAt === base + k && l.ytd != null) { x.yt += l.ytd; x.ysrc.push({ file: f.file, sheet: f.sheet, cells: l.ycells, ytd: true }); } }));
      });
    }
    return { cover, lines: [...m.values()], months: [...months].sort((a, b) => a - b), partial: [...partial] };
  }

  /* The whole model for one view.
     opt: {year, through (last month index 0-11), method: 'avg3'|'budget'|'lastyear', growth: {income, cost}, adj: {key: pct}, next: {income, payroll, other}, nextAdj: {key: pct}} */
  /* opt.picks: what she said about each line at one school, {account: {k, n}}.
       once = the rest of the year goes back to budget, and next year starts from budget
       keep = the rest of the year and next year run at the recent pace
       time = the rest of the year makes up the difference, so the year lands on budget
       mine = n dollars a month from here, and next year starts there
     No pick: the forecast setting, and next year follows this year's forecast. */
  function model(actual, budget, opt) {
    const solo = c => { const k = Object.keys(c || {}); return k.length === 1 ? c[k[0]] : null; }, ca = solo(actual.cover), cb = solo(budget.cover);
    const y = opt.year * 12, all = new Map();
    [actual, budget].forEach((s, w) => s.lines.forEach(l => { let x = all.get(l.key); if (!x) all.set(l.key, x = { key: l.key, name: l.name, path: l.path, section: l.section, a: {}, b: {} }); x[w ? 'b' : 'a'] = l.months; x[w ? 'sb' : 'sa'] = l.src || {}; x[w ? 'yb' : 'ya'] = l.yt; x[w ? 'ysb' : 'ysa'] = l.ysrc; }));
    const T = opt.through, lines = [...all.values()].map(x => {
      const act = [], bud = [], fc = [];
      for (let i = 0; i < 12; i++) { act.push(x.a[y + i] || 0); bud.push(x.b[y + i] || 0); }
      const rec = []; for (let i = Math.max(0, T - 2); i <= T; i++) if (i === T || !ca || !ca.miss.includes(i)) rec.push(i); // months with no file don't count as zero
      const avg = rec.length ? rec.reduce((p, i) => p + act[i], 0) / rec.length : 0;
      const pct = opt.adj[x.key] != null ? opt.adj[x.key] : isIncome(x.section) ? opt.growth.income : opt.growth.cost;
      const upto = v => v.slice(0, T + 1).reduce((p, q) => p + q, 0), ya = x.ya == null ? upto(act) : x.ya, yb = x.yb == null ? upto(bud) : x.yb;
      const lumpA = ya - upto(act), lumpB = yb - upto(bud); // earlier months that only came as one total
      const said = (opt.picks && opt.picks[x.key]) || null, whole = !cb || !cb.after.length, left = 11 - T;
      let pick = T < 0 || !said || (said.k === 'mine' && said.n == null) ? null : said.k, stuck = false;
      if ((pick === 'once' || pick === 'time') && !whole) { pick = null; stuck = true; } // the budget stops early, so there's nothing to go back to
      const noA = ca && !ca.y ? ca.miss : [], gone = cb ? cb.miss : [], noB = cb && !cb.y ? gone : [];
      const behind = (ya - noB.reduce((p, i) => p + (i <= T ? act[i] : 0), 0)) - (yb - noA.reduce((p, i) => p + (i <= T ? bud[i] : 0), 0));
      const pace = avg * (1 + pct / 100), base = act.map((v, i) => (i <= T ? v : opt.method === 'budget' ? bud[i] : opt.method === 'lastyear' ? (x.a[y - 12 + i] || 0) : avg));
      for (let i = 0; i < 12; i++) fc.push(i <= T ? act[i] : pick === 'once' ? bud[i] : pick === 'keep' ? pace : pick === 'time' ? bud[i] - behind / left : pick === 'mine' ? said.n : base[i] * (1 + pct / 100));
      const outlook = fc.reduce((p, q) => p + q, 0) + lumpA;
      // a lasting change keeps the budget's own seasons: summer stays low, at the level the last few months have run
      const rb = rec.reduce((p, i) => p + bud[i], 0), scale = whole && !noB.length && !gone.length && rb > 0 && bud.every(v => v > 0) ? rec.reduce((p, i) => p + act[i], 0) / rb : null;
      const start = pick === 'once' || pick === 'time' ? bud.map((v, i) => (noB.includes(i) ? fc[i] : v + (gone.includes(i) ? lumpB / gone.length : 0))) : pick === 'keep' ? (scale != null ? bud.map(v => v * scale * (1 + pct / 100)) : bud.map(() => pace)) : pick === 'mine' ? bud.map(() => said.n) : fc;
      const startYear = start.reduce((p, q) => p + q, 0) + (pick ? 0 : lumpA);
      const pay = !isIncome(x.section) && PAY.test(x.path.map(norm).join(' | '));
      const itda = !pay && ITDA.test(norm(x.name)), perKid = !isIncome(x.section) && !pay && PERKID.test(norm(x.name));
      const npct = opt.nextAdj[x.key] != null ? opt.nextAdj[x.key] : isIncome(x.section) ? opt.next.income : pay ? opt.next.payroll : opt.next.other;
      const adm = !isIncome(x.section) && (opt.admin && opt.admin[x.key] != null ? opt.admin[x.key] : ADMIN.test(norm(x.name)));
      return { key: x.key, name: x.name, path: x.path, section: x.section, sa: x.sa || {}, sb: x.sb || {}, adm, pay, itda, perKid, act, bud, fc, pct, outlook, budgetYear: bud.reduce((p, q) => p + q, 0) + lumpB, thru: T, ya, yb, lumpA, lumpB, ysa: x.ysa || [], ysb: x.ysb || [], npct, pick, stuck, said, avg, rec, scale, noA, noB, gone, whole, behind, base, start, startYear, by: pick || stuck ? [{ e: opt.who || '', pick, stuck, n: said.n }] : [], next: start.map(v => v * (1 + npct / 100)), nextYear: startYear * (1 + npct / 100), sign: isIncome(x.section) ? 1 : -1 };
    }).filter(l => [...l.act, ...l.bud, ...l.fc, l.ya, l.yb].some(v => Math.abs(v) > 0.004));
    lines.sort((p, q) => SECTIONS.indexOf(p.section) - SECTIONS.indexOf(q.section));
    return { lines, through: T };
  }
  // Several schools as one: every line is the schools added together, so a pick at one school only moves that school
  function together(list) {
    const m = new Map(), add = (a, b) => a.map((v, i) => v + b[i]), src = (a, b) => { const o = { ...a }; for (const k in b) o[k] = (o[k] || []).concat(b[k]); return o; };
    list.forEach(q => q.lines.forEach(l => { const x = m.get(l.key); if (!x) { m.set(l.key, { ...l, pick: null, stuck: false, said: null, n: 1, moves: l.pick && l.pick !== 'keep' ? 0 : 1 }); return; }
      ['act', 'bud', 'fc', 'base', 'start', 'next'].forEach(k => { x[k] = add(x[k], l[k]); });
      ['outlook', 'budgetYear', 'ya', 'yb', 'lumpA', 'lumpB', 'avg', 'startYear', 'nextYear'].forEach(k => { x[k] += l[k]; });
      x.sa = src(x.sa, l.sa); x.sb = src(x.sb, l.sb); x.ysa = x.ysa.concat(l.ysa); x.ysb = x.ysb.concat(l.ysb); x.by = x.by.concat(l.by); x.n++; if (!l.pick || l.pick === 'keep') x.moves++; }));
    const lines = [...m.values()].sort((p, q) => SECTIONS.indexOf(p.section) - SECTIONS.indexOf(q.section));
    return { lines, through: list[0] ? list[0].through : -1 };
  }
  /* What one more child is worth, from the average of the last 3 months with actuals.
     All regular income counts as coming from children. Payroll, rent and the rest hold still. */
  function kidMath(lines, T, kids, cap, vary) {
    const idx = []; for (let i = Math.max(0, T - 2); i <= T; i++) if (lines.some(l => l.act[i])) idx.push(i);
    const avg = f => (idx.length ? lines.filter(f).reduce((p, l) => p + idx.reduce((q, i) => q + l.act[i], 0), 0) / idx.length : 0);
    const moves = l => l.sign < 0 && (vary && vary[l.key] != null ? vary[l.key] : l.perKid);
    const tu = lines.some(l => l.section === 'income' && /tuition/i.test(l.name));
    const r = { idx, kids, cap, inc: avg(l => l.section === 'income'), other: avg(l => l.section === 'otherIncome'), tuition: avg(l => l.section === 'income' && (!tu || /tuition/i.test(l.name))),
      varc: avg(moves), pay: avg(l => l.pay), wage: avg(l => l.pay && !/benefit|insurance|401|workers/i.test(norm(l.name))), cost: avg(l => l.sign < 0) };
    r.fixed = r.cost - r.varc; r.profit = r.inc + r.other - r.cost;
    if (kids > 0) { r.incPer = r.inc / kids; r.varPer = r.varc / kids; r.each = r.incPer - r.varPer; r.even = r.each > 0 ? Math.max(0, Math.ceil((r.fixed - r.other) / r.each - 1e-9)) : null; if (cap > 0) { r.open = Math.max(0, cap - kids); r.worth = r.open * r.each; r.full = kids / cap; } }
    return r;
  }
  // p: {kids: more children, tuition %, wage %, teachers, teacherCost a month}. Each step builds on the one before, so they add up exactly.
  function whatIf(r, p) {
    const n = r.kids + p.kids, a = p.kids * r.each, b = r.tuition * (n / r.kids) * p.tuition / 100, w = -r.wage * p.wage / 100, t = -p.teachers * p.teacherCost;
    return { kids: n, steps: [a, b, w, t], change: a + b + w + t, profit: r.profit + a + b + w + t };
  }
  // good = helps profit. dollars over (or under) budget, and whether it needs a look
  function variance(l, i0, i1, lim) {
    let a = 0, b = 0; if (i0 === 0 && i1 > 0 && i1 === l.thru) { a = l.ya; b = l.yb; } else for (let i = i0; i <= i1; i++) { a += l.act[i]; b += l.bud[i]; }
    const d = a - b, p = b ? d / Math.abs(b) : null, good = d * l.sign >= 0;
    return { a, b, d, p, good, flag: Math.abs(d) >= lim.usd && (p == null || Math.abs(p) >= lim.pct / 100) };
  }
  const sum = (lines, f) => lines.reduce((p, l) => p + f(l), 0);
  const api = { together, headerLines, kidMath, whatIf, parseAll, dropTotals, pairSchools, canon, norm, MONTHS, SECTIONS, SECNAME, isIncome, parseMonth, monthLabel, parseGrid, parseCSV, combine, model, variance, sum, entityName, num };
  if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(typeof window !== 'undefined' ? window : globalThis);
