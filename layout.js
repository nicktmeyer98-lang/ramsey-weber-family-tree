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
  const greats = n => n < 1 ? '' : n < 2 ? 'great-' : `${n}× great-`;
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
  const spouse = (f, s) => f.status === 'divorced' || f.status === 'ended' ? g(s, 'former wife', 'former husband', 'former spouse') : f.status === 'married' ? g(s, 'wife', 'husband', 'spouse') : f.status === 'apart' ? 'former partner' : 'partner';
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
  // Two ways to set out a chart. `families` keeps each ancestor's whole family together and works
  // outwards, which is the only thing that holds up with thousands of people. `centred` puts every
  // couple straight above the child they are there for, so nothing floats off on its own, and is
  // better on a chart of a few thousand. All but the largest are laid out both ways and the better one kept.
  function layout(P, F, home) {
    const n = Object.keys(P).length;
    // a chart of one person's ancestors has its own way of being set out, however many there are
    if (P[home] && n > 60 && straight(P, F, home)) return arrange(P, F, home, false, true);
    // and so has a chart of everybody
    if (P[home] && n > CROWD) return arrange(P, F, home, false, true, true);
    const one = arrange(P, F, home, false);
    if (n > 6000 || !P[home]) return one;
    const two = arrange(P, F, home, true), cost = l => { let q = l.w * 2 + l.faint.size * 3000; for (const f in l.join) for (const k of l.kids[f]) { const d = Math.abs(l.join[f].x - l.pos[k].x); q += d + Math.max(0, d - 1200) * 2; } return q; };
    return cost(two) < cost(one) ? two : one;
  }
  const CROWD = 1200;
  // whether nearly everybody on the chart is an ancestor of the starting person
  const straight = (P, F, home) => { const up = ancestors(P, F, home); let n = 0, k = 0; for (const i in P) { n++; if (up.has(i)) k++; } return k >= n * .97; };
  function arrange(P, F, home, centred, line, crowd) {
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
    // in a crowd only the ancestors keep strictly to their rows
    const trunk = crowd ? ancestors(P, F, home) : null;
    // a unit is a chain of partners standing side by side
    const unit = {}, rows = [];
    for (const s of ids) {
      if (unit[s]) continue; const u = { m: [s], x: 0, gen: gen[s] }; unit[s] = u;
      const nk = p => (kidsBy(P)[p.fid] || []).length;
      // every member is scanned once, so a partner added on the left still brings in their own partners
      for (let h = 0, q = [s]; h < q.length; h++) {
        const cur = q[h];
        for (const p of partnersOf(P, F, cur).sort((a, b) => nk(b) - nk(a))) if (P[p.id] && !unit[p.id] && (gen[p.id] === u.gen || trunk && !trunk.has(cur) && !trunk.has(p.id))) {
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
    const fpar = {}; for (const [fid, f] of fams) fpar[fid] = [f.a, f.b].filter(x => P[x]);
    // Where a family's children hang from: between the couple. When somebody married more than
    // twice, the later partners stand beyond the earlier ones, and the middle of that couple falls
    // on top of another wife. Their children hang beside the outer partner instead.
    const fx = fid => { const ps = fpar[fid];
      if (ps.length === 2) {
        const p = px(ps[0]), q = px(ps[1]), u = unit[ps[0]];
        if (u === unit[ps[1]] && Math.abs(u.ix[ps[0]] - u.ix[ps[1]]) > 1) {
          const mid = (u.m.length - 1) / 2, out = Math.abs(u.ix[ps[0]] - mid) >= Math.abs(u.ix[ps[1]] - mid) ? 0 : 1;
          return (out ? q : p) + Math.sign(out ? p - q : q - p) * (W + CG) / 2;
        }
        return (p + q) / 2;
      }
      if (ps.length === 1) return px(ps[0]);
      const k = kids[fid]; if (!k.length) return 0; let q = 0; for (const c of k) q += px(c); return q / k.length; };
    const has = fid => F[fid] && (P[F[fid].a] || P[F[fid].b]);
    // with no parents recorded for a family, its children have nothing to sit under, so they pull together instead
    const loose = fid => F[fid] && !has(fid) && kids[fid].length > 1;
    const by = famsBy(F), allU = rows.flat(); allU.forEach(reindex);

    // ---- who stands next to whom
    // This used to be settled by shuffling every row until people stood near the average of their
    // relatives. That knows nothing of families: on the whole chart one grandparent's relatives
    // were broken into by another's 602 times. Now the order is built from the families themselves,
    // working outwards from the starting person:
    //   1. the parents, with all their children and grandchildren, stand in the middle;
    //   2. the father's people go to one side and the mother's to the other;
    //   3. each ancestor's family is finished, brothers, sisters, cousins and all, before the next
    //      one begins, so no two families are ever mixed;
    //   4. children stand together in order of age, straight under their own parents.
    const seen = new Set(), placed = [], out = { '-1': [], 0: [], 1: [] };
    const roots = [], put = (u, d, top) => { seen.add(u); placed.push(u); (out[d][u.gen] ||= []).push(u); u.ch = []; u.d = d; u.top = top || null; if (top) top.ch.push(u); else roots.push(u); };
    const turn = u => { u.m.reverse(); reindex(u); };
    const famAt = (u, fid) => { const q = fpar[fid].filter(x => unit[x] === u).map(x => u.ix[x]); return q.reduce((s, v) => s + v, 0) / q.length; };
    // a couple (or a person and everyone they married), then everyone who comes down from them
    const emit = (u, d, first, top) => {
      if (seen.has(u)) return; put(u, d, top);
      const fs = [...new Map(u.m.flatMap(x => by[x] || [])).keys()].filter(fid => kids[fid].length)
        .sort((p, q) => (q === first) - (p === first) || (famAt(u, p) - famAt(u, q)) * (d < 0 ? -1 : 1));
      for (const fid of fs) brood(fid, d, u);
    };
    const brood = (fid, d, top) => { const k = d < 0 ? [...kids[fid]].reverse() : kids[fid];
      for (const c of k) { const u = unit[c]; if (seen.has(u)) continue; if (u.m.length > 1 && (u.ix[c] > (u.m.length - 1) / 2) === d >= 0) turn(u); emit(u, d, null, top); } };
    const sibs = id => { const f = P[id].parents; return f && F[f] ? kids[f].length : 0; };
    // how many people are reached through somebody's parents, counted no further than is needed to
    // tell a small family from a large one
    const FAR = 400, reach = id => { const f0 = P[id].parents; if (!F[f0]) return 0; const u = unit[id], got = new Set(), q = [];
      const add = k => { if (P[k] && unit[k] !== u && !got.has(k) && !seen.has(unit[k])) { got.add(k); q.push(k); } };
      const fam = f => { if (F[f]) { fpar[f].forEach(add); kids[f].forEach(add); } };
      fam(f0); while (q.length && got.size < FAR) { const k = q.pop(); fam(P[k].parents); for (const [f] of by[k] || []) fam(f); } return Math.min(FAR, got.size); };
    // the family somebody was born into, and everything beyond it, on one side of what is already there
    const born = (id, d) => {
      const fid = P[id].parents; if (!F[fid]) return;
      const from = placed.length, pu = [...new Set(fpar[fid].map(x => unit[x]))].filter(u => !seen.has(u));
      for (const u of pu) {
        // the partner with the smaller family stands nearer the middle, so that the line which has
        // to pass the other's family only passes a short one
        const mid = (u.m.length - 1) / 2, pr = fpar[fid].filter(x => unit[x] === u);
        let n0 = reach(pr[0]), n1 = pr[1] ? reach(pr[1]) : n0; if (n0 === n1) { n0 = sibs(pr[0]); n1 = pr[1] ? sibs(pr[1]) : n0; }
        // earlier and later marriages make the chain longer, and the same rule has to hold there:
        // Wayne stood between Lois and her brothers until it did
        const near = pr.length === 2 && (n0 !== n1 || u.m.length === 2) ? pr[+(n0 > n1)] : null;
        if (near ? (u.ix[near] < u.ix[pr[+(pr[0] === near)]]) !== d > 0 : (famAt(u, fid) - mid) * d > 0) turn(u);
        emit(u, d, fid);
      }
      brood(fid, d);
      for (const u of pu) for (const m of d > 0 ? [...u.m] : [...u.m].reverse()) born(m, d);
      beyond(from, d);
    };
    // the families of the people who married in, once the family they married into is complete
    const beyond = (from, d) => { for (let i = from; i < placed.length; i++) { const u = placed[i];
      if (u.ok) continue; u.ok = true; // looked at once is enough: people only ever get added
      for (const m of [...u.m]) {
        for (const p of partnersOf(P, F, m)) if (P[p.id] && !seen.has(unit[p.id])) emit(unit[p.id], d);
        const f = P[m].parents; if (F[f] && (fpar[f].some(x => !seen.has(unit[x])) || kids[f].some(x => !seen.has(unit[x])))) born(m, d);
      } } };
    if (P[home] && !crowd) {
      // The couple in the middle is the nearest one with families on both sides: usually the
      // starting person's parents. If only the mother has relatives on the chart, it is her
      // parents, so that her father's family goes to the left and her mother's to the right.
      const up = i => has(P[i].parents) ? fpar[P[i].parents] : [];
      let fid = P[home].parents, c = home;
      if (!has(fid)) { c = null; if (!loose(fid)) fid = null; }
      else for (let n = 0; n < 40; n++) { const k = fpar[fid].filter(x => up(x).length); if (k.length !== 1 || up(k[0]).length < 1) break; c = k[0]; fid = P[c].parents; }
      const f = fid && fpar[fid], u = unit[f && f[0] || home], pair = f && f.length === 2 && unit[f[1]] === u;
      const man = i => /^m/i.test(P[i].sex);
      if (pair && (u.ix[f[0]] < u.ix[f[1]]) !== (man(f[0]) || !man(f[1]))) turn(u);
      const mid = pair ? famAt(u, fid) : f && f[0] ? u.ix[f[0]] - .5 : -.5;
      emit(u, 0); if (fid) brood(fid, 0); emit(unit[home], 0);
      const ms = [...u.m];
      ms.filter((_, i) => i < mid).reverse().forEach(m => born(m, -1));
      ms.filter((_, i) => i > mid).forEach(m => born(m, 1));
      beyond(0, 1);
    }
    if (!crowd) for (const id of ids) if (!seen.has(unit[id])) { const from = placed.length; emit(unit[id], 1); beyond(from, 1); }
    if (!crowd) rows.forEach((_, g) => rows[g] = [...(out[-1][g] || []).reverse(), ...(out[0][g] || []), ...(out[1][g] || [])]);

    // ---- how far apart they stand
    // The order is now fixed. Each unit asks to be where its relatives are, the middle value of
    // what they want rather than the average so that one far-off relative cannot drag it away,
    // and the row gives everyone the nearest place that keeps the order and the spacing.
    const other = (fid, u) => { const f = F[fid], o = u.m.includes(f.a) ? f.b : f.a; return P[o] && unit[o] && unit[o] !== u ? o : null; };
    for (const u of allU) {
      u.up = []; u.mt = [];
      for (const m of u.m) { const fid = P[m].parents;
        if (has(fid)) u.up.push({ m, fid });
        else if (loose(fid)) { const o = kids[fid].filter(k => k !== m); if (o.length) u.up.push({ m, o }); }
        for (const [f] of by[m] || []) { const o = other(f, u); if (o != null) u.mt.push({ m, o }); } }
      u.dn = [...new Map(u.m.flatMap(x => by[x] || [])).keys()].filter(fid => kids[fid].length && !other(fid, u));
    }
    const V = [], avg = a => { let q = 0; for (const c of a) q += px(c); return q / a.length; };
    const want = u => {
      V.length = 0;
      for (const e of u.up) V.push((e.fid ? fx(e.fid) : avg(e.o)) - (px(e.m) - u.x));
      // a couple stands over its children first and leans towards its own parents second
      for (const fid of u.dn) { const t = avg(kids[fid]) - (fx(fid) - u.x); V.push(t, t); }
      for (const e of u.mt) V.push(px(e.o) - (px(e.m) - u.x));
      if (!V.length) return u.x;
      V.sort((a, b) => a - b); const h = V.length >> 1; return V.length % 2 ? V[h] : (V[h - 1] + V[h]) / 2;
    };
    // closest positions to the wanted ones that keep order and spacing (pool adjacent violators)
    const place = (row, want) => {
      let off = 0; const B = [];
      row.forEach((u, i) => { if (i) off += row[i - 1].w / 2 + SG + u.w / 2; u.off = off; B.push({ s: want[i] - off, n: 1 }); while (B.length > 1 && B.at(-2).s / B.at(-2).n > B.at(-1).s / B.at(-1).n) { const b = B.pop(); B.at(-1).s += b.s; B.at(-1).n += b.n; } });
      let i = 0; for (const b of B) for (let k = 0; k < b.n; k++, i++) row[i].x = b.s / b.n + row[i].off;
    };
    // First every couple is centred over its own children, working up from the youngest, with
    // cousins pushed just far enough apart that nothing overlaps. Then the finished families are
    // set down one after another, outwards from the middle.
    const shift = (c, by) => { for (const g in c) { c[g][0] += by; c[g][1] += by; } return c; };
    const gapTo = (A, B, room) => { let m = -Infinity; for (const g in B) if (A[g]) m = Math.max(m, A[g][1] + room - B[g][0]); return m; };
    const block = u => {
      const C = {}; u.x = 0;
      (u.d < 0 ? [...u.ch].reverse() : u.ch).forEach((k, i) => {
        const c = block(k), q = i ? gapTo(C, c, SG) : 0, by = isFinite(q) ? q : 0; k.x = by; shift(c, by);
        for (const g in c) C[g] = C[g] ? [Math.min(C[g][0], c[g][0]), Math.max(C[g][1], c[g][1])] : c[g];
      });
      let t = 0, n = 0;
      for (const fid of u.dn) { const k = kids[fid].filter(c => u.ch.includes(unit[c])); if (k.length) { t += avg(k) - fx(fid); n++; } }
      if (n) { t /= n; u.ch.forEach(k => k.x -= t); shift(C, -t); }
      C[u.gen] = [-u.w / 2, u.w / 2]; return C;
    };
    // An older couple whose child is on the chart already stands over that child, or as near to it as
    // its row allows. They used to be put in the first free place, and on a row nobody else was on
    // that could be the other end of the chart, with a line running all the way across to them.
    const over = u => { let t = 0, n = 0; for (const fid of u.dn) for (const c of kids[fid]) { const v = unit[c]; if (v.set) { t += px(c) - (fx(fid) - u.x); n++; } } return n ? t / n : null; };
    const settle = (u, by) => { u.x += by; u.set = true; u.ch.forEach(k => settle(k, u.x)); };
    const edge = { '-1': {}, 1: {} }, BG = 110, DG = 90;
    for (const u of roots) {
      const c = block(u), o = over(u); let by = 0;
      if (u.d > 0) { by = gapTo(edge[1], c, BG); }
      else if (u.d < 0) { by = Infinity; for (const g in c) if (edge[-1][g] != null) by = Math.min(by, edge[-1][g][0] - BG - c[g][1]); }
      if (!isFinite(by)) by = o ?? 0; else if (o != null) by = u.d < 0 ? Math.min(by, o) : Math.max(by, o);
      // with brothers and sisters of that child further out, the couple keeps to the child the line runs through
      const e0 = edge[u.d]?.[u.gen], top = o == null || !u.ch.length ? null : u.d > 0 ? Math.max(o, e0 ? e0[1] + BG + u.w / 2 : -Infinity) : Math.min(o, e0 ? e0[0] - BG - u.w / 2 : Infinity);
      shift(c, by); settle(u, by);
      if (top != null && (by - top) * u.d > 0) { u.x = top; c[u.gen] = [top - u.w / 2, top + u.w / 2]; }
      for (const d of u.d ? [u.d] : [-1, 1]) for (const g in c) { const e = edge[d][g]; edge[d][g] = e ? [Math.min(e[0], c[g][0]), Math.max(e[1], c[g][1])] : [...c[g]]; }
    }
    if (centred) {
      const done = new Set(), join2 = (A, B) => { for (const g in B) A[g] = A[g] ? [Math.min(A[g][0], B[g][0]), Math.max(A[g][1], B[g][1])] : [...B[g]]; return A; };
      const slide = (S, by) => { shift(S.c, by); for (const u of S.u) u.x += by; };
      // how far S must move to clear B on the side it is on
      const clash = (B, S, d) => { let m = 0; for (const g in S) if (B[g]) m = Math.max(m, d < 0 ? S[g][1] + SG - B[g][0] : B[g][1] + SG - S[g][0]); return m; };
      // a couple with everyone who comes down from them and is not on the chart yet. `hold` is the
      // child already standing on the inner side, whose place is kept so the couple is centred over all of them
      const down = (u, hold, d) => {
        done.add(u); u.x = 0; const S = { c: {}, u: [u] }, fs = u.dn; let t = 0, n = 0, at = null;
        const subs = [];
        for (const fid of fs) for (const c of kids[fid]) { const v = unit[c]; if (c === hold) { subs.push({ hold: true, fid }); continue; } if (done.has(v)) continue;
          if (v.m.length === 2 && F[P[v.m[v.ix[c] ? 0 : 1]].parents] === undefined && v.ix[c] === 1) turn(v); subs.push({ s: down(v), c, fid }); }
        if (hold) subs.sort((p, q) => d < 0 ? !!p.hold - !!q.hold : !!q.hold - !!p.hold);
        const C = {};
        for (const q of subs) {
          if (q.hold) { const g = u.gen + 1, x = C[g] ? C[g][1] + SG + W / 2 : 0; at = x; join2(C, { [g]: [x - W / 2, x + W / 2] }); t += x; n++; continue; }
          let by = -Infinity; for (const g in q.s.c) if (C[g]) by = Math.max(by, C[g][1] + SG - q.s.c[g][0]); if (!isFinite(by)) by = 0;
          slide(q.s, by); join2(C, q.s.c); S.u.push(...q.s.u); t += px(q.c); n++; }
        const mid = n ? t / n : 0; for (const v of S.u) if (v !== u) v.x -= mid; S.at = at == null ? 0 : at - mid;
        for (const q of subs) if (q.s) join2(S.c, shift(q.s.c, -mid));
        join2(S.c, { [u.gen]: [-u.w / 2, u.w / 2] }); return S;
      };
      const climb = (u, S, d0) => {
        const mid = (u.m.length - 1) / 2, side = m => u.m.length === 1 ? d0 || -1 : u.ix[m] < mid || u.ix[m] === mid && d0 < 0 ? -1 : 1;
        const order = [...u.m].sort((p, q) => Math.abs(u.ix[p] - mid) - Math.abs(u.ix[q] - mid));
        const got = { '-1': [], 1: [] };
        for (const m of order) {
          const fid = P[m].parents, d = side(m); if (!F[fid]) continue;
          const pu = fpar[fid].map(x => unit[x]).find(v => !done.has(v)); let T;
          // somebody's other marriages go on the outside, clear of the lines coming down to this couple
          if (pu && pu.m.length > 2 && (famAt(pu, fid) - (pu.m.length - 1) / 2) * d > 0) turn(pu);
          if (pu) { T = down(pu, m, d); T = climb(pu, T, d); }
          else if (!has(fid)) { // brothers and sisters with no parents recorded stand beside each other
            T = { c: {}, u: [], at: 0 }; for (const c of kids[fid]) { const v = unit[c]; if (done.has(v)) continue; const s = down(v); let by = 0; for (const g in s.c) if (T.c[g]) by = Math.max(by, T.c[g][1] + SG - s.c[g][0]); slide(s, by); join2(T.c, s.c); T.u.push(...s.u); } if (!T.u.length) continue; }
          else continue;
          slide(T, px(m) - T.at); let by = clash(S.c, T.c, d); for (const o of got[d]) by = Math.max(by, clash(o.c, T.c, d)); slide(T, d * by); got[d].push(T);
        }
        // what stands over the husband and what stands over the wife push each other apart evenly
        let v = 0; for (const l of got[-1]) for (const r of got[1]) v = Math.max(v, clash(l.c, r.c, 1));
        for (const l of got[-1]) slide(l, -v / 2); for (const r of got[1]) slide(r, v / 2);
        for (const T of [...got[-1], ...got[1]]) { join2(S.c, T.c); S.u.push(...T.u); }
        return S;
      };
      // start from the first couple above the starting person with family on both sides, so that
      // his people go one way, hers the other, and their children stay between
      let u0 = unit[home];
      for (const been = new Set([u0]);;) { const o = u0.m.map(m => P[m].parents).filter(f => F[f] && fpar[f].length); if (o.length !== 1) break;
        const v = unit[fpar[o[0]][0]]; if (been.has(v)) break; been.add(v); u0 = v; }
      const S = climb(u0, down(u0), -1), all = S.c;
      for (let i = 0; i < S.u.length; i++) for (const m of S.u[i].m) if (F[P[m].parents] && fpar[P[m].parents].some(x => !done.has(unit[x]))) {
        // the parents of somebody who married in
        const pu = fpar[P[m].parents].map(x => unit[x]).find(v => !done.has(v)), d = S.u[i].x < u0.x ? -1 : 1;
        const T = climb(pu, down(pu, m, d), d); slide(T, px(m) - T.at); slide(T, d * clash(all, T.c, d)); join2(all, T.c); S.u.push(...T.u); }
      for (const u of allU) if (!done.has(u)) { const T = climb(u, down(u), 1); slide(T, clash(all, T.c, 1)); join2(all, T.c); S.u.push(...T.u); }
      rows.forEach(r => r.sort((p, q) => p.x - q.x));
    }
    // ---- a chart of one person's ancestors
    // Every couple is reached through one child, so the couples make a tree of their own. Each row is
    // filled in the order of that tree, which keeps every branch in one unbroken stretch: nobody's
    // family can stand among anybody else's. One straight divide runs up the chart from the couple with
    // the most even families above them, his to the left of it and hers to the right.
    const lineage = u0 => {
      for (const u of allU) { u.l ??= u.w / 2; u.r ??= u.w / 2; }
      const got = new Set([u0]), q = [u0], man = i => /^m/i.test(P[i].sex); u0.above = [];
      for (const u of q) {
        if (u.m.length === 2 && u !== u0 && !man(u.m[0]) && man(u.m[1])) turn(u);
        for (const m of u.m) for (const p of [...(fpar[P[m].parents] || [])].sort((a, b) => man(b) - man(a))) { const v = unit[p]; if (!got.has(v)) { got.add(v); v.above = []; u.above.push(v); q.push(v); } } }
      const size = u => u.n ??= 1 + u.above.reduce((t, v) => t + size(v), 0); size(u0);
      const from = (u, v) => { const k = u.m.findIndex(m => (fpar[P[m].parents] || []).some(p => unit[p] === v)); return k < 0 ? 0 : k; };
      let mid = u0, best = -1;
      { let left = 0; const walk = (u, deep) => { const c = u.above, h = c.filter(v => from(u, v) < u.m.length / 2), before = left, l = h.reduce((t, v) => t + v.n, 0), all = u0.n;
          const k = Math.min(before + l, all - before - l); if (k > best) { best = k; mid = u; }
          if (deep < 3) for (const v of c) { walk(v, deep + 1); left += v.n; } left = before; }; walk(u0, 0); }
      const old = rows.map(r => r.filter(u => !got.has(u))), side = new Map(); rows.forEach((_, g) => rows[g] = []);
      let past = false; const fill = u => { rows[u.gen].push(u); side.set(u, past ? 1 : -1);
        for (const v of u.above) { if (u === mid && from(u, v) >= u.m.length / 2) past = true; fill(v); } if (u === mid) past = true; }; fill(u0);
      // Everybody else: brothers and sisters somebody has opened, and their own families. They used to be
      // put at the end of the row, which could be a hundred screens from where they were opened. Each now
      // goes in next to the ancestor they are brother or sister to, on that person's own side of the
      // couple, and their husbands, wives, children and parents go in as near to them as the row allows.
      if (!crowd) {
        const links = u => { const o = []; for (const m of u.m) { for (const p of fpar[P[m].parents] || []) o.push([unit[p], P[m].parents, m]); for (const [f] of by[m] || []) for (const c of kids[f]) o.push([unit[c], f, c]); } return o; };
        const slot = (u, v, fid, hand) => { const row = rows[v.gen], here = rows[u.gen], at = here.indexOf(u);
          // next to a brother or sister who is standing there already
          const there = f => kids[f].map(c => [unit[c], c]).filter(([w]) => w !== v && row.includes(w));
          let sib = v.gen > u.gen ? there(fid) : [];
          // a half brother or sister will do, and so will the parents of somebody's husband or wife
          if (!sib.length) sib = links(u).filter(([w]) => w !== v && w.gen === v.gen && row.includes(w)).map(([w, , c]) => [w, w.ix[c] == null ? w.m[0] : c]);
          if (sib.length) { const own = sib.find(([w]) => got.has(w)), [w, c] = own || sib.at(-1), h = own ? w.m.length > 1 && w.ix[c] < w.m.length / 2 ? -1 : 1 : u.hand || 1;
            v.hand = h; let i = row.indexOf(w); const kin = new Set(sib.map(x => x[0])); while (kin.has(row[i + h])) i += h; return h > 0 ? i + 1 : i; }
          // or between the relatives of the nearest people to the left and to the right
          v.hand = hand; const near = d => { for (let i = at + d; here[i]; i += d) { const l = links(here[i]).map(x => x[0]).filter(w => w.gen === v.gen && w !== v).map(w => row.indexOf(w)).filter(k => k >= 0); if (l.length) return d < 0 ? Math.max(...l) + 1 : Math.min(...l); } return null; };
          const l = near(-1), r = near(1); return l == null ? r ?? row.length : r == null ? l : hand > 0 ? r > l ? l : Math.max(l, r + 1) : l < r ? r : Math.min(l, r);
        };
        const put = new Set(got), todo = [...got];
        for (const u of todo) for (const [v, fid] of links(u)) { if (put.has(v) || Math.abs(v.gen - u.gen) !== 1) continue;
          const i = slot(u, v, fid, u.hand || 1), row = rows[v.gen], b = side.get(row[i - 1]), c = side.get(row[i]);
          put.add(v); todo.push(v); row.splice(i, 0, v);
          side.set(v, b === 1 ? 1 : c === -1 ? -1 : side.get(u) ?? 1); }
        old.forEach((r, g) => rows[g].push(...r.filter(u => !put.has(u))));
      } else old.forEach((r, g) => rows[g].push(...r));
      const near = rows.map(r => Math.max(1, r.length) ** -2);
      const tug = u => { let s = 0, n = 0; const add = (x, w) => { s += x * w; n += w; };
        for (const e of u.up) if (!e.fid || !unit[fpar[e.fid][0]].box) add((e.fid ? fx(e.fid) : avg(e.o)) - (px(e.m) - u.x), near[u.gen]);
        for (const fid of u.dn) for (const c of kids[fid]) if (!unit[c].box) add(px(c) - (fx(fid) - u.x), near[unit[c].gen]);
        for (const e of u.mt) if (!unit[e.o].box) add(px(e.o) - (px(e.m) - u.x), near[u.gen]);
        u.wt = n || 1e-6; return n ? s / n : u.x; };
      // the nearest places to the wanted ones that keep the order, the spacing, and one edge if there is one
      const lay = (row, lo, hi) => { if (!row.length) return; let off = 0; const B = [], to = row.map(tug);
        row.forEach((u, i) => { if (i) off += row[i - 1].r + SG + u.l; u.off = off; B.push({ s: (to[i] - off) * u.wt, w: u.wt, n: 1 });
          while (B.length > 1 && B.at(-2).s / B.at(-2).w > B.at(-1).s / B.at(-1).w) { const b = B.pop(), a = B.at(-1); a.s += b.s; a.w += b.w; a.n += b.n; } });
        const z0 = lo == null ? -Infinity : lo + row[0].l, z1 = hi == null ? Infinity : hi - row.at(-1).r - off;
        let i = 0; for (const b of B) for (let k = 0; k < b.n; k++, i++) row[i].x = Math.min(z1, Math.max(z0, b.s / b.w)) + row[i].off; };
      const cut = rows.map((r, g) => { if (g > mid.gen) return null; const k = g === mid.gen ? r.indexOf(mid) : r.findIndex(u => side.get(u) !== -1); return k < 0 ? r.length : k; });
      rows.forEach((r, g) => { let x = 0; const k = cut[g] ?? 0; for (let i = k - 1; i >= 0; i--) { x -= r[i].l + r[i].r + SG; r[i].x = x + r[i].l; } x = 0; for (let i = k; i < r.length; i++) { r[i].x = x + r[i].l; x += r[i].l + r[i].r + SG; } });
      const set = g => { const r = rows[g], k = cut[g]; if (k == null) return lay(r);
        if (g === mid.gen) { mid.x = 0; lay(r.slice(0, k), null, -mid.l - SG); lay(r.slice(k + 1), mid.r + SG, null); }
        else { lay(r.slice(0, k), null, -DG); lay(r.slice(k), DG, null); } };
      for (let it = 0, n = crowd ? 110 : 200; it < n; it++) for (let g = 0; g < rows.length; g++) set(it % 2 ? g : rows.length - 1 - g);
    };

    // ---- a chart of everybody
    // Twenty-three thousand people side by side made a chart two million units across, on which a
    // mother stood six hundred screens from her daughter. No order of the rows can mend that: there
    // is simply too little height to put them in. So the ancestors are set out exactly as they are
    // on a chart of their own, and everybody else is kept close to the couple they come down from,
    // in a box straight under that couple: brothers and sisters and their descendants, set in
    // columns, as deep as they need to be. The line on to the next generation runs down the middle.
    const via = {}, far = new Set(), bandOf = {}, rowY = [];
    const boxed = () => {
      const V = 74, BAR = 36, IN = 36, CO = 44, LV = 14, u0 = unit[home]; let asp = 1; // how much taller than wide a box may be
      for (const u of allU) u.box = true;
      // the ancestors first, then the forebears of the other people they married
      const q = [u0]; u0.box = false;
      for (const own of [true, false]) for (const u of own ? q : [...q]) { const go = [u];
        for (const v of go) for (const m of v.m) if (!own || trunk.has(m)) for (const p of fpar[P[m].parents] || []) { const w = unit[p]; if (w.box) { w.box = false; (own ? q : go).push(w); if (!own) q.push(w); } } }
      const taken = new Set(q), run = [...q].sort((a, b) => b.gen - a.gen);
      // whose box each person belongs in: the nearest ancestors choose first, and a family is
      // finished one generation at a time, so somebody whose parents were cousins stands with the nearer
      const claim = (list, inlaw) => { for (const u of list) { if (!u.fam) { u.fam = []; u.wrap = [];
          const fs = [...new Map(u.m.flatMap(x => by[x] || [])).keys()].filter(f => kids[f].length).sort((a, b) => famAt(u, a) - famAt(u, b));
          for (const fid of fs) { const ch = []; for (const c of kids[fid]) { const v = unit[c]; if (taken.has(v)) continue; taken.add(v); v.entry = c; if (v.ix[c] > (v.m.length - 1) / 2) turn(v); ch.push(v); list.push(v); } if (ch.length) u.fam.push({ fid, ch }); } }
          // the family that somebody who married in was born into stands beside them
          if (inlaw && u.box) for (const m of u.m) { const fid = P[m].parents; if (!F[fid]) continue;
            const v = fpar[fid].map(x => unit[x]).find(x => !taken.has(x));
            if (v) { taken.add(v); u.wrap.push({ v, m, fid }); list.push(v); }
            else if (!has(fid)) { const ch = kids[fid].filter(c => !taken.has(unit[c])); if (ch.length) { const g = { m: [], ix: {}, w: 0, box: true, gen: u.gen, wrap: [], wrap0: 1, fam: [{ fid, ch: ch.map(c => { const w = unit[c]; taken.add(w); w.entry = c; return w; }) }], none: fid }; g.fam[0].ch.forEach(w => list.push(w)); u.wrap.push({ v: g, m, fid }); } } } } };
      // everybody who comes down from an ancestor first, and only then the families of those who married
      // in: taken together, one chain of noble in-laws walked off with half of three other boxes
      const all = []; for (const u of run) { const l = [u]; claim(l); all.push(...l); }
      claim(all, true);
      const loners = []; for (const u of allU) if (!taken.has(u)) { taken.add(u); loners.push(u); claim([u], true); }
      const at = (u, id) => u.ix[id] * (W + CG) + W / 2 - u.w / 2;           // from the middle of the unit
      const hang = (u, fid) => { if (u.none) return 0; const s = u.x; u.x = 0; const v = fpar[fid].every(x => unit[x] === u) ? fx(fid) : at(u, fpar[fid].find(x => unit[x] === u)); u.x = s; return v; };
      // children's boxes into columns no taller than `lim`, whichever number of columns comes out nearest to a square
      const columns = (items, lim, top, tight) => {
        let best = null; const hs = items.map(i => i.b.h), all = hs.reduce((a, h) => a + h + V, 0), big = Math.max(...hs), seenN = new Set();
        for (let n = 1; n <= Math.min(items.length, 40); n = n < 8 ? n + 1 : Math.ceil(n * 1.3)) {
          const cap = Math.max(big, all / n * 1.04), cols = []; let c = null;
          for (const it of items) { if (!c || c.fid !== it.fid || c.h + V + it.b.h > cap) cols.push(c = { fid: it.fid, it: [], h: -V, w: 0 }); c.it.push(it); c.h += V + it.b.h; c.w = Math.max(c.w, it.b.w); }
          if (seenN.has(cols.length)) continue; seenN.add(cols.length);
          for (const c of cols) if (c.it.length > 1) c.w += IN;
          const w = cols.reduce((a, c) => a + c.w + CO, -CO), h = Math.max(...cols.map(c => c.h)), H1 = h + top;
          const score = w * H1 * Math.max(w * asp / H1, H1 / w / asp) ** (tight ? .8 : .35) * (h > lim ? 1 + (h / lim - 1) * 6 : 1);
          if (!best || score < best.score) best = { cols, w, h, score };
        }
        return best;
      };
      // one unit with everybody under it. x is counted from the left edge of the block, y from its top
      const core = (u, lim, held, minx) => {
        const fams = u.fam, items = held ? [{ b: held.b, fid: held.fid, held: true, c: held.m }] : [], uh = u.none ? 0 : H;
        for (const f of fams) for (const v of f.ch) items.push({ b: comp(v, lim), fid: f.fid, c: v.entry });
        const b = { u, sub: [], w: u.w, h: uh, ux: u.w / 2, uy: 0 }; if (!items.length) return b;
        const lv = [...new Set(items.map(i => i.fid))], top = uh + V + (lv.length - 1) * LV, bar = f => uh + BAR + (lv.length - 1 - lv.indexOf(f)) * LV;
        let cols, w, h;
        if (held) { const rest = items.slice(1), g = rest.length ? columns(rest, Math.max(lim, held.b.h), top) : { cols: [], w: -CO, h: 0 }; cols = [{ fid: held.fid, it: [items[0]], w: held.b.w, h: held.b.h }, ...g.cols]; w = held.b.w + CO + g.w; h = Math.max(held.b.h, g.h); }
        else ({ cols, w, h } = columns(items, lim, top));
        b.h = top + h; let x = 0; for (const c of cols) { let y = top; const many = c.it.length > 1; for (const it of c.it) { b.sub.push({ b: it.b, x: x + (many ? IN : 0), y }); it.via = { y: bar(it.fid), sx: many ? x + 10 : null, ty: many ? y - V + BAR + 8 : bar(it.fid) }; it.at = [x, y]; if (many && it === c.it[0]) it.via.ty = it.via.y; y += it.b.h + V; } x += c.w + CO; }
        b.ux = Math.max(w / 2, u.w / 2, minx > -Infinity ? minx + u.w / 2 : 0); b.w = Math.max(w, b.ux + u.w / 2);
        const slip = w < u.w && !held ? (u.w - w) / 2 : 0; if (slip) for (const k of b.sub) k.x += slip;
        b.via = items.map(it => ({ k: it.c, y: it.via.y, sx: it.via.sx == null ? null : it.via.sx + slip, ty: it.via.ty }));
        if (u.none) b.none = { fid: u.none, y: 0 };
        return b;
      };
      // The families of those who married in stand above and to the right. They are set down from the
      // right-hand end of the couple, so nobody's parents land on the line to somebody further left.
      const wraps = (b, u, lim, keep) => { const ux = b.ux, l = [...u.wrap].sort((p, q) => u.ix[q.m] - u.ix[p.m]);
        l.forEach((w, i) => { const nx = l[i + 1], k = Math.max(keep, nx ? ux + at(u, nx.m) + W / 2 + 24 : -Infinity); b = wraps(core(w.v, lim, { b, m: w.m, fid: w.fid }, k), w.v, lim, k); }); return b; };
      const comp = (u, lim) => { const b = core(u, lim); return wraps(b, u, lim, u.entry != null ? b.ux + at(u, u.entry) + W / 2 + 24 : -Infinity); };
      const setdown = (b, x, y, g) => { const u = b.u; u.x = x + b.ux; u.y = y; for (const i of u.m) bandOf[i] = g; if (b.none) via['@' + b.none.fid] = { x: u.x, y: y + BAR };
        for (const v of b.via || []) via[v.k] = { y: y + v.y, sx: v.sx == null ? null : x + v.sx, ty: y + v.ty }; for (const k of b.sub) setdown(k.b, x + k.x, y + k.y, g); };
      // an ancestor couple: the others to either side of the line that runs on down
      const under = (u, lim) => {
        u.l = u.r = u.w / 2; u.dep = 0; u.put = []; if (!u.fam.length) return;
        const go = new Map(); for (const f of [...new Map(u.m.flatMap(x => by[x] || [])).keys()]) if (kids[f].some(c => !unit[c].box)) go.set(f, hang(u, f));
        const main = go.size ? [...go.values()][0] : null, lv = u.fam.map(f => f.fid), sides = [[], []];
        const top = H + V + (lv.length - 1) * LV, bar = i => H + BAR + (lv.length - 1 - i) * LV;
        for (const f of u.fam) { const xs = f.ch.map(v => ({ b: comp(v, lim), fid: f.fid, c: v.entry })), g = columns(xs, lim, top, true), hx = hang(u, f.fid);
          if (main == null || go.has(f.fid) || Math.abs(hx - main) < 1) { let a = 0; const half = (g.w + CO) / 2; for (const c of g.cols) { sides[a + c.w / 2 < half ? 0 : 1].push(c); a += c.w + CO; } }
          else sides[hx < main ? 0 : 1].push(...g.cols); }
        const x0 = main ?? 0, C2 = main == null ? CO / 2 : CO * .8;
        const lay1 = (cols, x) => { for (const c of cols) { let y = top; const many = c.it.length > 1, br = bar(lv.indexOf(c.fid)); c.it.forEach((it, i) => { u.put.push({ b: it.b, x: x + (many ? IN : 0), y, k: it.c, via: { y: br, sx: many ? x + 10 : null, ty: many && i ? y - V + BAR + 8 : br } }); y += it.b.h + V; }); u.dep = Math.max(u.dep, y - V); x += c.w + CO; } return x - CO; };
        const wl = sides[0].reduce((a, c) => a + c.w + CO, 0); if (wl) { lay1(sides[0], x0 - C2 - wl + CO); u.l = Math.max(u.l, -(x0 - C2 - wl + CO)); }
        if (sides[1].length) u.r = Math.max(u.r, lay1(sides[1], x0 + C2));
      };
      const heads = u => u.heads ??= u.m.length + u.fam.reduce((a, f) => a + f.ch.reduce((b, v) => b + heads(v), 0), 0) + (u.wrap || []).reduce((a, w) => a + heads(w.v), 0);
      const G = []; for (const u of q) (G[u.gen] ||= []).push(u); for (const u of loners) (G[u0.gen] ||= []).push(u);
      for (let g = 0; g < rows.length; g++) rows[g] = G[g] || [];
      while (rows.length > 1 && !rows.at(-1).length) rows.pop(); // the youngest stand in boxes, not in rows of their own
      const wide = r => r.reduce((a, u) => a + u.l + u.r + SG, 0);
      for (const r of rows) for (const u of r) u.l = u.r = u.w / 2;
      const room = Math.max(...rows.map(wide), Math.sqrt(ids.length * W * H * 7));
      // the nearest generations are kept narrow, so that close family stands close together
      const depth = rows.map((r, g) => { const room1 = Math.min(room, 4000 * 1.6 ** Math.max(1, u0.gen - g)); let lim = 420; for (;; lim *= 1.45) { asp = Math.min(5, Math.max(1, lim / 900)); for (const u of r) under(u, Math.max(lim, Math.sqrt(heads(u) * W * H * 4))); if (wide(r) <= room1 || lim > 9000) break; } return Math.max(0, ...r.map(u => u.dep)); });
      let y = PAD; rows.forEach((r, g) => { rowY[g] = y; y += Math.max(H, depth[g]) + RG; }); rowY.push(y);
      loners.forEach(u => u.lone = true);
      lineage(u0);
      for (let g = 0; g < rows.length; g++) for (const u of rows[g]) { u.y = rowY[g]; for (const i of u.m) bandOf[i] = g;
        for (const p of u.put) { via[p.k] = { y: u.y + p.via.y, sx: p.via.sx == null ? null : u.x + p.via.sx, ty: u.y + p.via.ty }; setdown(p.b, u.x + p.x, u.y + p.y, g); } }
      // What is left are people whose parents stand in another box, or whose parents are not just one
      // generation above them, because cousins married. Their lines keep to the gaps between families:
      // out at the side of one box, along between the generations, and in at the side of the other.
      for (const r of rows) for (const u of r) { const go = v => { v.root = u; (v.fam || []).forEach(f => f.ch.forEach(go)); (v.wrap || []).forEach(w => go(w.v)); }; go(u); }
      let turnNo = 0; const laneY = (l, j) => rowY[l] - 104 + j;
      const gapAt = (g, x) => { const r = rows[g]; if (!r.length) return x; let b = null; for (let i = 0; i <= r.length; i++) { const q = i ? i < r.length ? (r[i - 1].x + r[i - 1].r + r[i].x - r[i].l) / 2 : r[i - 1].x + r[i - 1].r + 20 : r[0].x - r[0].l - 20; if (b == null || Math.abs(q - x) < Math.abs(b - x)) b = q; } return b; };
      const side = (u, x) => x < u.x ? u.x - u.l - SG / 2 : u.x + u.r + SG / 2;
      for (const [fid] of fams) if (has(fid)) { const u = unit[fpar[fid][0]], mine = new Set(u.fam.filter(f => f.fid === fid).flatMap(f => f.ch));
        for (const k of kids[fid]) { const v = unit[k]; if (mine.has(v) || via[k] && v.wrap?.some(w => w.fid === fid) || !u.box && !v.box && v.gen === u.gen + 1) continue;
          const a = u.root, b = v.root, gs = a.gen, gt = b.gen, cx = px(k), jx = fx(fid), j = turnNo++ % 8 * 3, pts = [];
          let cur, x; const tx = v.box ? side(b, a === b ? cx : a.x) : cx, end = v.box && gs > gt ? gt + 1 : gt;
          if (u.box) { x = side(a, a === b ? cx : b.x); pts.push([jx, u.y + H + 22], [x, u.y + H + 22]); cur = gt > gs ? gs + 1 : gs; } else { x = jx; cur = gs + 1; }
          if (!(a === b && u.box && v.box)) { pts.push([x, laneY(cur, j)]);
            while (cur !== end) { const down = cur < end, g = gapAt(down ? cur : cur - 1, tx); pts.push([g, laneY(cur, j)]); cur += down ? 1 : -1; pts.push([g, laneY(cur, j)]); }
            pts.push([tx, laneY(cur, j)]); }
          if (v.box) pts.push([tx, v.y - 16], [cx, v.y - 16]);
          via[k] = { pts }; far.add(k); } }
    };
    if (!line) rows.forEach(r => place(r, r.map(u => u.x)));
    // on a centred chart every line is first treated as a spring, which draws brothers and sisters
    // who were set far apart back towards each other
    const pull = u => { let s = 0, n = 0; const add = (x, w) => { s += x * w; n += w; };
      for (const e of u.up) add((e.fid ? fx(e.fid) : avg(e.o)) - (px(e.m) - u.x), 1);
      for (const fid of u.dn) add(avg(kids[fid]) - (fx(fid) - u.x), 1);
      for (const e of u.mt) add(px(e.o) - (px(e.m) - u.x), 1);
      return n ? s / n : u.x; };
    // wherever a straight line could be drawn down the chart through nothing but empty room, the two
    // halves are slid together until something on one row or another would touch
    const squeeze = () => { const all = rows.flat().sort((p, q) => p.x - q.x), last = rows.map(() => null), nx = rows.map(r => r.slice().sort((p, q) => p.x - q.x)), at = rows.map(() => 0); let off = 0;
      for (const u of all) { let s = Infinity;
        for (let g = 0; g < rows.length; g++) { const v = nx[g]?.[at[g]]; if (v && last[g] != null) s = Math.min(s, v.x - v.w / 2 - off - last[g] - SG); }
        if (s > 0 && isFinite(s)) off += s;
        u.x -= off; last[u.gen] = u.x + u.w / 2; at[u.gen]++; } };
    if (centred) for (let k = 0, n = ids.length > 400 ? 6 : 14; k < n; k++) { for (let it = 0; it < 12; it++) for (const r of it % 2 ? rows : [...rows].reverse()) place(r, r.map(pull)); squeeze(); }
    else if (ids.length > 1200 && !line) squeeze();
    for (let it = 0, n = line || ids.length > 1200 ? 0 : centred ? 4 : 20; it < n; it++) for (const r of it % 2 ? rows : [...rows].reverse()) place(r, r.map(want));
    if (crowd) boxed(); else if (line) lineage(unit[home]);
    const xs = crowd ? allU : rows.flat(); let left = Infinity; for (const u of xs) left = Math.min(left, u.x - u.w / 2); left -= PAD; for (const u of xs) u.x -= left;
    for (const k in via) { via[k].sx != null && (via[k].sx -= left); via[k].x != null && (via[k].x -= left); via[k].pts?.forEach(p => p[0] -= left); }
    const pos = {}; ids.forEach(i => pos[i] = { x: px(i), y: crowd ? unit[i].y : PAD + gen[i] * (H + RG) });
    const join = {}; fams.forEach(([fid, f]) => { const p = P[f.a] ? f.a : P[f.b] ? f.b : null; if (p) join[fid] = { x: fx(fid), y: pos[p].y + (P[f.a] && P[f.b] ? H / 2 : H) }; else if (kids[fid].length) join[fid] = via['@' + fid] ? { x: via['@' + fid].x, y: via['@' + fid].y } : { x: fx(fid), y: pos[kids[fid][0]].y - 46 }; });

    // ---- the lines
    // One line per family: a stem down from the couple, a bar, and a drop to each child. Lines
    // inside a family never cross another family's. What is left are the people who married in
    // from a family elsewhere on the chart. Those that run a long way or through several other
    // families are counted (`faint`) when two charts are compared, but every line is always drawn.
    const own = (fid, k) => { if (crowd) return true; const t = unit[k].top; return !t ? !has(fid) : fpar[fid].some(x => unit[x] === t); };
    const gaps = {}, faint = new Set(), lane = {};
    for (const [fid] of fams) if (join[fid]) for (const k of kids[fid]) if (!via[k]) (gaps[gen[k]] ||= []).push({ fid, k, a: join[fid].x, b: pos[k].x, own: own(fid, k) });
    for (const g in gaps) {
      const E = gaps[g];
      if (ids.length > 60) for (const e of E) { if (e.own) continue; const d = Math.abs(e.a - e.b); if (d < 500) continue;
        let n = 0; for (const o of E) if (o.fid !== e.fid && (o.a - e.a) * (o.b - e.b) < 0) n++;
        if (d > 6000 || n > 1 || d > 2500 && n) faint.add(e.k); }
      const B = {}; for (const e of E) { const q = B[e.fid] ||= { fid: e.fid, a: e.a, l: e.a, r: e.a, d: [] }; q.l = Math.min(q.l, e.b); q.r = Math.max(q.r, e.b); q.d.push(e.b); }
      const bars = Object.values(B).sort((p, q) => p.l - q.l); 
      bars.forEach((q, i) => { q.near = []; for (let j = i - 1; j >= 0 && i - j < 400; j--) if (bars[j].r > q.l - 12) { q.near.push(bars[j]); bars[j].near.push(q); } });
      const within = (x, q) => x > q.l && x < q.r;
      // how many lines cross if p's bar runs above q's
      const over = (p, q) => within(q.a, p) + p.d.filter(x => within(x, q)).length;
      // each bar is put under the ones that ought to run above it, however many deep that goes,
      // and the heights are then shared out evenly among bars that overlap
      const deep = (q, go = new Set()) => { if (q.v != null) return q.v; if (go.has(q)) return -1; go.add(q); let v = 0;
        for (const o of q.near) { const d = over(o, q) - over(q, o); if (d < 0 || !d && (o.r - o.l > q.r - q.l || o.r - o.l === q.r - q.l && o.fid < q.fid)) v = Math.max(v, deep(o, go) + 1); }
        go.delete(q); return q.v = v; };
      for (const q of bars) deep(q);
      const done = new Set();
      for (const q of bars) { if (done.has(q)) continue; const grp = [q]; done.add(q); for (let i = 0; i < grp.length; i++) for (const o of grp[i].near) if (!done.has(o)) { done.add(o); grp.push(o); }
        const top = Math.max(...grp.map(o => o.v)); for (const o of grp) o.v = top ? o.v / top : .5; }
      for (const q of bars) (lane[q.fid] ||= {})[g] = q.v;
    }
    let right = 0; for (const u of xs) right = Math.max(right, u.x + u.w / 2);
    const out0 = { pos, join, kids, faint, lane, gen, w: right + PAD, h: PAD * 2 + rows.length * (H + RG) - RG, rows: rows.length };
    // rowY: where each generation of ancestors starts. band: the generation whose box somebody stands in
    return crowd ? { ...out0, h: rowY.at(-1) - RG + PAD, via, far, band: bandOf, rowY, tops: rows.flat().map(u => ({ id: u.m.find(m => trunk.has(m) && /^m/i.test(P[m].sex)) || u.m.find(m => trunk.has(m)) || u.m[0], n: u.heads, x: u.x, y: u.y })) } : out0;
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

  return { arrange, partnersOf, parentsOf, kidsOf, relation, weave, heritage, layout, year, W, H, RG, PAD };
})();
if (typeof module !== 'undefined') module.exports = Tree;
