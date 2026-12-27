// Pure functions: kinship and chart layout. P = {id: person}, F = {id: family}.
// person.parents is a family id; family.a and family.b are the partners' person ids.
const Tree = (() => {
  // Lookups are built once for each set of people or families, since the tree can hold thousands.
  const memo = (make, m = new WeakMap()) => o => m.get(o) || m.set(o, make(o)).get(o);
  const famsBy = memo(F => { const m = {}; for (const [fid, f] of Object.entries(F)) for (const x of new Set([f.a, f.b])) if (x) (m[x] ||= []).push([fid, f]); return m; });
  const kidsBy = memo(P => { const m = {}; for (const k in P) if (P[k].parents) (m[P[k].parents] ||= []).push(k); for (const f in m) m[f].sort(byAge(P)); return m; });
  const partnersOf = (P, F, id) => (famsBy(F)[id] || []).map(([fid, f]) => ({ fid, f, id: f.a === id ? f.b : f.a }));
  const parentsOf = (P, F, id) => { const f = F[P[id]?.parents]; return f ? [f.a, f.b].filter(x => P[x]) : []; };
  const byAge = P => (x, y) => (year(P[x].born) || 9999) - (year(P[y].born) || 9999) || (P[x].order || 0) - (P[y].order || 0) || x.localeCompare(y);
  const kidsOf = (P, fid) => [...(kidsBy(P)[fid] || [])];
  const year = s => +(/\b(1[1-9]|20)\d\d\b/.exec(s || '')?.[0] || 0);

  // id -> {d: generations up, via: the child it was reached from}
  const store = memo(() => new Map());
  function ancestors(P, F, id) {
    const st = store(P); if (st.F !== F) { st.clear(); st.F = F; } if (st.has(id)) return st.get(id);
    const m = new Map([[id, { d: 0 }]]), q = [id];
    while (q.length) { const x = q.shift(); for (const p of parentsOf(P, F, x)) if (!m.has(p)) { m.set(p, { d: m.get(x).d + 1, via: x }); q.push(p); } }
    st.set(id, m); return m;
  }
  const ord = n => ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'][n] || n + 'th';
  const times = n => ['', ' once', ' twice', ' three times'][n] || ` ${n} times`;
  const greats = n => n < 1 ? '' : n < 4 ? 'great-'.repeat(n) : `${n}×great-`;
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const g = (s, f, m, n) => s === 'f' ? f : s === 'm' ? m : n;

  function blood(P, F, from, to) {
    const A = ancestors(P, F, from), B = ancestors(P, F, to); let best = null;
    for (const [x, a] of A) { const b = B.get(x); if (b && (!best || a.d + b.d < best.a + best.b)) best = { x, a: a.d, b: b.d }; }
    // siblings recorded without any parents still share a family
    if (!best) for (const [x, a] of A) if (P[x].parents && !parentsOf(P, F, x).length) for (const [y, b] of B)
      if (x !== y && P[x].parents && P[x].parents === P[y].parents && (!best || a.d + b.d + 2 < best.a + best.b)) best = { x, y, a: a.d + 1, b: b.d + 1 };
    if (!best) return null;
    const { a, b } = best, s = P[to].sex; let t;
    const up = [], down = []; for (let k = best.x; k; k = A.get(k).via) up.unshift(k); for (let k = best.y || best.x; k; k = B.get(k).via) down.push(k);
    const path = up.concat(best.y ? down : down.slice(1));
    if (!a && !b) t = 'self';
    else if (!b) t = a === 1 ? g(s, 'mother', 'father', 'parent') : greats(a - 2) + g(s, 'grandmother', 'grandfather', 'grandparent');
    else if (!a) t = b === 1 ? g(s, 'daughter', 'son', 'child') : greats(b - 2) + g(s, 'granddaughter', 'grandson', 'grandchild');
    else {
      if (a === 1 && b === 1) t = g(s, 'sister', 'brother', 'sibling');
      else if (b === 1) t = greats(a - 2) + g(s, 'aunt', 'uncle', 'aunt or uncle');
      else if (a === 1) t = greats(b - 2) + g(s, 'niece', 'nephew', 'niece or nephew');
      else t = `${ord(Math.min(a, b) - 1).toLowerCase()} cousin${a === b ? '' : times(Math.abs(a - b)) + ' removed'}`;
      if (!best.y && P[path[a - 1]]?.parents !== P[path[a + 1]]?.parents) t = 'half-' + t;
    }
    return { t, path };
  }
  const spouse = (f, s) => f.status === 'divorced' ? g(s, 'former wife', 'former husband', 'former spouse') : f.status === 'married' ? g(s, 'wife', 'husband', 'spouse') : 'partner';
  function relation(P, F, from, to) {
    const r = blood(P, F, from, to); if (r) return { t: cap(r.t), path: r.path };
    const pick = l => l.filter(Boolean).sort((x, y) => x.path.length - y.path.length)[0];
    const viaTheirs = partnersOf(P, F, to).filter(p => P[p.id]).map(p => { const b = blood(P, F, from, p.id); return b && { t: b.t === 'self' ? spouse(p.f, P[to].sex) : `${b.t}'s ${spouse(p.f, P[to].sex)}`, path: [...b.path, to] }; });
    const viaMine = partnersOf(P, F, from).filter(p => P[p.id]).map(p => { const b = blood(P, F, p.id, to); return b && { t: `${spouse(p.f, P[p.id].sex)}'s ${b.t}`, path: [from, ...b.path] }; });
    const m = pick([...viaTheirs, ...viaMine]);
    return m ? { t: cap(m.t), path: m.path } : { t: 'Connected by marriage', path: [] };
  }

  // Share of each birth surname among a person's great-grandparents, or the nearest ancestors known, '' meaning not known.
  const woven = memo(() => new Map());
  function weave(P, F, id, up = 3) {
    const st = woven(P); if (st.F !== F) { st.clear(); st.F = F; } const k = up + id; if (!st.has(k)) st.set(k, weave1(P, F, id, up)); return st.get(k);
  }
  function weave1(P, F, id, up) {
    const own = P[id].birthSurname || '', ps = parentsOf(P, F, id);
    if (!ps.length || !up) return { [own]: 1 };
    const out = {};
    const add = (m, k) => { for (const n in m) out[n] = (out[n] || 0) + m[n] * k; };
    ps.forEach(p => add(weave(P, F, p, up - 1), .5));
    if (ps.length === 1) add({ [P[ps[0]].birthSurname === own ? '' : own]: 1 }, .5);
    // the person's own surname must have come from a parent whose surname is not recorded
    if (own && !out[own] && out[''] >= .5) { out[own] = .5; if ((out[''] -= .5) < 1e-9) delete out['']; }
    return out;
  }

  const W = 176, H = 124, CG = 84, SG = 30, RG = 112, PAD = 60;
  function layout(P, F, home, rank) {
    const ids = Object.keys(P).sort(byAge(P)), gen = {}, fams = Object.entries(F);
    const start = P[home] ? [home, ...ids] : ids;
    for (const s of start) {
      if (s in gen) continue; gen[s] = 0; const q = [s];
      while (q.length) {
        const x = q.shift(), put = (y, v) => { if (P[y] && !(y in gen)) { gen[y] = v; q.push(y); } };
        if (P[x].parents && F[P[x].parents]) { parentsOf(P, F, x).forEach(p => put(p, gen[x] - 1)); kidsOf(P, P[x].parents).forEach(k => put(k, gen[x])); }
        for (const p of partnersOf(P, F, x)) { put(p.id, gen[x]); kidsOf(P, p.fid).forEach(k => put(k, gen[x] + 1)); }
      }
    }
    const lo = Math.min(...Object.values(gen)); for (const k in gen) gen[k] -= lo;
    // a unit is a chain of partners standing side by side
    const unit = {}, rows = [];
    for (const s of ids) {
      if (unit[s]) continue; const u = { m: [s], x: 0, gen: gen[s] }; unit[s] = u;
      const nk = p => (kidsBy(P)[p.fid] || []).length;
      // every member is scanned once, so a partner added on the left still brings in their own partners
      for (const q = [s]; q.length;) {
        const cur = q.shift();
        for (const p of partnersOf(P, F, cur).sort((a, b) => nk(b) - nk(a))) if (P[p.id] && !unit[p.id] && gen[p.id] === u.gen) {
          unit[p.id] = u; const i = u.m.indexOf(cur);
          if (i === u.m.length - 1 || (i && i >= u.m.length / 2)) u.m.push(p.id); else u.m.unshift(p.id);
          q.push(p.id);
        }
      }
      u.w = u.m.length * W + (u.m.length - 1) * CG; (rows[u.gen] ||= []).push(u);
      // a couple belongs to one column: the lowest of the two, so a marriage sits on the
      // edge between the families it joins rather than being torn between them
      u.col = rank ? Math.min(...u.m.map(rank)) : 0;
    }
    const px = id => { const u = unit[id]; return u.x - u.w / 2 + W / 2 + u.m.indexOf(id) * (W + CG); };
    const kids = Object.fromEntries(fams.map(([fid]) => [fid, kidsOf(P, fid)]));
    const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
    const fx = fid => { const ps = [F[fid].a, F[fid].b].filter(x => P[x]); return ps.length ? mean(ps.map(px)) : kids[fid].length ? mean(kids[fid].map(px)) : 0; };
    const has = fid => F[fid] && (P[F[fid].a] || P[F[fid].b]);
    // with no parents recorded for a family, its children have nothing to sit under, so they pull together instead
    const loose = fid => F[fid] && !has(fid) && kids[fid].length > 1;
    const wantUp = u => u.m.flatMap(m => { const fid = P[m].parents;
      if (has(fid)) return [fx(fid) - (px(m) - u.x)];
      if (loose(fid)) { const o = kids[fid].filter(k => k !== m); return o.length ? [mean(o.map(px)) - (px(m) - u.x)] : []; }
      return []; });
    const by = famsBy(F), down = new Map(); for (const u of rows.flat()) down.set(u, [...new Map(u.m.flatMap(x => by[x] || [])).entries()].filter(([fid]) => kids[fid].length));
    const other = (fid, u) => { const f = F[fid], o = u.m.includes(f.a) ? f.b : f.a; return P[o] && unit[o] && unit[o] !== u ? o : null; };
    const wantDown = u => down.get(u).filter(([fid]) => !other(fid, u)).map(([fid]) => mean(kids[fid].map(px)) - (fx(fid) - u.x));
    const wantMate = u => u.m.flatMap(m => (by[m] || []).map(([fid]) => { const o = other(fid, u); return o == null ? null : px(o) - (px(m) - u.x); }).filter(v => v != null));
    // closest positions to the wanted ones that keep order and spacing (pool adjacent violators)
    let band = null;
    const run = (row, want) => {
      let off = 0; const B = [];
      row.forEach((u, i) => { if (i) off += row[i - 1].w / 2 + SG + u.w / 2; u.off = off; B.push({ s: want[i] - off, n: 1 }); while (B.length > 1 && B.at(-2).s / B.at(-2).n > B.at(-1).s / B.at(-1).n) { const b = B.pop(); B.at(-1).s += b.s; B.at(-1).n += b.n; } });
      let i = 0; for (const b of B) for (let k = 0; k < b.n; k++, i++) row[i].x = b.s / b.n + row[i].off;
    };
    // Each column keeps the same slice of the width in every row, so a family line reads as a
    // straight band from top to bottom instead of wandering sideways from one generation to the
    // next. A row's people are laid out as before inside their own column, then the whole group
    // is centred in that column's band.
    const place = (row, want) => {
      if (!band) return run(row, want);
      let i = 0;
      while (i < row.length) {
        let j = i; while (j < row.length && row[j].col === row[i].col) j++;
        const seg = row.slice(i, j);
        run(seg, want.slice(i, j));
        const b = band.get(row[i].col);
        if (b) {
          let lo = Infinity, hi = -Infinity;
          for (const u of seg) { lo = Math.min(lo, u.x - u.w / 2); hi = Math.max(hi, u.x + u.w / 2); }
          const d = b.at + (b.w - (hi - lo)) / 2 - lo;
          for (const u of seg) u.x += d;
        }
        i = j;
      }
    };
    const flip = u => { if (u.m.length !== 2) return; const [a, b] = u.m, A = has(P[a].parents) ? fx(P[a].parents) : null, C = has(P[b].parents) ? fx(P[b].parents) : null;
      if (A != null && C != null ? A > C : A != null ? A > u.x + 1 : C != null && C < u.x - 1) u.m.reverse(); };
    const links = () => fams.flatMap(([fid]) => has(fid) ? kids[fid].map(k => [fx(fid), px(k), gen[k]]) : []);
    const cost = () => { const G = {}; let c = 0; for (const l of links()) { c += Math.abs(l[0] - l[1]); for (const j of G[l[2]] ||= []) if ((j[0] - l[0]) * (j[1] - l[1]) < 0) c += 900; G[l[2]].push(l); } return c; };
    if (rank) {
      const need = new Map();
      for (const r of rows || []) {
        if (!r) continue;
        const by = new Map();
        for (const u of r) by.set(u.col, (by.get(u.col) || 0) + u.w + SG);
        for (const [c, w] of by) need.set(c, Math.max(need.get(c) || 0, w - SG));
      }
      band = new Map(); let at = 0;
      for (const c of [...need.keys()].sort((a, b) => a - b)) { band.set(c, { at, w: need.get(c) }); at += need.get(c) + CG * 3; }
    }
    rows.forEach(r => { r.sort((a, b) => a.col - b.col); place(r, r.map(() => 0)); });
    // Tidying the chart is a relaxation: sweep the rows, score how many threads cross, keep the
    // best arrangement, sweep again. The scoring compares every thread in a generation with
    // every other, so on the whole tree of 8,800 people it was costing seconds. Above a
    // thousand people the scoring is dropped and the sweeps cut back: at that size the chart is
    // read a screen at a time, and no one is judging the shape of a 300-wide generation row.
    const big = ids.length > 1200, passes = big ? 5 : 24, settle = big ? 10 : 60;
    let best = null;
    // Tidying may reorder a row freely inside a column, but never across columns: that is what
    // keeps each family line in its own vertical band down the chart.
    const sweep = (r, f) => { const w = new Map(r.map(u => { const v = f(u); return [u, v.length ? mean(v) : u.x]; })); r.sort((a, b) => a.col - b.col || w.get(a) - w.get(b)); place(r, r.map(u => w.get(u))); };
    for (let it = 0; it < passes; it++) {
      for (const r of rows) { sweep(r, wantUp); r.forEach(flip); }
      if (!big) { const c1 = cost(); if (!best || c1 < best.c) best = { c: c1, rows: rows.map(r => [...r]), m: new Map(rows.flat().map(u => [u, [...u.m]])), x: new Map(rows.flat().map(u => [u, u.x])) }; }
      for (const r of [...rows].reverse()) sweep(r, u => [...wantDown(u), ...wantMate(u)]);
    }
    if (best) { best.rows.forEach((r, i) => rows[i] = r); for (const [u, m] of best.m) { u.m = m; u.x = best.x.get(u); } }
    for (let it = 0; it < settle; it++) for (const r of it % 2 ? rows : [...rows].reverse()) place(r, r.map(u => { const v = [...wantUp(u), ...wantDown(u), ...wantMate(u)]; return v.length ? mean(v) : u.x; }));
    const xs = rows.flat(), left = Math.min(...xs.map(u => u.x - u.w / 2)) - PAD; xs.forEach(u => u.x -= left);
    const pos = {}; ids.forEach(i => pos[i] = { x: px(i), y: PAD + gen[i] * (H + RG) });
    const join = {}; fams.forEach(([fid, f]) => { const p = P[f.a] ? f.a : P[f.b] ? f.b : null; if (p) join[fid] = { x: fx(fid), y: pos[p].y + (P[f.a] && P[f.b] ? H / 2 : H) }; else if (kids[fid].length) join[fid] = { x: fx(fid), y: pos[kids[fid][0]].y - 46 }; });
    return { pos, join, kids, w: Math.max(...xs.map(u => u.x + u.w / 2)) + PAD, h: PAD * 2 + rows.length * (H + RG) - RG, rows: rows.length };
  }

  // Where each line of ancestry reaches back to, as shares of one person's ancestry.
  // Every line is followed to its oldest known ancestor; that person's birthplace names the country.
  const LANDS = [
    [/\b(germany|deutschland|preu|bayern|baden|hessen|sachsen|w(ü|ue)rttemberg|niedersachsen|rheinland|pfalz|palatinate|wirtzbergerland|prussia)\b/i, 'Germany'],
    [/\b(alsace|elsass|lorraine|lothringen|moselle)\b/i, 'Alsace (France)'],
    [/\b(france|frankreich)\b/i, 'France'],
    [/\b(switzerland|schweiz|suisse|bern|z(ü|ue)rich|saanen|gsteig)\b/i, 'Switzerland'],
    [/\b(ireland|irland)\b/i, 'Ireland'], [/\b(scotland)\b/i, 'Scotland'],
    [/\b(england|wales|britain)\b/i, 'England and Wales'],
    [/\b(netherlands|holland|nederland)\b/i, 'Netherlands'],
    [/\b(usa|united states|alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming)\b/i, 'America'],
  ];
  const UNTRACED = 'Not traced yet';
  const land = s => { for (const [re, name] of LANDS) if (re.test(s || '')) return name; return ''; };
  const lands = memo(() => new Map());
  function heritage(P, F, id) {
    const st = lands(P); if (st.F !== F) { st.clear(); st.F = F; }
    return walk(P, F, id, st, new Set());
  }
  function walk(P, F, id, st, seen) {
    if (st.has(id)) return st.get(id);
    if (seen.has(id)) return { [UNTRACED]: 1 };
    seen.add(id);
    const ps = parentsOf(P, F, id), out = {};
    const add = (m, k) => { for (const n in m) out[n] = (out[n] || 0) + m[n] * k; };
    if (!ps.length) {
      const l = land(P[id].birthplace);
      // a line that stops at someone born in America has not been traced to where the family came from
      out[l && l !== 'America' ? l : UNTRACED] = 1;
    } else {
      ps.forEach(q => add(walk(P, F, q, st, seen), .5));
      if (ps.length === 1) add({ [UNTRACED]: 1 }, .5);
    }
    seen.delete(id);
    for (const k in out) if (out[k] < 1e-9) delete out[k];
    st.set(id, out); return out;
  }

  return { partnersOf, parentsOf, kidsOf, relation, weave, heritage, layout, year, W, H, RG, PAD };
})();
if (typeof module !== 'undefined') module.exports = Tree;
