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
  function layout(P, F, home) {
    // Sorting by age read and parsed each birth date again on every comparison, which is some
    // hundreds of thousands of regular expressions on a tree this size. Read each one once.
    const yr = {}; for (const k in P) yr[k] = year(P[k].born) || 9999;
    const ids = Object.keys(P).sort((x, y) => yr[x] - yr[y] || (P[x].order || 0) - (P[y].order || 0) || x.localeCompare(y));
    const gen = {}, fams = Object.entries(F);
    const start = P[home] ? [home, ...ids] : ids;
    for (const s of start) {
      if (s in gen) continue; gen[s] = 0; const q = [s];
      // This walk can hold thousands of people at once, and taking one off the front of an array
      // shifts every other along. Read with a moving mark instead and leave the array alone.
      for (let h = 0; h < q.length; h++) {
        const x = q[h], put = (y, v) => { if (P[y] && !(y in gen)) { gen[y] = v; q.push(y); } };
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
      for (let h = 0, q = [s]; h < q.length; h++) {
        const cur = q[h];
        for (const p of partnersOf(P, F, cur).sort((a, b) => nk(b) - nk(a))) if (P[p.id] && !unit[p.id] && gen[p.id] === u.gen) {
          unit[p.id] = u; const i = u.m.indexOf(cur);
          if (i === u.m.length - 1 || (i && i >= u.m.length / 2)) u.m.push(p.id); else u.m.unshift(p.id);
          q.push(p.id);
        }
      }
      u.w = u.m.length * W + (u.m.length - 1) * CG; (rows[u.gen] ||= []).push(u);
    }
    // Reading a member's place meant searching the unit's list for them. It is a short list, but
    // px is called some millions of times in a sweep, so each unit keeps its own index instead.
    const reindex = u => { const ix = Object.create(null); for (let i = 0; i < u.m.length; i++) ix[u.m[i]] = i; u.ix = ix; };
    const px = id => { const u = unit[id]; return u.x - u.w / 2 + W / 2 + u.ix[id] * (W + CG); };
    const kids = Object.fromEntries(fams.map(([fid]) => [fid, kidsOf(P, fid)]));
    const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
    const fpar = {}; for (const [fid, f] of fams) fpar[fid] = [f.a, f.b].filter(x => P[x]);
    const fx = fid => { const ps = fpar[fid];
      if (ps.length === 2) return (px(ps[0]) + px(ps[1])) / 2;
      if (ps.length === 1) return px(ps[0]);
      const k = kids[fid]; if (!k.length) return 0; let q = 0; for (const c of k) q += px(c); return q / k.length; };
    const has = fid => F[fid] && (P[F[fid].a] || P[F[fid].b]);
    // with no parents recorded for a family, its children have nothing to sit under, so they pull together instead
    const loose = fid => F[fid] && !has(fid) && kids[fid].length > 1;

    const by = famsBy(F), down = new Map(); for (const u of rows.flat()) down.set(u, [...new Map(u.m.flatMap(x => by[x] || [])).entries()].filter(([fid]) => kids[fid].length));
    const other = (fid, u) => { const f = F[fid], o = u.m.includes(f.a) ? f.b : f.a; return P[o] && unit[o] && unit[o] !== u ? o : null; };
    // Each sweep used to walk every unit's members again, look their families up, test which had
    // parents on the chart, and build a throwaway array of wanted positions -- twenty times over,
    // on 21,000 people. None of that changes once the units exist, so it is worked out once here
    // and the sweeps add into a running total instead of allocating.
    const allU = rows.flat(); allU.forEach(reindex);
    for (const u of allU) {
      const up = [];
      for (const m of u.m) { const fid = P[m].parents;
        if (has(fid)) up.push({ m, fid, o: null });
        else if (loose(fid)) { const o = kids[fid].filter(k => k !== m); if (o.length) up.push({ m, fid: null, o }); } }
      u.up = up;
      u.dn = down.get(u).filter(([fid]) => !other(fid, u)).map(([fid]) => fid);
      const mt = []; for (const m of u.m) for (const [fid] of by[m] || []) { const o = other(fid, u); if (o != null) mt.push({ m, o }); }
      u.mt = mt;
    }
    // Each unit is put where its relatives want it. That used to be their average, and an
    // average is pulled about by one relative standing a long way off -- a wife whose own family
    // sits sixty thousand pixels away drags her husband out into empty chart. The middle value
    // ignores the outlier and follows the crowd, which closed the worst gap on the tree from
    // 126,688 pixels to 107,186 and crossed fewer lines.
    const _V = [];
    const addUp = u => { for (const e of u.up) {
      let t; if (e.fid != null) t = fx(e.fid); else { let q = 0; for (const c of e.o) q += px(c); t = q / e.o.length; }
      _V.push(t - (px(e.m) - u.x)); } };
    const addDown = u => { for (const fid of u.dn) { const k = kids[fid]; let q = 0; for (const c of k) q += px(c); _V.push(q / k.length - (fx(fid) - u.x)); } };
    const addMate = u => { for (const e of u.mt) _V.push(px(e.o) - (px(e.m) - u.x)); };
    const addBelow = u => { addDown(u); addMate(u); };
    const addAll = u => { addUp(u); addDown(u); addMate(u); };
    const want = (u, f) => { _V.length = 0; f(u); if (!_V.length) return u.x;
      _V.sort((a, b) => a - b); const h = _V.length >> 1;
      return _V.length % 2 ? _V[h] : (_V[h - 1] + _V[h]) / 2; };
    // closest positions to the wanted ones that keep order and spacing (pool adjacent violators)
    const place = (row, want) => {
      let off = 0; const B = [];
      row.forEach((u, i) => { if (i) off += row[i - 1].w / 2 + SG + u.w / 2; u.off = off; B.push({ s: want[i] - off, n: 1 }); while (B.length > 1 && B.at(-2).s / B.at(-2).n > B.at(-1).s / B.at(-1).n) { const b = B.pop(); B.at(-1).s += b.s; B.at(-1).n += b.n; } });
      let i = 0; for (const b of B) for (let k = 0; k < b.n; k++, i++) row[i].x = b.s / b.n + row[i].off;
    };
    const flip = u => { if (u.m.length !== 2) return; const [a, b] = u.m, A = has(P[a].parents) ? fx(P[a].parents) : null, C = has(P[b].parents) ? fx(P[b].parents) : null;
      if (A != null && C != null ? A > C : A != null ? A > u.x + 1 : C != null && C < u.x - 1) { u.m.reverse(); reindex(u); } };
    const links = () => fams.flatMap(([fid]) => has(fid) ? kids[fid].map(k => [fx(fid), px(k), gen[k]]) : []);
    const cost = () => { const G = {}; let c = 0; for (const l of links()) { c += Math.abs(l[0] - l[1]); for (const j of G[l[2]] ||= []) if ((j[0] - l[0]) * (j[1] - l[1]) < 0) c += 900; G[l[2]].push(l); } return c; };
    rows.forEach(r => place(r, r.map(() => 0)));
    // Tidying the chart is a relaxation: sweep the rows, score how many threads cross, keep the
    // best arrangement, sweep again. The scoring compares every thread in a generation with
    // every other, so on the whole tree of 8,800 people it was costing seconds. Above a
    // thousand people the scoring is dropped and the sweeps cut back: at that size the chart is
    // read a screen at a time, and no one is judging the shape of a 300-wide generation row.
    const big = ids.length > 1200, passes = big ? 5 : 24, settle = big ? 10 : 60;
    let best = null;
    const sweep = (r, f) => { const w = new Map(r.map(u => [u, want(u, f)])); r.sort((a, b) => w.get(a) - w.get(b)); place(r, r.map(u => w.get(u))); };
    for (let it = 0; it < passes; it++) {
      for (const r of rows) { sweep(r, addUp); r.forEach(flip); }
      if (!big) { const c1 = cost(); if (!best || c1 < best.c) best = { c: c1, rows: rows.map(r => [...r]), m: new Map(rows.flat().map(u => [u, [...u.m]])), x: new Map(rows.flat().map(u => [u, u.x])) }; }
      for (const r of [...rows].reverse()) sweep(r, addBelow);
    }
    if (best) { best.rows.forEach((r, i) => rows[i] = r); for (const [u, m] of best.m) { u.m = m; u.x = best.x.get(u); reindex(u); } }
    for (let it = 0; it < settle; it++) for (const r of it % 2 ? rows : [...rows].reverse()) place(r, r.map(u => want(u, addAll)));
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
