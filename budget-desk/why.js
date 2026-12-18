// Drafts a likely reason for every line that's off budget, the way an analyst would dig through a P&L.
// Plain rules, no AI. Every sentence is built from numbers in the files, so it can be checked.
(function (root) {
  'use strict';
  const C = root.Core || require('./core.js');
  const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const sum = a => a.reduce((p, q) => p + q, 0), abs = Math.abs;
  const med = a => { const s = a.slice().sort((p, q) => p - q), n = s.length; return !n ? 0 : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  const usd = n => (n < 0 ? '−' : '') + '$' + Math.round(abs(n)).toLocaleString('en-US');
  // "about $4,800": rounded, because it describes a typical month
  const about = n => { const a = abs(n), s = a >= 20000 ? 500 : a >= 2000 ? 100 : a >= 200 ? 10 : 1; return 'about ' + usd(Math.sign(n) * Math.round(a / s) * s); };
  const and = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const near = (a, b, t) => abs(a - b) <= t;

  /* ---------- the transaction list ----------
     QuickBooks "Transaction Detail by Account", "Profit and Loss Detail" or "General Ledger", or any sheet with a date, an account and an amount. */
  const HEAD = {
    date: /^(transaction )?date$/i, name: /^(name|vendor|payee|source name|customer|vendor name|customer\/vendor|supplier)$/i, memo: /^(memo|description|memo\/description|details?|notes?)$/i,
    cls: /^(class|location|school|department|site|center)( full name)?$/i, acct: /^((distribution )?account|category|gl account|account name)( full name)?$/i,
    amt: /^amount( \(?usd\)?)?$/i, dr: /^debit$/i, cr: /^credit$/i, num: /^(num|no\.?|ref|number|doc(ument)? ?(no|num)\.?)$/i, type: /^(type|transaction type)$/i
  };
  const A1 = (r, c) => { let t = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) t = String.fromCharCode(65 + (n - 1) % 26) + t; return t + (r + 1); };
  function day(v) {
    if (v instanceof Date && !isNaN(v)) return [v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()];
    const s = String(v == null ? '' : v).trim(); let m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})$/);
    if (m && +m[1] >= 1 && +m[1] <= 12) return [m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1] - 1, +m[2]];
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? [+m[1], +m[2] - 1, +m[3]] : null;
  }
  // rows as the P&L reader gets them: arrays of {v, f, i}. Returns null when it isn't a transaction list.
  function readTx(rows, file, sheet) {
    const raw = x => (x ? x.v : null), str = v => (v == null || v instanceof Date ? '' : String(v).trim().replace(/\s+/g, ' '));
    let h = -1, at = null;
    for (let r = 0; r < Math.min(rows.length, 30) && h < 0; r++) {
      const f = {}; Array.from(rows[r] || [], raw).forEach((v, c) => { const t = str(v); if (t) for (const k in HEAD) if (f[k] == null && HEAD[k].test(t)) { f[k] = c; break; } });
      if (f.date != null && (f.amt != null || f.dr != null || f.cr != null)) { h = r; at = f; }
    }
    if (h < 0) return null;
    const list = [], stack = [], used = new Set(Object.values(at)), val = x => (x == null ? null : C.num(raw(x)));
    for (let r = h + 1; r < rows.length; r++) {
      const row = rows[r] || [], d = day(raw(row[at.date]));
      if (!d) { // an account heading, or the total under one
        let label = '', col = 0, pad = 0; for (let c = 0; c < Math.max(...used) + 1; c++) { const t = str(raw(row[c])); if (t && C.num(raw(row[c])) == null) { label = t; col = c; pad = (row[c].i || 0) + String(row[c].v).match(/^[\s\u00a0]*/)[0].length / 3; break; } }
        if (!label || /^(beginning|opening|ending) balance/i.test(label)) continue;
        const tot = /^total\b/i.test(label), ind = col + pad; while (stack.length && stack[stack.length - 1].ind >= ind) stack.pop();
        if (!tot) stack.push({ ind, name: label }); continue;
      }
      const a = at.amt != null ? val(row[at.amt]) : null, amt = a != null ? a : (val(row[at.dr]) || 0) - (val(row[at.cr]) || 0); if (!amt) continue;
      const acct = at.acct != null && str(raw(row[at.acct])) || (stack.length ? stack[stack.length - 1].name : ''); if (!acct) continue;
      const g = k => (at[k] == null ? '' : str(raw(row[at[k]])));
      list.push({ y: d[0], i: d[1], d: d[2], acct: acct.split(':').pop().trim(), cls: g('cls').split(':').pop().trim(), name: g('name'), memo: g('memo'), num: g('num'), amt, cell: A1(r, at.amt != null ? at.amt : at.dr != null && val(row[at.dr]) ? at.dr : at.cr) });
    }
    return list.length >= 3 ? { tx: list, file, sheet: sheet || '' } : null;
  }
  const W = { ave: 'avenue', st: 'street', rd: 'road', blvd: 'boulevard', ctr: 'center', sch: 'school' }, tok = s => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map(t => W[t] || t).filter(t => !/^(school|center|campus|the|location|academy|preschool)$/.test(t)), sub = (p, q) => p.length && p.every(t => q.includes(t));
  // Which school each transaction belongs to: its class, or else the name of the file or tab
  function place(parts, ents) {
    const T = ents.map(e => [e, tok(e)]), hit = s => { const t = tok(s || ''); if (!t.length) return null; const g = T.filter(([, q]) => sub(q, t) || sub(t, q)); return g.length === 1 ? g[0][0] : null; }, memo = new Map();
    const find = s => { if (!memo.has(s)) memo.set(s, hit(s)); return memo.get(s); };
    return parts.flatMap(p => p.tx.map(t => ({ ...t, file: p.file, sheet: p.sheet, e: t.cls ? find(t.cls) : find(p.sheet) || find(p.file.replace(/\.[a-z0-9]+$/i, '')) || (ents.length === 1 ? ents[0] : null) })));
  }
  // One school's transactions for one account, as {i: month, amt, ...} for one year, with the sign turned to match the P&L
  function forLine(all, e, l, y) {
    const n = C.norm(l.name), g = all.filter(t => t.e === e && t.y === y && C.norm(t.acct) === n); if (!g.length) return [];
    const by = {}; g.forEach(t => { by[t.i] = (by[t.i] || 0) + t.amt; }); const k = Object.keys(by), flip = sum(k.map(i => by[i] * l.act[i])) < 0;
    return flip ? g.map(t => ({ ...t, amt: -t.amt })) : g;
  }

  // The other account a vendor is usually under. With a month, the bill itself if it's sitting in another account that month
  function homes(all, e, l, y) {
    const n = C.norm(l.name), by = new Map(); all.forEach(t => { const k = t.name; if (!k) return; if (!by.has(k)) by.set(k, []); by.get(k).push(t); });
    return (who, T) => { const g = (by.get(who) || []).filter(t => C.norm(t.acct) !== n); if (T != null) { const t = g.filter(t => t.e === e && t.y === y && t.i === T).sort((p, q) => abs(q.amt) - abs(p.amt))[0]; return t ? { acct: t.acct, amt: abs(t.amt) } : null; }
      const c = {}; g.forEach(t => { c[t.acct] = (c[t.acct] || new Set()).add(t.e + t.y + '|' + t.i); }); const b = Object.keys(c).sort((p, q) => c[q].size - c[p].size)[0]; return b && c[b].size >= 2 ? { acct: b } : null; };
  }

  /* ---------- the digging ----------
     x: {l: the line, T: month index, lines: every line at this school, peers: the same line at other schools with their income, loaded: months with actuals,
         tx: this line's transactions, txMonths: months the list covers for this school, ly: last year's 12 months or null, kids: {month: children} or null} */
  function explain(x) {
    const { l, T } = x, inc = l.sign > 0, cur = l.act[T], bud = l.bud[T], d = cur - bud, up = d > 0, mon = FULL[T];
    const P = x.loaded.filter(i => i < T), last = P.slice(-6), hist = last.map(i => l.act[i]), prev = P.includes(T - 1) ? T - 1 : null;
    const usual = hist.length >= 2 ? med(hist) : null, m = usual == null ? null : cur - usual, same = m != null && m * d > 0, bill = inc ? 'payment' : 'bill';
    // "Just timing" only if the year can really land on budget: the total gap is small or is this same gap, and no month goes below zero
    const fit = k => { if (k !== 'time') return k; const g = l.ya - l.yb, left = 11 - T; return (abs(g) <= .6 * abs(d) || abs(g - d) <= .6 * abs(d)) && (!left || l.bud.slice(T + 1).every(b => b - g / left >= 0)) ? 'time' : 'once'; };
    const say = (kind, text, pick) => ({ kind, text, pick: pick ? fit(pick) : null });
    const pat = pattern(), got = x.tx && x.tx.length ? bills() : null;
    if (got) { if (!got.pick && pat.pick) got.pick = pat.pick; return got; }
    return pat;

    function bills() {
      const now = x.tx.filter(t => t.i === T), Q = x.txMonths.filter(i => i < T).slice(-6), since = Q.length ? FULL[Q[0]] : '';
      if (now.length ? abs(sum(now.map(t => t.amt)) - cur) > Math.max(5, .4 * abs(cur)) : abs(cur) > 5) return null; // the list doesn't cover this number
      const V = new Map(), who = t => t.name || t.memo || 'No name'; x.tx.forEach(t => { if (t.i !== T && !Q.includes(t.i)) return; const k = who(t); if (!V.has(k)) V.set(k, { k, now: 0, list: [], was: Q.map(() => 0) }); const v = V.get(k); if (t.i === T) { v.now += t.amt; v.list.push(t); } else v.was[Q.indexOf(t.i)] += t.amt; });
      const vs = [...V.values()]; vs.forEach(v => { v.base = Q.length ? sum(v.was) / Q.length : 0; v.seen = v.was.filter(a => abs(a) > .5).length; v.typ = med(v.was.filter(a => abs(a) > .5)); v.list.sort((p, q) => abs(q.amt) - abs(p.amt)); });
      const on = t => `${FULL[t.i]} ${t.d}`, memo = t => (t.memo && t.memo !== t.name ? ` (${t.memo.length > 44 ? t.memo.slice(0, 42).trim() + '...' : t.memo})` : ''), one = t => `${who(t)}, ${usd(t.amt)} on ${on(t)}${memo(t)}`;
      if (Q.length) {
        if (up && !inc) for (const v of vs) { // the same vendor and amount twice within ten days, when that isn't normal
          const L = v.list.slice().sort((p, q) => p.d - q.d), i = L.findIndex((t, j) => j && near(t.amt, L[j - 1].amt, .005) && t.d - L[j - 1].d <= 10 && t.amt >= 50);
          if (i > 0 && L[i].amt >= .3 * d && !x.tx.some((t, a) => t.i !== T && who(t) === v.k && x.tx.some((u, b) => b > a && u.i === t.i && who(u) === v.k && near(u.amt, t.amt, .005)))) return say('bill', `${v.k} shows up twice for ${usd(L[i].amt)}, on ${on(L[i - 1])} and ${on(L[i])}. It may have been entered twice.`, 'once');
        }
        if (up && Q.includes(T - 1)) for (const v of vs) { // nothing last month, about two months' worth now
          if (v.seen >= 1 && v.seen >= (Q.length - 1) / 2 && abs(v.was[Q.length - 1]) < .25 * v.typ && v.list.length >= 2 && v.now >= 1.5 * v.typ && v.now - v.typ >= .4 * d) return say('timing', `${v.k} has ${v.list.length === 2 ? 'two' : v.list.length} ${bill}s in ${mon}, on ${and(v.list.slice().sort((p, q) => p.d - q.d).map(on))}, and none in ${FULL[T - 1]}. ${FULL[T - 1]}'s ${bill} looks like it landed in ${mon}.`, 'time');
        }
        if (!up) { const z = vs.filter(v => abs(v.now) < .5 && Q.length >= 2 && v.seen >= Math.ceil(Q.length * 2 / 3) && v.typ >= .3 * abs(d)).sort((p, q) => q.typ - p.typ)[0]; if (z) { const el = x.home && x.home(z.k, T); if (el && near(el.amt, abs(d), .5 * abs(d))) return say('coding', `There's no ${z.k} here in ${mon}, and it's usually ${about(z.typ)} a month. A ${usd(el.amt)} ${bill} from them is under ${bare(el.acct)} instead, so it may be coded to the wrong account.`, 'once'); } if (z) return say('timing', `There's no ${bill} from ${z.k} in ${mon}. It's usually ${about(z.typ)} a month, so it may still be coming.`, 'time'); }
        const g = same && abs(m) >= .35 * abs(d) ? m : null;
        if (g) {
          const s = Math.sign(g), z = vs.map(v => ({ ...v, add: s * (v.now - v.base) })).filter(v => v.add > 0).sort((p, q) => q.add - p.add), pick = []; let t = 0;
          for (const v of z) { if (pick.length >= 3 || t >= .9 * abs(g) || v.add < .12 * abs(g)) break; pick.push(v); t += v.add; }
          if (pick.length && pick[0].add >= .25 * abs(g)) {
            const fresh = pick.every(v => !v.seen), share = Math.min(100, Math.round(t / abs(g) * 100));
            if (up) {
              const f0 = pick[0], el = !f0.seen && pick[0].add >= .6 * abs(g) && x.home && x.home(f0.k); // a vendor that normally lives in another account
              if (el) return say('coding', `${one(f0.list[0])}. They're usually under ${bare(el.acct)}, so this may be coded to the wrong account.`, 'once');
              const B = pick.flatMap(v => (v.seen ? [] : v.list.slice(0, 2))).sort((p, q) => abs(q.amt) - abs(p.amt)).slice(0, 3), R = pick.filter(v => v.seen);
              const a = B.length === 1 ? `${who(B[0])}, ${usd(B[0].amt)} on ${on(B[0])}${memo(B[0])}.` : B.length ? `${B.length === 2 ? 'Two' : 'Three'} ${inc ? 'payments' : 'charges'} explain most of it: ${B.map(one).join('; ')}.` : '';
              const b = R.length ? `${and(R.map(v => `${v.k} came to ${usd(v.now)}, up from ${about(v.base)} a month`))}.` : fresh ? ` ${B.length === 1 ? "It isn't" : B.length === 2 ? "Neither is" : 'None of them are'} in any month back to ${since}${inc ? '' : `, so ${B.length === 1 ? 'it looks' : 'they look'} one-time`}.` : '';
              return say('bill', (a + (a && R.length ? ' ' : '') + b).trim(), fresh ? 'once' : null);
            }
            const v = pick[0]; return say('bill', `${v.k} came to ${usd(v.now)}, down from ${about(v.base)} a month. That's ${share >= 90 ? 'nearly all' : share + '%'} of the drop.`, null);
          }
        }
      } else if (now.length) { const B = now.slice().sort((p, q) => abs(q.amt) - abs(p.amt)).slice(0, 2); if (up && B[0].amt >= .4 * d) return say('bill', `The biggest ${inc ? 'payments' : 'charges'} in ${mon}: ${B.map(one).join('; ')}. Add earlier months of transactions to see if that's normal.`, null); }
      if (pat.kind !== 'none') { const top = vs.filter(v => v.now > 0).sort((p, q) => q.now - p.now)[0]; if (top && top.now >= .5 * cur && !inc && pat.kind !== 'follows') return { ...pat, text: `${pat.text} ${top.now >= .98 * cur ? `It's all ${top.k}` : `Most of it is ${top.k}, ${usd(top.now)} in ${mon}`}.` }; }
      return null;
    }

    function pattern() {
      const V = i => l.act[i] - l.bud[i], per = 'a month', lower = up ? 'over' : 'under', hi = up ? 'up' : 'down';
      const budY = l.bud.some(b => abs(b) > .5), also = peers();
      const plus = r => (also && r.kind !== 'none' ? { ...r, text: r.text + ' ' + also } : r);
      if (!budY) return usual && abs(usual) > .5 ? say('budget', `There's no budget for this account this year, and it runs ${about(usual)} ${per}. ${FULL[T] === 'December' ? 'It' : 'Next year\'s budget'} needs a line for it.`, 'keep') : say('budget', "There's no budget for this account this year. It may be new, or coded to the wrong account.", 'once');
      // nothing booked, but there usually is
      if (usual != null && abs(cur) < .02 * abs(usual) && abs(usual) >= .4 * abs(d) && hist.filter(v => abs(v) > .5).length >= hist.length * .8) return say('timing', `Nothing was booked in ${mon}. It's usually ${about(usual)} ${per}, so a ${bill} may be missing or late.`, 'time');
      // an account with nothing in it until now
      if (hist.length >= 3 && P.every(i => abs(l.act[i]) < 1) && abs(cur) > 1) return plus(say('new', `This is the first amount booked here this year. It could be a yearly ${bill}, something new, or the wrong account.`, 'once'));
      // last month was short by about what this month is over, or the other way around
      if (prev != null && P.length >= 3) {
        const rest = med(P.slice(0, -1).slice(-6).map(i => l.act[i])), a = l.act[prev] - rest, b = cur - rest;
        if (a * b < 0 && b * d > 0 && abs(b) >= .5 * abs(d) && abs(a + b) <= .35 * abs(b)) return say('timing', `${FULL[prev]} was ${usd(abs(a))} ${a < 0 ? 'below' : 'above'} a normal month and ${mon} is ${usd(abs(b))} ${b < 0 ? 'below' : 'above'}. Together they come out about right, so ${b > 0 ? `${FULL[prev]}'s ${bill} probably landed in ${mon}` : `some of ${mon}'s probably landed in ${FULL[prev]}`}.`, 'time');
      }
      // the same amount missing from another account
      if (m == null || (same && abs(m) >= .5 * abs(d))) {
        const z = x.lines.filter(o => o !== l && o.key !== l.key && o.sign === l.sign && !o.pay === !l.pay).map(o => ({ o, v: o.act[T] - o.bud[T], u: P.length >= 2 ? o.act[T] - med(last.map(i => o.act[i])) : null })).filter(q => q.v * d < 0 && near(abs(q.v), abs(d), Math.max(60, .12 * abs(d))) && (q.u == null ? abs(q.v) >= .5 * abs(q.o.bud[T]) : q.u * q.v > 0 && abs(q.u) >= .5 * abs(q.v))).sort((p, q) => abs(abs(p.v) - abs(d)) - abs(abs(q.v) - abs(d)))[0];
        if (z) return say('coding', `${bare(z.o.name)} is ${usd(abs(z.v))} ${z.v < 0 ? 'under' : 'over'} budget, almost the same amount. One of the two may be coded to the wrong account.`, 'once');
      }
      // payroll taxes and benefits go where wages go
      if (l.pay && /tax|benefit|fica|workers/i.test(l.name)) {
        const w = x.lines.filter(o => o.pay && /wage|salar|teacher|staff/i.test(o.name) && !/tax|benefit/i.test(o.name)), wn = sum(w.map(o => o.act[T])), wd = sum(w.map(o => o.act[T] - o.bud[T]));
        const r = wn ? cur / wn : 0, ur = P.length >= 2 ? med(last.map(i => l.act[i] / (sum(w.map(o => o.act[i])) || 1))) : null;
        if (w.length && wd * d > 0 && abs(wd) > abs(d) && ur && near(r, ur, .08 * ur)) { const top = w.slice().sort((p, q) => abs(q.act[T] - q.bud[T]) - abs(p.act[T] - p.bud[T]))[0]; return say('follows', `It moves with wages. It's ${(r * 100).toFixed(1)}% of wages, the same as usual, and wages are ${usd(abs(wd))} ${wd > 0 ? 'over' : 'under'}.`, explain({ ...x, l: top, tx: null, peers: [] }).pick || 'keep'); }
      }
      // children enrolled
      if (inc && x.kids && x.kids[T] && /tuition|fee|subsid/i.test(l.name)) { const k = P.filter(i => x.kids[i]); if (k.length) { const was = x.kids[k[k.length - 1]], c = x.kids[T] - was; if (c * d > 0 && abs(c) >= .02 * was) return plus(say('children', `Enrollment went from ${was} to ${x.kids[T]} children since ${FULL[k[k.length - 1]]}, and this moved with it.`, 'keep')); } }
      // a new level that has held for three months or more, measured against budget so the season doesn't get in the way
      const M = P.concat(T), all = M.map(V), dir = v => (v > 0 ? 'over' : 'under');
      if (P.length >= 5) {
        const sse = a => { const c = sum(a) / a.length; return sum(a.map(v => (v - c) ** 2)); }, s0 = sse(all); let best = null;
        for (let j = 2; j <= M.length - 3; j++) { const a = all.slice(0, j), b = all.slice(j), s = sse(a) + sse(b), va = sum(a) / a.length, vb = sum(b) / b.length, g = vb - va; if (g * d > 0 && vb * d > 0 && abs(g) >= .5 * abs(d) && s0 > 0 && s <= .4 * s0 && b.every(v => v * d > 0) && (!best || s < best.s)) best = { j, s, va, vb }; }
        if (best) return plus(say('step', `It's run ${about(abs(best.vb))} ${per} ${lower} budget since ${FULL[M[best.j]]}. Before that it was ${abs(best.va) < .35 * abs(best.vb) ? 'close to budget' : `${about(abs(best.va))} ${dir(best.va)}`}. That usually means ${cause(l, up, inc)}.`, 'keep'));
      }
      // a month unlike the others
      if (m != null && same && hist.length >= 3 && abs(m) >= .5 * abs(d)) {
        const dev = med(hist.map(v => abs(v - usual))), M = P.filter(i => (l.act[i] - usual) * m > 0 && abs(l.act[i] - usual) >= .5 * abs(m));
        if (abs(m) >= Math.max(3.5 * dev, .12 * abs(usual))) {
          const ly = x.ly && x.ly[T] && P.length ? (() => { const u = med(P.slice(-6).map(i => x.ly[i]).filter(Boolean)); return u && (x.ly[T] - u) * m > 0 && abs(x.ly[T] - u) >= .5 * abs(m); })() : false;
          if (ly) return plus(say('season', `${mon} is ${usd(abs(m))} ${m > 0 ? 'above' : 'below'} a normal month, and it did the same last ${mon}. It looks seasonal, and the budget doesn't show it.`, 'once'));
          if (M.length) return plus(say('uneven', `${mon} is ${usd(abs(m))} ${m > 0 ? 'above' : 'below'} a normal month (${about(usual)}). It also jumped in ${and(M.slice(-2).map(i => FULL[i]))}, so this account comes in bursts.`, 'once'));
          return plus(say('spike', `${mon} is ${usd(abs(m))} ${m > 0 ? 'above' : 'below'} a normal month (${about(usual)}). No other month this year came close, so it looks one-time.`, 'once'));
        }
      }
      // off the same way month after month
      let k = 0; for (let j = P.length; j >= 0; j--) { const i = j === P.length ? T : P[j]; if (V(i) * d > 0 && abs(V(i)) >= .25 * abs(d)) k++; else break; }
      if (k >= 3) { const a = P.concat(T).slice(-k), g = sum(a.map(V)) / k; return plus(say('budget', `It's been ${lower} budget ${k === P.length + 1 && k > 3 ? `every month ${P[0] === 0 ? 'this year' : `since ${FULL[P[0]]}`}` : `${k} months in a row`}, by ${about(abs(g))} ${per}. The budget looks too ${up ? 'low' : 'high'}.`, 'keep')); }
      const avg = sum(all) / all.length, hit = all.filter(v => v * d > 0).length;
      if (P.length >= 5 && hit / all.length >= .7 && avg * d > 0 && abs(avg) >= .3 * abs(d)) return plus(say('budget', `It's been ${lower} budget ${hit === all.length ? (P[0] === 0 ? 'every month this year' : `every month since ${FULL[P[0]]}`) : `in ${hit} of ${all.length} months`}, by ${about(abs(avg))} ${per} on average${abs(d) > 1.5 * abs(avg) ? `, and ${mon} was the ${abs(d) >= Math.max(...all.map(abs)) - .5 ? 'biggest gap' : 'bigger side of that'}` : ''}. The budget looks too ${up ? 'low' : 'high'}.`, 'keep'));
      if (P.length >= 4) { let r = 1; for (let j = M.length - 1; j > 0 && (l.act[M[j]] - l.act[M[j - 1]]) * d > 0; j--) r++; if (r >= 4 && abs(bud - l.bud[M[M.length - r]]) < .5 * abs(cur - l.act[M[M.length - r]])) return plus(say('trend', `It has gone ${hi} ${r - 1} months in a row, from ${usd(l.act[M[M.length - r]])} in ${FULL[M[M.length - r]]} to ${usd(cur)}.`, 'keep')); }
      // the actual is normal and the budget is what moved
      if (m != null && abs(m) < .45 * abs(d)) { const b = med(l.bud.filter((v, i) => i !== T && abs(v) > .5)); if (b && (bud - b) * d < 0 && abs(bud - b) >= .5 * abs(d) && (!T || abs(bud - l.bud[T - 1]) >= .4 * abs(d))) return say('budget', `${usd(cur)} is close to a normal month. The budget is what moved: it's ${usd(bud)} in ${mon}, and ${about(b)} in most months.`, 'keep'); }
      if (!inc && m != null) { const I = i => sum(x.lines.filter(o => o.sign > 0).map(o => o.act[i])), di = I(T) - sum(x.lines.filter(o => o.sign > 0).map(o => o.bud[T])), r = cur / I(T), u = med(last.map(i => l.act[i] / I(i))); if (l.perKid && di * d > 0 && abs(di) >= abs(d) && near(r, u, .05 * u)) return say('follows', `It's the same share of income as usual (${(r * 100).toFixed(1)}%), and income is ${usd(abs(di))} ${di > 0 ? 'over' : 'under'} budget too.`, 'keep'); }
      if (l.pay && prev != null && V(prev) * d < 0 && abs(V(prev)) >= .3 * abs(d)) return say('timing', `It was ${usd(abs(V(prev)))} ${dir(V(prev))} in ${FULL[prev]} and ${usd(abs(d))} ${lower} in ${mon}. That can happen when a pay date falls in the next month.`, 'time');
      if (P.length >= 5) { const off = med(P.map(i => abs(V(i)))); if (off >= .6 * abs(d)) return say('normal', `This looks like normal movement. The line is usually off by ${about(off)} one way or the other.`, null); }
      const li = linked(); if (li) return { kind: 'linked', text: [li, also].filter(Boolean).join(' '), pick: null };
      const sh = share(); if (sh || also) return { kind: 'peers', text: [sh, also].filter(Boolean).join(' '), pick: null };
      if (m != null && abs(m) < Math.max(.04 * abs(usual), 1)) return say('small', `${mon} is close to a normal month (${about(usual)}). The gap comes from the budget for ${mon}, not a change in ${inc ? 'income' : 'spending'}.`, 'keep');
      return say('none', P.length < 2 ? `There's only ${P.length ? 'two months' : 'one month'} loaded, so there's nothing to compare it with yet. Add earlier months or the transaction list.` : inc ? `The monthly totals don't explain this one. Check enrollment, discounts and late payments in ${mon}.` : x.hasTx ? `Neither the monthly totals nor the transactions explain this one.` : `The monthly totals don't explain this one. Add the transaction list to see the ${bill}s behind it.`, null);
    }
    // what the rest of the same school says: tuition against food, wages against tuition
    function linked() {
      const D = o => o.act[T] - o.bud[T], R = o => (o.bud[T] ? D(o) / o.bud[T] : 0), r = bud ? d / bud : 0, big = re => x.lines.filter(o => re.test(o.name) && o.bud[T]).sort((p, q) => q.bud[T] - p.bud[T])[0], pct = v => (abs(v) * 100).toFixed(abs(v) < .1 ? 1 : 0) + '%';
      const tu = big(/tuition/i), fo = x.lines.filter(o => o.sign < 0 && /^(\d+\s*[·-]\s*)?(food|meals?|snacks?|groceries)\b/i.test(o.name) && o.bud[T])[0];
      if (inc && /tuition/i.test(l.name) && fo && abs(r) >= .01) return R(fo) * r > 0 && abs(R(fo)) >= .5 * abs(r) ? `Food is ${pct(R(fo))} ${R(fo) > 0 ? 'over' : 'under'} too, which points to ${up ? 'more' : 'fewer'} children than planned.` : abs(R(fo)) < .5 * abs(r) || R(fo) * r < 0 ? `Food isn't ${up ? 'up' : 'down'} with it, so it looks more like rates, discounts or ${up ? 'early' : 'late'} payments than ${up ? 'more' : 'fewer'} children.` : '';
      if (l.pay && /wage|salar|teacher|staff|payroll/i.test(l.name) && !/tax|benefit|admin/i.test(l.name) && tu && abs(r) >= .02) { const t = D(tu), s = share(), same = t * d > 0 && abs(t) >= .4 * abs(d);
        return [same ? `Tuition is ${usd(abs(t))} ${t > 0 ? 'over' : 'under'} too, so staffing may be following enrollment.` : up && t < 0 && abs(t) >= .2 * abs(d) ? `Tuition is ${usd(abs(t))} under at the same time, so staffing may not have come down with enrollment.` : up ? `Tuition isn't up to match, so it's more staff, hours or overtime than the budget planned.` : `Tuition isn't down to match, so it looks like open positions or fewer hours.`, s].filter(Boolean).join(' '); }
      return '';
    }
    // the same account at the other schools
    function peers() {
      const g = (x.peers || []).filter(p => p.bud); if (g.length < 2 || !bud) return ''; const r = abs(d / bud), n = g.filter(p => (p.act - p.bud) * d > 0 && abs((p.act - p.bud) / p.bud) >= Math.max(.02, .4 * r)).length;
      return n === g.length ? `${n === 2 ? 'Both other schools are' : `All ${n} other schools are`} ${up ? 'over' : 'under'} on it too, so it may be a company-wide change.` : n >= 3 && n / g.length >= .6 ? `${n} of the other ${g.length} schools are ${up ? 'over' : 'under'} on it too, so it may be a company-wide change.` : '';
    }
    function share() {
      if (inc) return ''; const g = (x.peers || []).filter(p => p.inc > 0 && p.act > 0), me = sum(x.lines.filter(o => o.sign > 0).map(o => o.act[T])); if (g.length < 3 || me <= 0) return '';
      const r = cur / me, u = med(g.map(p => p.act / p.inc)), f = v => (v * 100).toFixed(v < .1 ? 1 : 0) + '%'; return (r - u) * d > 0 && abs(r - u) >= .12 * u && f(r) !== f(u) ? `It's ${f(r)} of income here and about ${f(u)} at the other schools.` : '';
    }
  }
  const bare = n => n.replace(/^\d{3,6}(\.\d+)?\s*[·:.\-–]\s*(?=\S)/, '');
  function cause(l, up, inc) {
    const n = l.name;
    if (inc) return /tuition|fee/i.test(n) ? `${up ? 'more' : 'fewer'} children or a rate change` : 'a change in funding or rates';
    if (l.pay) return up ? 'a hire, a raise or more hours' : 'an open position or fewer hours';
    if (/rent|lease|insurance|software|phone|internet|utilit|electric|water|gas|subscription|service/i.test(n)) return up ? 'a new rate or contract' : 'a lower rate or a service that ended';
    return up ? 'a new vendor or a higher price' : 'a vendor or a cost that went away';
  }
  const api = { homes, readTx, place, forLine, explain, day };
  if (typeof module !== 'undefined') module.exports = api; else root.Why = api;
})(typeof window !== 'undefined' ? window : globalThis);
