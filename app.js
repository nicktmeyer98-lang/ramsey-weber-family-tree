{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const D = { people: null, families: null, names: {}, questions: {}, log: {}, meta: {} }, A = {}, O = {};
let view = 'all', VP = {}; let db = null, sel = null, zoom = 1, L = null, focus = null, opened = false, lastFit = true, fitAll = false;
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
// the page opens on the folded-up tree, unless the reader last chose otherwise
if (['all', 'full', 'wide', 'near', 'line'].includes(store.get('view'))) view = store.get('view');
// ---------- colours
// Every surname used to have a colour of its own. With hundreds of surnames and two dozen colours
// that came to mean nothing. There are four colours now, one for the family of each grandparent of
// whoever relations are shown from: the father's side cool, the mother's side warm. Somebody
// descended from more than one of the four carries each of their colours. Somebody who only married
// in has a pale tint of the family they joined.
const HUES = ['#4f9df0', '#35bf8e', '#f28c38', '#f0609e'], PLAIN = '#b9a5b3', MIXED = '#eadbe4';
const pale = (c, on = '#fbf4f8', k = .3) => '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * k + parseInt(on.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');
let kinCache = null;
function kinds() {
  if (kinCache && kinCache.p === P() && kinCache.f === F() && kinCache.who === focus) return kinCache;
  const par = i => Tree.parentsOf(P(), F(), i), dad = (a, b) => /^m/i.test(P()[b].sex) - /^m/i.test(P()[a].sex);
  const top = par(focus).sort(dad), lines = [];
  // a parent with no parents of their own on the tree stands for the whole of that side
  top.forEach((x, n) => { const g = par(x).sort(dad); (g.length ? g : [x]).forEach((id, m) => lines.push({ id, hue: HUES[(top.length === 1 ? 0 : n * 2) + m] })); });
  if (!lines.length) lines.push({ id: focus, hue: HUES[0] });
  const of = new Map(), near = new Map(), sur = {};
  lines.forEach((l, n) => {
    const up = new Set([l.id]); for (const x of up) par(x).forEach(y => up.add(y));
    const all = new Set(up); for (const x of all) for (const pr of Tree.partnersOf(P(), F(), x)) Tree.kidsOf(P(), pr.fid).forEach(k => all.add(k));
    for (const x of all) of.has(x) ? of.get(x).push(n) : of.set(x, [n]);
    const p = P()[l.id]; l.name = p.birthSurname || p.name.split(' ').at(-1);
    for (const n2 in Tree.weave(P(), F(), l.id, 2)) if (n2) sur[n2] ??= l.hue;
  });
  lines.forEach(l => { if (lines.some(o => o !== l && o.name === l.name)) l.name = P()[l.id].name; });
  // those who married in, and their own people, take after the family they are nearest to
  const q = [...of.keys()]; q.forEach(x => near.set(x, of.get(x).length === 1 ? of.get(x)[0] : -1));
  for (let i = 0; i < q.length; i++) { const x = q[i], o = [...par(x)];
    if (P()[x].parents) o.push(...Tree.kidsOf(P(), P()[x].parents));
    for (const pr of Tree.partnersOf(P(), F(), x)) { if (P()[pr.id]) o.push(pr.id); o.push(...Tree.kidsOf(P(), pr.fid)); }
    for (const y of o) if (!near.has(y)) { near.set(y, near.get(x)); q.push(y); } }
  return kinCache = { p: P(), f: F(), who: focus, lines, of, near, sur };
}
// the colours somebody carries, and whether they were born to them or married in
function hues(id) { const k = kinds(), o = k.of.get(id); if (o) return { c: o.map(n => k.lines[n].hue), born: true }; const n = k.near.get(id); return { c: [n >= 0 ? k.lines[n].hue : PLAIN], born: false }; }
const bands = (c, to = 'right') => c.length === 1 ? c[0] : `linear-gradient(to ${to},${c.map((x, i) => `${x} ${i / c.length * 100}% ${(i + 1) / c.length * 100}%`).join(',')})`;
const band = id => { const h = hues(id); return bands(h.born ? h.c : h.c.map(x => pale(x))); };
const surHue = n => kinds().sur[n] || PLAIN;
function keyBar() {
  const el = $('key'), k = kinds(), on = k.lines.filter(l => L.pos[l.id]);
  el.hidden = on.length < 2; $('chart').classList.toggle('keyed', !el.hidden); setTop(); if (el.hidden) return;
  el.innerHTML = on.map(l => `<button data-go="${esc(l.id)}" style="--c:${l.hue}" title="${esc(P()[l.id].name)}'s family. Tap to go there.">${esc(l.name)}</button>`).join('') ;
}

// ---------- tree
const P = () => D.people, F = () => D.families;
// ---------- a partner's family, kept apart
// Records marked g:'julie' are the family of somebody who is on this tree only as a partner. While
// relations are shown to anyone else they are not there at all: not on a card, in a search, in a count
// or on a map. Once relations are shown to her or one of hers, it is the other way about, and all that
// is left of this side is her partner. Everything on the page reads P() and F(), so swapping those is enough.
const WORLDS = {}, ALL = { people: null, families: null }; let worldNow = '';
// p and f are every record there is: D.people and D.families hold only the world being looked at,
// so splitting again from those would lose the other world.
function split() {
  const p = ALL.people, f = ALL.families; if (!p || !f) return; for (const k in WORLDS) delete WORLDS[k];
  const mine = { people: {}, families: {} }, of = {}; WORLDS[''] = mine;
  for (const i in p) { const g = p[i].g; if (g) (of[g] ||= { people: {}, families: {} }).people[i === g + '@' ? g : i] = p[i]; else mine.people[i] = p[i]; }
  for (const i in f) { const g = f[i].g; if (g) (of[g] ||= { people: {}, families: {} }).families[i] = f[i]; else mine.families[i] = f[i]; }
  for (const g in of) {
    const w = WORLDS[g] = of[g]; if (!w.people[g] || !mine.people[g]) { delete WORLDS[g]; continue; }
    for (const [fid, x] of Object.entries(mine.families)) if (x.a === g || x.b === g) { const o = x.a === g ? x.b : x.a; w.families[fid] = x; if (mine.people[o]) { const q = { ...mine.people[o], parents: '' }, face = (q.pics || []).find(z => z.face || z.kind === 'face');
      // the partner stands here as the join between the two families, with their own face and nothing more
      q.pics = face ? [face] : []; delete q.fame; delete q.tales; w.people[o] = q; } }
  }
  into(worldNow in WORLDS ? worldNow : '');
}
function into(w) { worldNow = w; D.people = WORLDS[w].people; D.families = WORLDS[w].families; }
// which world somebody is looked at from; undefined when they are on no part of the tree
const worldOf = id => WORLDS[id] && id ? id : WORLDS['']?.people[id] ? '' : Object.keys(WORLDS).find(w => WORLDS[w].people[id]);
const known = id => !!id && worldOf(id) !== undefined;
// relations are shown from this person from now on
function aim(id) { const w = worldOf(id); if (w !== undefined && w !== worldNow) { into(w); if (sel && !P()[sel]) sel = null; } focus = id; }
const rel = id => Tree.relation(P(), F(), focus, id);
const relText = id => id === focus ? 'Starting person' : rel(id).t;
// "Connected by marriage of Lois Jean Weber" is not a sentence anyone would say.
const relPhrase = id => { const t = rel(id).t, who = P()[focus].name;
  return t === 'Connected by marriage' ? `Related to ${who} by marriage` : `${t} of ${who}`; };
const yr = s => { const y = Tree.year(s); return y ? (/\b(bef|before)\b/i.test(s) ? 'before ' : /\b(aft|after)\b/i.test(s) ? 'after ' : /\b(abt|about|c|circa|probably|or)\b/i.test(s) ? 'c. ' : '') + y : ''; };
const dates = p => { const b = yr(p.born), d = yr(p.died); return b && d ? `${b} – ${d}` : b ? `Born ${b}` : d ? `Died ${d}` : p.died ? 'Died, date not known' : 'No dates yet'; };
// A name has two short lines on a card. The surname is the part that must never be cut off, so
// when it will not fit the middle names shorten to initials, and then go.
let penG = null; const nameKept = new Map();
document.fonts?.ready.then(() => { nameKept.clear(); if (L) { headline(); paint(true); } });
addEventListener('resize', () => { if (L) headline(); });
function cardName(name, px, size) {
  const k = name + px; if (nameKept.has(k)) return nameKept.get(k);
  penG ||= document.createElement('canvas').getContext('2d'); penG.font = `700 ${size}px Figtree, sans-serif`;
  const v = cardName1(name, px); nameKept.set(k, v); return v;
}
function cardName1(name, px) {
  const long = s => penG.measureText(s).width > px;
  const fits = w => { let n = 1, at = ''; for (const x of w) { if (at && long(at + ' ' + x)) { n++; at = x; } else at = at ? at + ' ' + x : x; } return n < 3; };
  let w = String(name).split(/\s+/), tail = /^(jr|sr|i{1,3}|iv)\.?$/i.test(w.at(-1)) ? 2 : 1;
  if (fits(w) || w.length < 3) return name;
  const mid = i => i > 0 && i < w.length - tail;
  w = w.map((x, i) => mid(i) && /^[A-Z\u00c0-\u00de][^.\s]+$/.test(x) && x.length > 2 ? x[0] + '.' : x); if (fits(w)) return w.join(' ');
  w = w.filter((x, i) => !mid(i) || !/^.\.$/.test(x)); if (fits(w)) return w.join(' ');
  return [w[0], ...w.slice(-tail)].join(' ');
}
const cardRel = t => t.replace(/great-great-/i, '2\u00d7 great-').replace(/(\d+\u00d7) ?great/i, '$1 great').replace(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) cousin/gi, (m, n) => ({ first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', sixth: '6th', seventh: '7th', eighth: '8th', ninth: '9th', tenth: '10th' })[n.toLowerCase()] + ' cousin')
  .replace(/ (once|twice|three times|four times|five times|six times|seven times|eight times|nine times) removed/g, (m, n) => ` ${{ once: 1, twice: 2 }[n] || ['three', 'four', 'five', 'six', 'seven', 'eight', 'nine'].indexOf(n.split(' ')[0]) + 3}\u00d7 removed`).replace(/former (husband|wife)/, 'ex-$1').replace('Connected by marriage', 'By marriage');
const town = s => { const a = String(s || '').split(',').map(x => x.trim()).filter(Boolean), b = a.filter((x, i) => !i && a.length < 3 || !/county|township/i.test(x)); return b.slice(0, 2).join(', ') || String(s || ''); };
const PICRANK = { face: 0, photo: 1, place: 2, grave: 3, doc: 4, shot: 5 };
const face = p => (p.pics || []).find(x => x.face || x.kind === 'face');
const cardPics = p => { const l = (p.pics || []).filter(okPic).sort((a, b) => (a.face ? 0 : PICRANK[a.kind] ?? 1) - (b.face ? 0 : PICRANK[b.kind] ?? 1)); return l; };
const okPic = x => /^photos\/[\w.-]+$/.test(x?.src || '');
// Whole days between two full dates, as a finished number of years, or null.
function age(b, d) { const x = WHEN(b), y = WHEN(d); if (!x?.full || !y?.full) return null; const n = y.y - x.y - (y.t % 1 < x.t % 1 ? 1 : 0); return n >= 0 ? n : null; }
// ---------- the two sides of the family, one for each parent of the person relations are shown from
// Whose lines the chart divides into is a fact about whoever is selected: on Kim Siegfried's card
// they are John Meyer's and Maureen Leahy's. A side is that parent's lineage: the parent, everyone
// they came from, everyone descended from those people, and the families that married into it.
// The chart shows the lineages whose buttons are on, and nobody who is in neither.
let sideCache = null;
function sideCalc() {
  const key = `${focus}|${Object.keys(P()).length}|${Object.keys(F()).length}`;
  if (sideCache?.k === key) return sideCache.v;
  const ps = Tree.parentsOf(P(), F(), focus), out = [], shared = new Set();
  if (ps.length === 2) {
    const blood = id => {
      const up = new Set(), q = [id];
      while (q.length) { const x = q.pop(); if (up.has(x)) continue; up.add(x); q.push(...Tree.parentsOf(P(), F(), x)); }
      const all = new Set(), st = [...up];
      while (st.length) { const i = st.pop(); if (all.has(i)) continue; all.add(i);
        for (const pr of Tree.partnersOf(P(), F(), i)) st.push(...Tree.kidsOf(P(), pr.fid)); }
      return all;
    };
    const got = ps.map(blood), own = new Map(), q = [];
    got.forEach((g, i) => g.forEach(x => { if (got[1 - i].has(x)) shared.add(x); else { own.set(x, i); q.push(x); } }));
    // The couple's own descendants belong to both sides, and so do the people they married. Those
    // spouses' families do not: Jacqueline is on Kim's chart as her brother's wife, her parents are not.
    for (const x of [...shared]) for (const pr of Tree.partnersOf(P(), F(), x)) if (P()[pr.id] && !own.has(pr.id)) shared.add(pr.id);
    // a family that married into one side, or a sibling with no parents recorded, joins that side
    const near = id => { const o = Tree.parentsOf(P(), F(), id), fid = P()[id].parents;
      if (fid) o.push(...Tree.kidsOf(P(), fid));
      for (const pr of Tree.partnersOf(P(), F(), id)) { if (P()[pr.id]) o.push(pr.id); o.push(...Tree.kidsOf(P(), pr.fid)); }
      return o; };
    for (let h = 0; h < q.length; h++) for (const y of near(q[h])) if (!own.has(y) && !shared.has(y)) { own.set(y, own.get(q[h])); q.push(y); }
    ps.forEach((id, i) => out.push({ id, name: (P()[id].call || P()[id].name.split(' ')[0]), set: new Set([...own].filter(([, v]) => v === i).map(([k]) => k)) }));
  }
  const v = { list: out, shared };
  sideCache = { k: key, v }; return v;
}
function sideSets() { return sideCalc().list; }
// A side named as 'quiet' in meta/tree starts hidden, so each parent's relatives see their own branch first.
function sideOff(id) { const v = store.get('side:' + id); return v ? v === 'off' : id === D.meta.tree?.quiet; }
let hideCache = null;
function hiddenSide() {
  const { list: ss, shared } = sideCalc(), on = ss.filter(sd => !sideOff(sd.id));
  const key = `${focus}|${on.map(sd => sd.id).join()}|${Object.keys(P()).length}|${Object.keys(F()).length}`;
  if (hideCache?.k === key) return hideCache.v;
  const off = new Set();
  if (ss.length === 2) {
    // the selected person, whoever they married and their children stay whatever is switched off
    const keep = new Set([focus]);
    for (const pr of Tree.partnersOf(P(), F(), focus)) { keep.add(pr.id); Tree.kidsOf(P(), pr.fid).forEach(k => keep.add(k)); }
    if (on.length) {
      shared.forEach(x => keep.add(x));
      on.forEach(sd => sd.set.forEach(x => keep.add(x)));
      ss.forEach(sd => keep.add(sd.id)); // the parents stand as a couple while either side shows
    }
    for (const id in P()) if (!keep.has(id)) off.add(id);
  }
  hideCache = { k: key, v: off }; return off;
}
// What the widest view holds, in words. It said "Everyone (100)" on Kim's chart, which read as
// though the chart had not been narrowed to her family at all.
function wholeName() {
  const ss = sideSets(); if (ss.length !== 2) return 'Everyone';
  const who = (P()[focus].call || P()[focus].name.split(' ')[0]), on = ss.filter(sd => !sideOff(sd.id));
  return on.length === 2 ? `All of ${who}'s family` : on.length ? `All of ${on[0].name}'s side` : `Just ${who}'s household`;
}
function sideBtns() {
  const el = $('sides'), ss = sideSets();
  el.innerHTML = ss.length === 2 ? ss.map(sd => `<button data-side="${esc(sd.id)}" aria-pressed="${!sideOff(sd.id)}" title="${sd.set.size} people">${esc(sd.name)}'s side</button>`).join('') : '';
}
// ---------- branches that open and fold
// Everybody at once cannot be drawn compactly: the fullest generation alone is half a million
// pixels wide. So the chart starts as a small tree that is all joined together, and wherever the
// family carries on there is a + with the number of people beyond it. `opens` holds what has been
// opened: a key for the button, the card it hangs from, and who it brought in.
const opens = new Map(); let stubs = [];
// the people one step away from somebody
function beside(id) {
  const o = Tree.parentsOf(P(), F(), id), f = P()[id].parents;
  if (f && !o.length) o.push(...Tree.kidsOf(P(), f));
  for (const pr of Tree.partnersOf(P(), F(), id)) { if (P()[pr.id]) o.push(pr.id); o.push(...Tree.kidsOf(P(), pr.fid)); }
  return o;
}
function stubCalc() {
  if (view === 'full' || onlyLine) return [];
  const all = visible('full'), got = new Map(), seen = new Set(), q = [];
  const seed = (key, at, fid, ids) => { for (const x of ids) if (all[x] && !VP[x] && !seen.has(x)) { seen.add(x); if (!got.has(key)) got.set(key, { key, at, fid, n: 0, rings: [] }); q.push([x, 0, got.get(key)]); } };
  for (const id in VP) for (const pr of Tree.partnersOf(P(), F(), id)) seed(VP[pr.id] ? 'd:' + pr.fid : 'p:' + id, id, VP[pr.id] ? pr.fid : null, [pr.id, ...Tree.kidsOf(P(), pr.fid)]);
  for (const id in VP) { const o = Tree.parentsOf(P(), F(), id); seed('u:' + id, id, null, o.length ? o : P()[id].parents ? Tree.kidsOf(P(), P()[id].parents) : []); }
  for (let i = 0; i < q.length; i++) { const [x, d, s] = q[i]; s.n++; (s.rings[d] ||= []).push(x); for (const y of beside(x)) if (all[y] && !VP[y] && !seen.has(y)) { seen.add(y); q.push([y, d + 1, s]); } }
  // a side of the family that is switched off is one more branch to open
  for (const sd of sideSets()) if (VP[sd.id] && sideOff(sd.id) && sd.set.size > 1) got.set('u:' + sd.id, { key: 'u:' + sd.id, at: sd.id, side: true, n: sd.set.size - 1, rings: [] });
  return [...got.values()];
}
// keep a card where it is on the screen while the chart around it changes
function holding(id, change) {
  const st = $('stage'), a = L?.pos[id]; change(); const b = L?.pos[id];
  if (a && b) { st.scrollLeft += (b.x - a.x) * zoom; st.scrollTop += (b.y - a.y) * zoom; paint(true); placeGens(); miniPaint(); }
}
function openStub(key) {
  const s = stubs.find(x => x.key === key); if (!s) return;
  if (s.side) { store.set('side:' + s.at, 'on'); lastFit = false; holding(s.at, draw); return; }
  // a ring at a time, but enough of them that one tap is worth making
  const ids = []; for (const g of s.rings) { if (ids.length && ids.length + g.length > 26) break; ids.push(...g); }
  const was = opens.get(key); lastFit = false;
  holding(s.at, () => { opens.set(key, { at: s.at, ids: was ? was.ids.concat(ids) : ids }); draw(); });
}
function foldStub(key) {
  const at = opens.get(key)?.at; lastFit = false;
  const go = () => { if (key === 'all') { opens.clear(); if (view === 'full') { view = 'all'; store.set('view', view); } if (lineOf) dropLine(); } else opens.delete(key); if (sel && !(sel in visible())) sel = null; draw(); };
  if (at) holding(at, go); else { go(); fit(); }
}
// every branch, one step further. Past a few thousand people it is simply everybody.
function openMore() {
  const ids = []; for (const s of stubs) { if (s.side) store.set('side:' + s.at, 'on'); else ids.push(...s.rings[0]); }
  lastFit = false; const at = sel && VP[sel] ? sel : focus;
  holding(at, () => { if (Object.keys(VP).length + ids.length > 3000) { view = 'full'; store.set('view', view); opens.clear(); } else opens.set('step:' + opens.size + ':' + ids.length, { at: focus, ids }); draw(); });
}
// open the way to somebody who is not out yet: everyone between, both parents at each step, and
// their own household
function openTo(id) {
  const path = rel(id).path || [], ids = new Set(path); if (!path.length) return false;
  for (const x of path) Tree.parentsOf(P(), F(), x).forEach(y => ids.add(y));
  for (const pr of Tree.partnersOf(P(), F(), id)) { if (P()[pr.id]) ids.add(pr.id); Tree.kidsOf(P(), pr.fid).forEach(k => ids.add(k)); }
  const old = [...opens.keys()].filter(k => k.startsWith('to:')); if (old.length > 5) opens.delete(old[0]);
  opens.set('to:' + id, { at: focus, ids: [...ids] }); return id in visible();
}
function reveal(id) { if (id in visible() || openTo(id)) return; if (id in visible('full')) { view = 'full'; $('view').value = view; } }

function visible(v = view) {
  const off = hiddenSide(), cut = o => off.size ? Object.fromEntries(Object.entries(o).filter(([i]) => !off.has(i))) : o;
  if (v === 'full') return cut(P());
  const keep = new Set([focus]), up = new Map([[focus, 0]]), q = [focus], add = i => P()[i] && keep.add(i);
  while (q.length) { const x = q.shift(); for (const y of Tree.parentsOf(P(), F(), x)) if (!up.has(y)) { up.set(y, up.get(x) + 1); q.push(y); } }
  if (v === 'line') { up.forEach((_, i) => add(i)); if (P()[focus].parents) Tree.kidsOf(P(), P()[focus].parents).forEach(add); }
  else {
    // Following the descendants used to call itself for every child. Someone reachable down
    // several lines was walked once per line, and on a tree this size that ran out of stack.
    // Walked from a list, with everyone marked as they are reached, each person is done once.
    const done = new Set(), stack = [];
    const down = () => { while (stack.length) { const i = stack.pop(); if (done.has(i)) continue; done.add(i); add(i);
      for (const x of Tree.partnersOf(P(), F(), i)) { add(x.id); for (const k of Tree.kidsOf(P(), x.fid)) if (!done.has(k)) stack.push(k); } } };
    up.forEach((g, i) => { if (g <= (v === 'wide' ? 5 : v === 'all' ? 2 : 3)) { stack.push(i); down(); } });
  }
  if (v === 'all') up.forEach((g, i) => { if (g <= 5) add(i); });
  Tree.partnersOf(P(), F(), focus).forEach(x => { add(x.id); Tree.kidsOf(P(), x.fid).forEach(add); });
  if (v === view) for (const o of opens.values()) if (keep.has(o.at)) o.ids.forEach(add);
  return cut(Object.fromEntries(Object.entries(P()).filter(([i]) => keep.has(i))));
}
// The heading is the birth surnames of the parents of whoever relations are shown from, father's
// first. Without both of those it is the two strongest surname lines, and since shares often tie,
// a tie goes to the surname whose nearest ancestor is closest.
let nearSur = null, nearFor = '';
function surnameNear(n) {
  if (nearFor !== focus) {
    nearFor = focus; nearSur = new Map();
    let gen = [focus], step = 0, seen = new Set(gen);
    while (gen.length && step < 12) {
      for (const i of gen) { const b = P()[i] && P()[i].birthSurname; if (b && !nearSur.has(b)) nearSur.set(b, step); }
      const next = [];
      for (const i of gen) for (const p of Tree.parentsOf(P(), F(), i)) if (!seen.has(p)) { seen.add(p); next.push(p); }
      gen = next; step++;
    }
  }
  return nearSur.has(n) ? nearSur.get(n) : 99;
}
function treeName() {
  if (!P()[focus]) return '';
  const own = Tree.parentsOf(P(), F(), focus).map(i => P()[i]).sort((a, b) => /^m/i.test(b.sex) - /^m/i.test(a.sex)).map(p => p.birthSurname);
  if (own.length === 2 && own[0] && own[1]) return (own[0] === own[1] ? own[0] : own.join(' ')) + ' family tree';
  const mix = Object.entries(Tree.weave(P(), F(), focus)).filter(([n, v]) => n && v > .001)
    .sort((a, b) => b[1] - a[1] || surnameNear(a[0]) - surnameNear(b[0]));
  const two = mix.slice(0, 2).map(x => x[0]);
  return two.length ? two.join(' ') + ' family tree' : '';
}
function headline() {
  const h = document.querySelector('h1'); if (!h) return;
  const n = treeName(); if (!n) return;
  h.textContent = n; h.style.fontSize = ''; h.classList.remove('two');
  // a long pair of surnames is set smaller, never cut off, and on two lines before it gets too small
  const long = () => h.scrollWidth > h.clientWidth; let s = parseFloat(getComputedStyle(h).fontSize);
  if (long()) { while (long() && s > 15) h.style.fontSize = (s -= .5) + 'px'; if (long()) h.classList.add('two'); else h.style.fontSize = s - .5 + 'px'; }
  document.title = n;
  h.title = `Named for the family of ${P()[focus].name}`;
}

// ---------- generations
const ROW = () => Tree.H + Tree.RG, ROWY = i => L?.rowY ? L.rowY[i] : Tree.PAD + i * ROW(), ROWH = i => L.rowY ? L.rowY[i + 1] - L.rowY[i] : ROW();
// on a chart of everybody a band holds the ancestors of one generation with their families under them
const rowOf = id => L.band ? L.band[id] : Math.round((L.pos[id].y - Tree.PAD) / ROW());
// A row holds everyone standing the same number of steps from the starting person, which is
// not the same as everyone being their parents or their children. A row labelled "Children"
// held 159 people, nearly all of them somebody else's. The rows are named for the generation
// now, which is what they actually are.
function genName(d, who) {
  const g = n => n < 1 ? '' : n < 2 ? 'Great-' : `${n}× great-`;
  const up = x => x[0].toUpperCase() + x.slice(1);
  if (!d) return `${who}'s generation`;
  if (d > 0) return (d === 1 ? 'Parents' : up(g(d - 2) + 'grandparents')) + "' generation";
  return (-d === 1 ? "Children's" : up(g(-d - 2) + "grandchildren's")) + ' generation';
}
function gens() {
  const el = $('gens'); if (!L || !P()[focus]) { el.innerHTML = ''; return; }
  // The rail names each row by its distance from the starting person -- parents, grandparents.
  // Narrowing the chart to who someone came from leaves the starting person off it, since they
  // are a descendant, and the rail then had nobody to count from. Fall back to whoever the chart
  // was narrowed to, and failing that to anyone on it.
  const anchor = L.pos[focus] ? focus : (sel && L.pos[sel] ? sel : Object.keys(L.pos)[0]);
  if (!anchor) { el.innerHTML = ''; return; }
  el.setAttribute('aria-hidden', 'false');
  const here = rowOf(anchor);
  const born = Array.from({ length: L.rows }, () => []);
  for (const id in L.pos) { const y = Tree.year(P()[id].born); if (y) born[rowOf(id)].push(y); }
  const first = (P()[anchor].call || P()[anchor].name.split(' ')[0]);
  const dec = y => Math.floor(y / 10) * 10;
  const count = Array.from({ length: L.rows }, () => 0);
  for (const id in L.pos) count[rowOf(id)]++;

  // A row holds everyone the same number of steps from the starting person, which is not at all
  // the same as everyone in it being born around the same time. Wayne was born in 1930, yet the
  // row he stands in held 467 people whose middle year was the 1910s, and the row of his own
  // children read "born 1910s to 1970s", which no child of his could manage. The dates were
  // describing whichever hundreds of people the bulk downloads had landed at that depth through
  // long chains of marriage, while the name above them promised Wayne's parents or Wayne's
  // children. So the dates now come from the starting person's own line -- their ancestors,
  // their descendants and the partners along the way -- which is what the name refers to. Where
  // that line has nobody dated at a given depth, the row is given no date at all rather than a
  // wrong one, and the spread of everyone standing there is offered separately.
  const ours = lineage(anchor).who;
  const mine = Array.from({ length: L.rows }, () => []);
  for (const id of ours) if (L.pos[id]) { const y = Tree.year(P()[id].born); if (y) mine[rowOf(id)].push(y); }

  el.innerHTML = Array.from({ length: L.rows }, (_, i) => {
    const b = born[i].slice().sort((m, n) => m - n), k = count[i];
    const m = mine[i].slice().sort((x, y) => x - y);
    let when = '', also = '', name = genName(here - i, first);
    if (L.band && here > i) name = name.replace(/' generation$/, ' and their families');
    if (m.length) {
      const lo = m[0], hi = m[m.length - 1];
      when = hi - lo > 25 ? `born ${dec(lo)}s to ${dec(hi)}s` : `born about ${dec(m[m.length >> 1])}s`;
      if (b.length > m.length) {
        const blo = b[Math.floor(b.length * .1)], bhi = b[Math.floor(b.length * .9)];
        if (dec(blo) !== dec(lo) || dec(bhi) !== dec(hi)) also = `others here born ${dec(blo)}s to ${dec(bhi)}s`;
      }
    } else if (b.length) {
      // nobody of this line is dated at this depth, so the dates are only of the others in the row
      const lo = dec(b[Math.floor(b.length * .1)]), hi = dec(b[Math.floor(b.length * .9)]);
      also = `others here born ${lo === hi ? `about ${lo}s` : `${lo}s to ${hi}s`}`;
    }
    return `<b data-y="${ROWY(i) + Tree.H / 2}" role="button" tabindex="0" title="Go to this generation"><em><span class="full">${esc(name)}</span><span class="brief">${esc(here - i ? name.replace(/('s|')? generation$| and their families$/, '') : name)}</span></em><i>${k.toLocaleString()}<span class="lg"> ${k === 1 ? 'person' : 'people'}</span></i>${when ? `<u>${when}</u>` : ''}${also ? `<u class="aside">${esc(also)}</u>` : ''}</b>`;
  }).join('');
  placeGens();
}
$('world').addEventListener('click', e => { const b = e.target.closest('[data-clan]'); if (!b) return; e.stopPropagation(); lastFit = false; setZoom(.2); center(b.dataset.clan); });
$('gens').onclick = e => {
  const b = e.target.closest('b'); if (!b || !L) return;
  const st = $('stage'); st.scrollTo({ top: (+b.dataset.y - Tree.H) * zoom - st.clientHeight / 2 + $('size').offsetTop, behavior: 'smooth' });
};
// the names of the generations start switched off on a phone, where room is short, and on everywhere else
const gensOff = () => (store.get('gens') || (matchMedia('(max-width:760px)').matches ? 'off' : 'on')) === 'off';
function placeGens() {
  const el = $('gens'), st = $('stage'); if (!el.firstChild) return;
  el.classList.toggle('off', gensOff());
  // the rail is beside the chart, not over it, so rows are placed against the stage's own scroll
  const off = $('size').offsetTop - st.scrollTop;
  // on a phone the names float over the chart, each in the gap above its row so that no card is covered
  const slim = matchMedia('(max-width:760px)').matches, lift = slim ? Tree.H / 2 : 0; el.style.top = slim ? st.offsetTop + 'px' : '';
  // zoomed far out there is no room for every name, so only as many as fit are shown
  const tiny = L.rowY ? zoom < .3 : ROW() * zoom < 60; el.classList.toggle('tiny', tiny); let last = -99, i = 0;
  for (const b of el.children) { let y = (+b.dataset.y - lift) * zoom + off - (slim ? tiny ? 3 : 5 : 0);
    // a deep band keeps its name in view for as long as any of it is
    if (L.rowY) y = Math.min(Math.max(y, slim ? 14 : 34), y + (ROWH(i) - Tree.H) * zoom - 20); i++;
    b.style.top = y + 'px'; const no = tiny && y - last < 30; b.style.visibility = no ? 'hidden' : ''; if (!no) last = y; }
}
// ---------- drawing
// This chart used to rebuild every card and every thread on every draw. At 8,800 people that
// meant parsing 8,612 cards and some 8,000 SVG paths out of one HTML string, so simply choosing
// a person cost seconds on a phone. Three things changed. The layout is computed once per
// structure instead of once per draw. Only the part of the chart you can actually see is put
// into the page. And below the zoom at which the writing on a card is legible, people are drawn
// as plain coloured marks in the one SVG rather than as cards.
let layoutSig = '', famBox = {}, painted = '', hits = new Set(), DETAIL = 0.34;

// kept by signature, and thrown away whenever the people or families change under them
const LAYOUTS = new Map(); let lastCard = null;
function structSig() { return `${Object.keys(P()).length}|${view}|${focus}|${[...opens].map(([k, o]) => k + o.ids.length).join()}|${[...hiddenSide()].sort().join(',')}|${onlyLine ? (upOnly ? 'up' : 'only') + lineOf : ''}`; }
const overlaps = (b, r) => b[0] < r[2] && b[2] > r[0] && b[1] < r[3] && b[3] > r[1];

// the rectangle of the chart now on screen, in chart units, with a margin either side so that
// a small scroll does not need a repaint
function seenRect() {
  const st = $('stage'), sz = $('size'), w = st.clientWidth / zoom, h = st.clientHeight / zoom;
  const x = (st.scrollLeft - sz.offsetLeft) / zoom, y = (st.scrollTop - sz.offsetTop) / zoom;
  const m = Math.max(420, w * .55, h * .55);
  return [x - m, y - m, x + w + m, y + h + m];
}

// a line through these corners, each of them rounded, going down, across, down
function bent(p) {
  p = p.filter((q, i) => !i || Math.abs(q[0] - p[i - 1][0]) > 1 || Math.abs(q[1] - p[i - 1][1]) > .5);
  let d = `M${p[0][0]} ${p[0][1]}`;
  for (let i = 1; i < p.length; i++) {
    const [x0, y0] = p[i - 1], [x, y] = p[i], n = p[i + 1], up = Math.abs(x - x0) < 1.5, len = up ? Math.abs(y - y0) : Math.abs(x - x0);
    const turn = n && up !== Math.abs(n[0] - x) < 1.5, r = turn ? Math.min(10, len / 2, (up ? Math.abs(n[0] - x) : Math.abs(n[1] - y)) / 2) : 0;
    d += up ? `V${y - r * Math.sign(y - y0)}` : `H${x - r * Math.sign(x - x0)}`;
    if (turn) d += `Q${x} ${y} ${up ? x + r * Math.sign(n[0] - x) : x} ${up ? y : y + r * Math.sign(n[1] - y)}`;
  }
  return d;
}

// how far each family's threads reach, so the ones off screen can be skipped
function boxes() {
  const b = {};
  for (const fid in L.join) {
    const j = L.join[fid], f = F()[fid]; if (!j || !f) continue;
    let x0 = j.x, y0 = j.y, x1 = j.x, y1 = j.y;
    const eat = id => { const q = L.pos[id]; if (!q) return; if (q.x - 88 < x0) x0 = q.x - 88; if (q.x + 88 > x1) x1 = q.x + 88; if (q.y < y0) y0 = q.y; if (q.y + Tree.H > y1) y1 = q.y + Tree.H; };
    eat(f.a); eat(f.b); for (const k of (L.kids[fid] || [])) eat(k);
    if (L.via) for (const k of L.kids[fid] || []) { const v = L.via[k]; if (v?.sx != null) { x0 = Math.min(x0, v.sx); x1 = Math.max(x1, v.sx); } for (const q of v?.pts || []) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } }
    b[fid] = [x0, y0, x1, y1];
  }
  return b;
}

// the families along the path between the chosen person and the starting person
function litFamilies(path) {
  const out = new Set();
  for (let i = 0; i < path.length - 1; i++) {
    const x = path[i], y = path[i + 1], fx = P()[x]?.parents, fy = P()[y]?.parents;
    if (fx && (F()[fx]?.a === y || F()[fx]?.b === y)) out.add(fx);
    if (fy && (F()[fy]?.a === x || F()[fy]?.b === x)) out.add(fy);
    if (fx && fx === fy) out.add(fx);
    for (const pr of Tree.partnersOf(P(), F(), x)) if (pr.id === y) out.add(pr.fid);
  }
  return out;
}

// Everyone above and below one person, with the partners along the way, and the families that
// join them. Selecting someone used to light only the thread back to the starting person, which
// is no help when what you want is to follow Jean's line up through her parents and down through
// her children while the other eight thousand people step back.
// lineOf is whose line it is. It stays put while other cards in the line are opened, so tapping
// somebody's daughter no longer rebuilds the whole chart around her.
let follow = false, onlyLine = false, upOnly = false, lineOf = null;
const lineMode = () => !follow ? 'all' : !onlyLine ? 'lit' : upOnly ? 'up' : 'only';
function dropLine() { for (const k of [...opens.keys()]) if (k.startsWith('line:')) opens.delete(k); follow = onlyLine = upOnly = false; lineOf = null; }
// One choice, four settings. It used to be three buttons whose words changed under the finger.
function setLine(mode, id) {
  const was = onlyLine;
  if (mode === 'all') dropLine();
  else { lineOf = id; follow = true; onlyLine = mode !== 'lit'; upOnly = mode === 'up'; }
  lastFit = false; lineBar();
  if (mode === 'lit') {
    // a line is only worth lighting if all of it is out, so its branches open by themselves
    for (const k of [...opens.keys()]) if (k.startsWith('line:')) opens.delete(k);
    if (view !== 'full') opens.set('line:' + id, { at: id, ids: [...lineage(id, false, visible('full')).who] });
  }
  if (mode === 'lit' && !was || mode === 'all' && !was) holding(id && L?.pos[id] ? id : focus, draw);
  else { draw(); setZoom(onPhone() ? .62 : .8); center(sel && VP[sel] ? sel : lineOf && VP[lineOf] ? lineOf : focus); }
  paint(true); miniPaint();
}
const pool = () => VP;
function lineBar() {
  const b = $('linebar'), m = lineMode(); b.hidden = m === 'all' || !P()[lineOf]; if (b.hidden) return;
const w = P()[lineOf].name.split(' '), nm = esc(w.length > 1 ? `${P()[lineOf].call || w[0]} ${w.at(-1)}` : w[0]);
  b.innerHTML = `<span>${{ lit: `<b>${nm}'s</b> line lit up`, only: `Only <b>${nm}'s</b> line`, up: `Only <b>${nm}'s</b> ancestors` }[m]}</span><button data-line="all">Show everyone</button>`;
}
function lineage(id, upOnly, VP = pool()) {
  const who = new Set([id]), fam = new Set();
  const up = [id];
  for (let i = 0; i < up.length; i++) {
    const f = P()[up[i]] && P()[up[i]].parents;
    if (!f || !F()[f]) continue;
    fam.add(f);
    for (const x of [F()[f].a, F()[f].b]) if (x && VP[x] && !who.has(x)) { who.add(x); up.push(x); }
  }
  // The line that goes up is the one people mean by "where do I come from". Following it down
  // as well brings in every cousin, their husbands and wives and all of their children, which on
  // this tree is most of the chart again.
  if (upOnly) return { who, fam };
  const dn = [id];
  for (let i = 0; i < dn.length; i++) {
    for (const pr of Tree.partnersOf(P(), F(), dn[i])) {
      if (VP[pr.id]) who.add(pr.id);
      fam.add(pr.fid);
      for (const k of Tree.kidsOf(P(), pr.fid)) if (VP[k] && !who.has(k)) { who.add(k); dn.push(k); }
    }
  }
  return { who, fam };
}

// ---------- how much of someone's pedigree is actually known
// Nicholas kept asking whether he should be nearer half traced. The percentages on a card answer
// that for the whole line at once, which hides where the holes are. Counted generation by
// generation it is stark: his parents and grandparents are complete, six of his eight
// great-grandparents are known, and both of the missing two are the parents of one man, John
// Meyer. Every empty slot in his first four generations hangs under that one gap.
const GENNAME = ['Parents', 'Grandparents', 'Great-grandparents', '2\u00d7 great-grandparents',
  '3\u00d7 great-grandparents', '4\u00d7 great-grandparents', '5\u00d7 great-grandparents',
  '6\u00d7 great-grandparents', '7\u00d7 great-grandparents', '8\u00d7 great-grandparents'];
function pedigree(id) {
  const rows = [], stops = [];
  let cur = [id];
  for (let g = 0; g < GENNAME.length && cur.some(Boolean); g++) {
    const nxt = [];
    for (const i of cur) {
      const f = i ? F()[P()[i] && P()[i].parents] : null;
      // Somebody on the chart with nobody above them is where a line stops, and saying who they
      // are is far more use than saying how many slots are empty. They stand in the row this
      // pass is reading FROM, which is one nearer than the row it is filling: John Meyer has no
      // parents, and he is Nicholas's grandfather, not his great-grandfather.
      if (i && !f && g) stops.push({ id: i, g: g - 1 });
      for (const w of ['a', 'b']) { const x = f && f[w]; nxt.push(x && P()[x] ? x : null); }
    }
    rows.push(nxt); cur = nxt;
  }
  return { rows, stops };
}
function pedigreeHtml(id) {
  const { rows, stops } = pedigree(id);
  if (!rows.length || !rows[0].some(Boolean)) return '';
  const lines = rows.map((r, g) => {
    const k = r.filter(Boolean).length, n = 2 ** (g + 1);
    return `<span><i>${GENNAME[g]}</i><b>${k} of ${n}</b><u style="--f:${(k / n * 100).toFixed(1)}%"></u></span>`;
  }).join('');
  // the nearest places the line runs out, which are the ones worth chasing
  const near = stops.filter(x => x.g <= 3).sort((a, b) => a.g - b.g).slice(0, 6);
  const nm1 = g => GENNAME[g].toLowerCase().replace(/parents$/, 'parent');
  const say = near.length
    ? `<small class="aside">The line stops at ${near.map(x => `${esc(P()[x.id].name)} (${nm1(x.g)})`).join(', ')}.</small>`
    : '';
  return `<div class="ped"><small>How far back the line is known</small><div class="pedrows">${lines}</div>${say}</div>`;
}

function paint(force) {
  if (!L || !P()) return;
  const r = seenRect(), detail = zoom >= DETAIL, grid = 240;
  const key = [layoutSig, detail, sel, follow, lineOf, hits.size, ...r.map(v => Math.round(v / grid))].join('|');
  if (!force && key === painted) return;
  painted = key;

  const tracking = follow && !onlyLine && P()[lineOf];
  const line = tracking ? lineage(lineOf) : null;
  const path = !tracking && !onlyLine && sel && sel !== focus && P()[sel] ? rel(sel).path : [];
  const lit = tracking ? line.who : new Set(path);
  const litFam = tracking ? line.fam : litFamilies(path);
  const dim = tracking ? true : path.length > 0;
  let s = Array.from({ length: L.rows }, (_, i) => i % 2 ? `<rect x="0" y="${ROWY(i) - Tree.RG / 2}" width="${L.w}" height="${ROWH(i)}" fill="#ffffff0d"/>` : '').join('');
  let labels = '';

  // One line to a family. A stem comes down from the couple, a bar runs across, and each child has
  // a drop from it. It used to be two lines to every child, one for each parent.
  for (const fid in famBox) {
    if (!overlaps(famBox[fid], r) && !(dim && litFam.has(fid))) continue;
    const f = F()[fid], j = L.join[fid], a = VP[f.a], b = VP[f.b], noTop = !a && !b, kids = L.kids[fid] || [];
    const on = !dim || litFam.has(fid); let y0 = j.y;
    if (a && b) {
      const [l, rt] = [L.pos[f.a], L.pos[f.b]].sort((m, n) => m.x - n.x), o = on ? 1 : .3, step = Math.abs(rt.y - l.y) > 1;
      let y = l.y + Tree.H / 2; const y2 = rt.y + Tree.H / 2, gone = f.status === 'divorced' || f.status === 'apart', word = !gone ? '' : f.status === 'apart' ? 'separated' : 'divorced';
      const wed = d => `<path opacity="${o}" d="${d}" fill="none" stroke="#fff" stroke-width="3"${gone ? ' stroke-dasharray="11 8"' : ''}/>`;
      if (step) {
        // Husband and wife are not always the same number of generations from the starting person,
        // so some marriages join two rows with an elbow that lands on both cards.
        const mx = (l.x + rt.x) / 2; s += wed(`M${l.x + 88} ${y}H${mx}V${y2}H${rt.x - 88}`);
        if (detail && word) labels += `<em style="left:${mx}px;top:${(y + y2) / 2 - 7}px">${word}</em>`;
      } else {
        // a third husband or wife stands beyond the second, so that line runs lower, behind the card between
        if (rt.x - l.x > 300) y = y0 = y + 26;
        s += wed(`M${l.x + 88} ${y}H${rt.x - 88}`);
        if (detail && word) labels += `<em style="left:${j.x}px;top:${y - 7}px">${word}</em>`;
      }
    }
    if (!kids.length || noTop && kids.length < 2) continue;
    const one = noTop ? null : hues(kids[0]), col = noTop ? MIXED : one.c.length > 1 ? MIXED : one.born ? one.c[0] : pale(one.c[0], '#4a1c40', .62);
    const ds = { on: '', off: '', far: '' };
    for (const k of kids) {
      const c = L.pos[k]; if (!c) continue;
      const alight = !dim || (lit.has(k) && litFam.has(fid));
      const v = L.via?.[k];
      if (v) { ds[alight && L.far.has(k) && !dim ? 'far' : alight ? 'on' : 'off'] += bent([[j.x, y0], ...v.pts ? v.pts : [[j.x, v.y]], ...(v.pts ? [] : v.sx == null ? [[c.x, v.y]] : [[v.sx, v.y], [v.sx, v.ty], [c.x, v.ty]]), [c.x, c.y]]); continue; }
      const dx = c.x - j.x, t = c.y, yb = noTop ? j.y : t - 76 + (L.lane[fid]?.[L.gen[k]] ?? .5) * 44, q = Math.min(10, Math.abs(dx) / 2) * Math.sign(dx);
      ds[alight ? 'on' : 'off'] += Math.abs(dx) < 2 ? `M${j.x} ${y0}V${t}` : `M${j.x} ${y0}V${yb - Math.abs(q)}Q${j.x} ${yb} ${j.x + q} ${yb}H${c.x - q}Q${c.x} ${yb} ${c.x} ${yb + Math.abs(q)}V${t}`;
    }
    // parents and child in different boxes: a finer line, since it has further to go
    if (ds.far) s += `<path d="${ds.far}" fill="none" stroke="${col}" stroke-width="2.5" opacity=".5"/>`;
    for (const w of ['off', 'on']) if (ds[w]) s += `<path d="${ds[w]}" fill="none" stroke="${col}" stroke-width="${dim && w === 'on' ? 6 : 4}" opacity="${w === 'on' ? 1 : .25}"/>`;
    if (noTop && kids.length > 1) {
      const on2 = !dim || kids.some(k => lit.has(k) && litFam.has(fid));
      s += `<circle cx="${j.x}" cy="${j.y}" r="7" fill="${MIXED}" opacity="${on2 ? 1 : .25}"/>`;
      if (detail) labels += `<em class="joined" style="left:${j.x}px;top:${j.y - 12}px">parents not known yet</em>`;
    }
  }

  // where a branch carries on, and the way to put it back once it is open
  if (detail && !onlyLine) {
    const where = (key, at) => { const q = L.pos[at], up = key[0] === 'u', j = key[0] === 'd' && L.join[key.slice(2)]; return q && [j ? j.x : q.x, up ? q.y - 9 : (j && F()[key.slice(2)] ? Math.max(...[F()[key.slice(2)].a, F()[key.slice(2)].b].map(i => L.pos[i]?.y ?? 0)) : q.y) + Tree.H + 7, up]; };
    const out = w => !w || w[0] < r[0] || w[0] > r[2] || w[1] < r[1] || w[1] > r[3], some = new Set(stubs.map(x => x.key));
    for (const x of stubs) { const w = where(x.key, x.at); if (out(w)) continue;
      const busy = !w[2] && (x.key[0] === 'd' ? (L.kids[x.key.slice(2)] || []).length : Tree.partnersOf(P(), F(), x.at).some(p => (L.kids[p.fid] || []).length));
      const say = `Open ${x.n.toLocaleString()} more ${x.n === 1 ? 'relative' : 'relatives'} ${w[2] ? 'above' : 'below'} ${P()[x.at].name}`;
      labels += `<button class="stub${w[2] ? ' up' : ''}${busy ? ' by' : ''}" data-open="${esc(x.key)}" data-at="${esc(x.at)}" style="left:${w[0]}px;top:${w[1]}px" title="${esc(say)}" aria-label="${esc(say)}">+${x.n.toLocaleString()}</button>`; }
    for (const [key, o] of opens) { if (some.has(key) || !/^[udp]:/.test(key) || !L.pos[o.at]) continue; const w = where(key, o.at); if (out(w)) continue;
      labels += `<button class="stub shut by${w[2] ? ' up' : ''}" data-fold="${esc(key)}" style="left:${w[0]}px;top:${w[1]}px" title="Fold this branch back up" aria-label="Fold this branch back up">\u2212</button>`; }
  }

  let cards = '', shown = 0;
  if (detail) {
    for (const id in L.pos) {
      const q = L.pos[id]; if (q.x + 88 < r[0] || q.x - 88 > r[2] || q.y + Tree.H < r[1] || q.y > r[3]) continue;
      const p = P()[id]; if (!p) continue;
      const im = face(p); shown++;
      // How much is known about this person, so you can see from the chart which cards are
      // worth opening. A tree this size is mostly thin records with a few rich ones in it.
      const np = (p.pics || []).filter(okPic).length;
      const mark = np > (okPic(im) ? 1 : 0) ? `<u class="have"><s></s>${np}</u>` : '';
      // Nicholas asked for the famous ones to be starred. A hollow star means the record is
      // only a user-entered tree, so the claim is not proven.
      const star = p.fame ? `<u class="fame${/NOT PROVEN/.test(p.fame) ? ' iffy' : ''}" title="${esc(p.fame.slice(0, 120))}">\u2605</u>` : '';
      // a card that says a woman bore a child at nine should not read as plain fact
      const flag = p.doubt ? `<u class="flag" title="${esc(p.doubt.slice(0, 140))}">!</u>`
        : p.unproven ? `<u class="flag" title="${esc(p.unproven.slice(0, 140))}">?</u>`
        : p.maybesame ? `<u class="flag" title="${esc(p.maybesame.slice(0, 140))}">?</u>` : '';
      const dated = dates(p) !== 'No dates yet';
      cards += `<button class="card${okPic(im) ? ' pic' : dated || p.birthplace ? '' : ' bare'}${id === sel ? ' on' : ''}${hits.has(id) ? ' hit' : ''}${dim && !lit.has(id) ? ' dim' : ''}" data-id="${esc(id)}" style="left:${q.x - 88}px;top:${q.y}px"><i style="background:${band(id)}"></i>${okPic(im) ? `<img src="${im.src}" alt="">` : ''}${mark}${star}${flag}<span class="hd"><b>${esc(cardName(p.name, okPic(im) ? 98 : star || flag ? 134 : 152, okPic(im) ? 16 : 17))}</b>${dated ? `<span>${esc(dates(p))}</span>` : ''}</span><span>${esc(cardRel(relText(id)))}</span>${p.birthplace ? `<span${mark ? ' class="by"' : ''}>${esc(town(p.birthplace))}</span>` : ''}</button>`;
    }
  } else {
    // Too small to read. One cheap mark per person inside the SVG that is already being parsed,
    // instead of 8,600 buttons the browser would have to lay out.
    let names = '';
    for (const id in L.pos) {
      const q = L.pos[id]; if (q.x + 88 < r[0] || q.x - 88 > r[2] || q.y + Tree.H < r[1] || q.y > r[3]) continue;
      const p = P()[id]; if (!p) continue; shown++;
      const o = hits.has(id) ? 1 : dim && !lit.has(id) ? .3 : .92;
      const h = hues(id), n = h.c.length, w = 176 / n, hit = hits.has(id);
      const [n1, ...n2] = p.name.replace(/["\u201c(].*?["\u201d)]\s*/g, '').split(' ');
      if (zoom > .13 && n1) { // too small for a whole card, but there is room for a name
        const ln = n2.length ? n2.at(-1) : '', fs = Math.min(36, 168 / Math.max(n1.length, ln.length, 4) / .62), ink = hit || o > .5 && h.born ? '#2a1025' : '#fff';
        names += `<text x="${q.x}" y="${q.y + (ln ? 58 : 76)}" font-size="${fs.toFixed(0)}" fill="${ink}" opacity="${dim && !lit.has(id) ? .5 : 1}">${esc(n1)}</text>${ln ? `<text x="${q.x}" y="${q.y + 98}" font-size="${fs.toFixed(0)}" fill="${ink}" opacity="${dim && !lit.has(id) ? .5 : 1}">${esc(ln)}</text>` : ''}`; }
      h.c.forEach((c, i) => s += `<rect class="mark${hit ? ' hit' : ''}" data-id="${esc(id)}" x="${q.x - 88 + i * w}" y="${q.y}" width="${w}" height="${Tree.H}" fill="${hit ? '#fff' : h.born ? c : pale(c, '#4a1c40', .42)}" opacity="${o}"/>`);
    }
    s += `<g class="tags">${names}</g>`;
    // Further out than names can be read, each family is named instead, the largest first and only
    // where there is room for it. Tapping one goes there.
    if (L.tops && zoom <= .13) { const got = [], z = 1 / zoom;
      for (const t of [...L.tops].sort((p, q) => (q.id === focus) - (p.id === focus) || q.n - p.n)) {
        if (t.x < r[0] || t.x > r[2] || t.y < r[1] || t.y > r[3]) continue;
        const nm = cardName(P()[t.id].name, 150, 14), words = `${nm} ${t.n > 2 ? t.n : ''}`, w = (words.length * 8.3 + 30) * z, b = [t.x - w / 2, t.y - 4 * z, t.x + w / 2, t.y + 26 * z];
        if (b[0] < 0 || b[2] > L.w || got.some(o => overlaps(o, b))) continue; got.push(b);
        labels += `<button class="clan" data-clan="${esc(t.id)}" style="left:${t.x}px;top:${t.y}px;transform:translateX(-50%) scale(${z.toFixed(2)})" title="Go to this family">${esc(nm)}${t.n > 2 ? `<i>${t.n.toLocaleString()}</i>` : ''}</button>`;
        if (got.length > 60) break; } }
    if (sel && L.pos[sel]) s += `<rect x="${L.pos[sel].x - 92}" y="${L.pos[sel].y - 4}" width="184" height="${Tree.H + 8}" rx="7" fill="none" stroke="#ffc93c" stroke-width="5"/>`;
  }

  const had = document.activeElement?.closest?.('.card')?.dataset.id;
  $('world').innerHTML = `<svg width="${L.w}" height="${L.h}" aria-hidden="${detail}">${s}</svg>${labels}${cards}`;
  $('world').classList.toggle('mapmode', !detail);
  if (had) card(had)?.focus({ preventScroll: true });
  return shown;
}

let qPaint = 0;
const repaint = () => { cancelAnimationFrame(qPaint); qPaint = requestAnimationFrame(() => paint()); };

function draw() {
  if (!P() || !F()) return;
  const ids = Object.keys(P());
  if (!ids.length) { $('note').hidden = false; $('note').innerHTML = '<span>This tree is empty. Add the first person to begin.</span>'; $('world').innerHTML = ''; $('count').textContent = ''; return; }
  $('note').hidden = true;
  if (!P()[focus]) aim([store.get('focus'), D.meta.tree?.home, ids[0]].find(known));
  if (sel && !P()[sel]) sel = null;
  // somebody opened who is not in the line being shown: the line gives way, not the person
  if (onlyLine && (!P()[lineOf] || sel && sel !== lineOf && !VP[sel])) dropLine();
  if (!linkRead) linkRead = readLink();
  // the fan is always the whole of somebody's ancestry, so both of their parents' sides are on with it
  if (shape === 'fan') for (const sd of sideSets()) if (sideOff(sd.id)) store.set('side:' + sd.id, 'on');

  // the records themselves are replaced wholesale whenever the store sends an update, so a kept
  // layout is only good while the very same people and families are in hand
  if (LAYOUTS.p !== P() || LAYOUTS.f !== F()) { LAYOUTS.clear(); LAYOUTS.p = P(); LAYOUTS.f = F(); }
  if (sel) reveal(sel);
  const sig = structSig();
  if (sig !== layoutSig || !L) {
    layoutSig = sig;
    // Working out where everyone stands is the one slow thing the page does, and switching the
    // view back to one already seen used to do all of it again. Hold the last few by their
    // signature, so going from this line to everyone and back is instant.
    const hit = LAYOUTS.get(sig);
    if (hit) { ({ L, VP, famBox, stubs } = hit); }
    else {
      VP = visible(onlyLine ? 'full' : view);
      if (onlyLine && VP[lineOf]) {
        // narrow the chart to this one line, so it can be read without scrolling past everyone else
        const keep = lineage(lineOf, upOnly).who; const cut = {};
        for (const i of keep) if (VP[i]) cut[i] = VP[i];
        if (Object.keys(cut).length > 1) VP = cut;
      }
      L = Tree.layout(VP, F(), focus); famBox = boxes(); stubs = stubCalc();
      LAYOUTS.set(sig, { L, VP, famBox, stubs });
      // three is enough to cover this line, those nearby and everyone, and keeps the phone's
      // memory in hand: each one holds a place for every person on the chart
      for (const k of LAYOUTS.keys()) { if (LAYOUTS.size <= 3) break; LAYOUTS.delete(k); }
    }
  }
  if (sel && !VP[sel]) sel = null;

  setZoom(zoom);
  if (!opened) { opened = true; if (!sel && matchMedia('(min-width:1000px)').matches) sel = focus; fit(); }
  paint(true);
  writeLink(); lineBar(); gens(); miniPaint(); tightRail(); headline(); sideBtns(); keyBar();
  $('genbtn').setAttribute('aria-pressed', String(!gensOff()));
  panel(); lists(); fanPaint();
}
const card = id => [...document.querySelectorAll('.card')].find(c => c.dataset.id === id);
function setZoom(z, cx, cy) {
  const st = $('stage'), old = zoom; z = Math.min(1.6, Math.max(.02, z)); cx ??= st.clientWidth / 2; cy ??= st.clientHeight / 2;
  const wx = (st.scrollLeft + cx - $('size').offsetLeft) / old, wy = (st.scrollTop + cy - $('size').offsetTop) / old; zoom = z;
  $('size').style.width = L.w * z + 'px'; $('size').style.height = L.h * z + 'px'; $('size').style.marginTop = Math.max(0, (st.clientHeight - L.h * z) / 2) + 'px'; $('size').style.marginBottom = L.rowY ? '100px' : ''; $('world').style.transform = `scale(${z})`;
  if (old !== z) { st.scrollLeft = wx * z - cx + $('size').offsetLeft; st.scrollTop = wy * z - cy + $('size').offsetTop; }
  placeGens(); tightRail(); if (old !== z) repaint();
}
function fit(all) {
  if (!L || shape === 'fan') return; const st = $('stage'), whole = Math.min(st.clientWidth / L.w, st.clientHeight / L.h, 1.15);
  // A .72 floor keeps cards readable on a desktop, but on a phone the stage is ~300px wide,
  // so .72 shows barely two cards and the chart reads as fragments. Drop the floor on narrow screens.
  const floor = st.clientWidth < 560 ? .64 : .72;
  // Fitting a line of two and a half thousand people into the window made every card a dash. Fit
  // goes no smaller than a name can still be read at, and then keeps the chosen person in view.
  lastFit = true; fitAll = !!all; setZoom(Math.max(whole, all ? .4 : floor)); if (whole < zoom) center(sel || focus);
}
function center(id, again) { const q = L?.pos[id], st = $('stage'); if (!q || shape === 'fan') return;
  const sheet = sel && getComputedStyle($('panel')).position === 'fixed';
  // The page used to be scrolled until the chart met the top of the screen, which pushed the
  // header off and, on a phone, left it sitting under the clock. The header stays put now, so
  // go back to the top of the page instead.
  if (sheet) scrollTo(0, 0);
  const box = st.getBoundingClientRect();
  // the strip of chart actually in view: under whatever of the header is pinned there, and above
  // the card if one is open. Measuring it properly is what stops a person being centred behind
  // the header or behind their own card.
  const top = Math.max(box.top, $('top').getBoundingClientRect().bottom, $('linebar').hidden ? 0 : $('linebar').getBoundingClientRect().bottom);
  // Measuring the open card's box gives the wrong answer while the browser is still laying its
  // contents out, which put the chosen person behind their own card. The height the card is
  // allowed is known from the stylesheet, and a card is nearly always longer than that, so take
  // the smaller of the two instead of whatever the box happens to say this instant.
  let bot = box.bottom;
  if (sheet) { const pn = $('panel'), mh = parseFloat(getComputedStyle(pn).maxHeight) || 0;
    bot = Math.min(box.bottom, innerHeight - Math.min(pn.scrollHeight || mh, mh)); }
  const h = Math.max(140, bot - top);
  st.scrollTo({ left: q.x * zoom - st.clientWidth / 2 + $('size').offsetLeft,
    top: (q.y + Tree.H / 2) * zoom - h * (sheet ? .5 : view === 'all' && id === focus ? .7 : .62) - (top - box.top) + $('size').offsetTop, behavior: 'auto' });
  // the card's height is only final once the browser has laid it out, and until then the strip
  // of chart above it measures wrong, so take the measurement again on the next frame
  if (sheet && !again) requestAnimationFrame(() => center(id, true)); }
// a card tapped at the edge of the chart is brought fully into view, and no further than that
function nudge(id) {
  const q = L?.pos[id], st = $('stage'), z = $('size'); if (!q || id !== sel || getComputedStyle($('panel')).position === 'fixed') return;
  const g = $('gens').classList.contains('off') || matchMedia('(max-width:760px)').matches ? 0 : $('gens').offsetWidth, x = q.x * zoom + z.offsetLeft - st.scrollLeft, y = q.y * zoom + z.offsetTop - st.scrollTop, w = 88 * zoom + 16, h = Tree.H * zoom;
  const dx = x + w > st.clientWidth ? x + w - st.clientWidth : x - w < g ? x - w - g : 0, dy = y + h + 86 > st.clientHeight ? y + h + 86 - st.clientHeight : y < 70 ? y - 70 : 0;
  if (dx || dy) st.scrollBy({ left: dx, top: dy, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}
function pick(id, move) {
  // the fan only has room for ancestors, so anybody else is shown on the tree
  if (shape === 'fan' && !fanTo(id)) { setShape('tree'); move = true; }
  sel = id;
  store.set('recent', [id, ...recent().filter(x => x !== id)].slice(0, 8).join(' '));
  // Someone found by search may stand on a side that is switched off, so switch it on. Someone in
  // neither lineage has no card on this chart at all, and saying so beats a search that does nothing.
  if (hiddenSide().has(id)) {
    const sc = sideCalc(), sd = sc.list.filter(x => x.set.has(id) || x.id === id || sc.shared.has(id));
    if (sd.length) sd.forEach(x => store.set('side:' + x.id, 'on'));
    else toast(`${P()[id].name} is not in ${(P()[focus].call || P()[focus].name.split(' ')[0])}'s family lines, so there is no card on this chart. Change "Show relations to" to see them.`);
  }
  if (!VP[id]) { if (onlyLine) dropLine(); reveal(id); }
  // Choosing someone changes which cards are lit, not where anyone stands. Rebuild the layout
  // only when the structure itself changed; otherwise move to the person and repaint what is
  // on screen, which is a few hundred cards rather than every one of them.
  const rebuilt = structSig() !== layoutSig;
  if (rebuilt) draw();
  $('panel').scrollTop = 0;
  if (move) { if (zoom < .6) setZoom(.8); center(id); }
  else requestAnimationFrame(() => nudge(id));
  if (!rebuilt) { paint(true); panel(); writeLink(); fanPaint(); }
}

// ---------- the fan
// Another way to look at somebody's direct ancestors: the person in the middle, parents around
// them, grandparents around those. There are no lines, so it stays small however far back it goes.
// A few generations show at a time, the number at the rim says how many more there are, and
// anybody can be moved to the middle. The tree is always what opens first.
let shape = 'tree', fanWay = [], fanSel = null, fanProof = false;
const PFC = { F: '#a9d4ff', A: '#7ed9a4', B: '#c9e79a', C: '#ffd76e', D: '#f79a86', N: '#cbbcc6' };
const upMemo = new WeakMap();
function upOf(id) {
  let m = upMemo.get(P()); if (!m || m.f !== F()) upMemo.set(P(), m = { f: F(), of: new Map() });
  if (!m.of.has(id)) { const s = new Set(), q = [id]; while (q.length) for (const p of Tree.parentsOf(P(), F(), q.pop())) if (!s.has(p)) { s.add(p); q.push(p); } m.of.set(id, s); }
  return m.of.get(id);
}
// the steps from one person up to an ancestor of theirs, the shortest way
function fanSteps(a, b) {
  const from = new Map([[a, null]]), q = [a];
  for (const x of q) { if (x === b) break; for (const p of Tree.parentsOf(P(), F(), x)) if (!from.has(p)) { from.set(p, x); q.push(p); } }
  if (!from.has(b)) return null;
  const out = []; for (let x = b; x; x = from.get(x)) out.unshift(x); return out;
}
// five generations where the lettering stays a good size, four on a phone or a low window
const fanDeep = () => { const el = $('fan'), svg = el.querySelector('svg'), w = el.clientWidth - 20, t = svg ? svg.getBoundingClientRect().height : innerHeight - 340; return Math.min(w, t) >= 640 ? 5 : 4; };
function setShape(s) {
  if (s === shape) return; shape = s; fanSel = null; fanWay = [];
  $('chart').classList.toggle('fan', s === 'fan'); $('fan').hidden = s !== 'fan'; $('tools').classList.toggle('fanned', s === 'fan');
  for (const b of document.querySelectorAll('[data-shape]')) if (b.closest('#shape')) b.setAttribute('aria-pressed', String(b.dataset.shape === s));
  $('fan').innerHTML = '';
  setTop();
}
// bring somebody into the fan: where they are if they already show, or to the middle if they stand further out
function fanTo(id) {
  if (id !== focus && !upOf(focus).has(id)) return false;
  if (fanWay[0] !== focus) fanWay = [focus];
  const way = fanSteps(fanWay.at(-1), id);
  if (!way || way.length - 1 > fanDeep()) { fanWay = fanSteps(focus, id); fanSel = null; } else fanSel = way.length > 1 ? id : null;
  return true;
}
function fanPaint() {
  if (shape !== 'fan' || !P()[focus]) return;
  if (fanWay[0] !== focus || fanWay.some(i => !P()[i])) { fanWay = [focus]; fanSel = null; }
  const mid = fanWay.at(-1), n = fanDeep(), R = n === 5 ? [48, 96, 148, 198, 250, 304] : [38, 79, 120, 160, 203], rim = R.at(-1) + 19;
  const at = (r, a) => `${(r * Math.sin(a)).toFixed(1)} ${(-r * Math.cos(a)).toFixed(1)}`;
  const wedge = (g, a, b) => { const L = b - a > Math.PI + .01 ? 1 : 0; return `M${at(R[g], a)}A${R[g]} ${R[g]} 0 ${L} 1 ${at(R[g], b)}L${at(R[g - 1], b)}A${R[g - 1]} ${R[g - 1]} 0 ${L} 0 ${at(R[g - 1], a)}Z`; };
  let s = '', uid = 0;
  // words along a curve, turned over in the lower half so that nothing has to be read upside down
  const curve = (r, a, b, t, size, cls) => { const low = Math.cos((a + b) / 2) < -.05, q = low ? r + size * .72 : r, room = q * (b - a) - 7; let w = t.length * size * .56;
    if (w > room) { size = Math.max(n === 5 ? 6.2 : 7.4, size * room / w); w = t.length * size * .56; if (w > room * 1.06) t = t.slice(0, Math.max(1, Math.floor(room / size / .56) - 1)) + '\u2026'; }
    return `<path id="fan${uid}" d="M${at(q, low ? b : a)}A${q} ${q} 0 ${b - a > Math.PI + .01 ? 1 : 0} ${low ? 0 : 1} ${at(q, low ? a : b)}" fill="none"/><text class="${cls || ''}" font-size="${size.toFixed(1)}"><textPath href="#fan${uid++}" startOffset="50%">${esc(t)}</textPath></text>`; };
  const two = i => { const p = P()[i], w = p.name.replace(/["\u201c(].*?["\u201d)]\s*/g, '').split(' ').filter(Boolean), l = p.birthSurname || (w.length > 1 ? w.at(-1) : ''), f = p.call || w.find(x => x !== l && !/^(sir|lady|lord|dr\.?|rev\.?|capt\.?|lt\.?|col\.?)$/i.test(x)) || w[0]; return l && l !== f ? [f, l] : [f]; };
  const span = p => { const b = yr(p.born), d = yr(p.died); const sure = /^\d{4}$/; return b && sure.test(d) ? `${b} \u2013 ${d}` : sure.test(b) ? `b. ${b}` : b || (sure.test(d) ? `d. ${d}` : ''); };
  const ring = (i, g, a, b, c) => {
    if (g > n) return;
    if (!i) { s += `<path class="none" d="${wedge(g, a, b)}"/>`; if (g < 4) s += curve((R[g] + R[g - 1]) / 2 - 3, a, b, 'not found yet', 9.5, 'lit'); return; }
    const p = P()[i], h = hues(i), base = h.born && h.c.length === 1 ? h.c[0] : MIXED, more = upOf(i).size, m = (a + b) / 2, low = Math.cos(m) < -.05;
    s += `<path class="slice${fanSel === i ? ' on' : ''}" data-fan="${esc(i)}" tabindex="0" role="button" aria-label="${esc(`${p.name}, ${relPhrase(i)}`)}" fill="${fanProof ? PFC[proofOf(c, i)?.g || (c === focus && !P()[c].died ? 'F' : 'N')] : g % 2 ? base : pale(base, '#ffffff', .78)}" d="${wedge(g, a, b)}"/>`;
    const say = two(i), y = g < 4 || n === 5 && g === 4 ? span(p) : ''; if (y) say.push(y);
    const size = Math.min(g < 4 ? 12 : 10.5, (R[g] - R[g - 1] - 5) / say.length / 1.08);
    say.forEach((t, k) => { const z = y && k === say.length - 1 ? size * .93 : size; s += curve((R[g] + R[g - 1]) / 2 + ((say.length - 1) / 2 - k) * size * 1.1 * (low ? -1 : 1) - size * .34, a, b, t, z, y && k === say.length - 1 ? 'when' : ''); });
    if (g === n) { if (more) s += curve(R[g] + 6, a, b, '+' + more.toLocaleString(), 10.5, 'lit'); return; }
    halves(i, g + 1, a, b);
  };
  const halves = (i, g, a, b) => { const o = Tree.parentsOf(P(), F(), i); if (!o.length && g > 3) return;
    const dad = o.find(x => /^m/i.test(P()[x].sex)) ?? o.find(x => !/^f/i.test(P()[x].sex)), mum = o.find(x => x !== dad);
    ring(dad, g, a, (a + b) / 2, i); ring(mum, g, (a + b) / 2, b, i); };
  halves(mid, 1, -Math.PI, Math.PI);
  const c = two(mid), who = fanSel || mid, p = P()[who], im = face(p), k = upOf(who).size, all = upOf(mid).size;
  s += `<circle class="slice" r="${R[0] - 2}" data-fan="${esc(mid)}" tabindex="0" role="button" aria-label="${esc(P()[mid].name)}" fill="#fbf4f8"/>` + c.map((t, j) => `<text font-size="${Math.min(13, (R[0] * 2 - 12) / t.length / .56).toFixed(1)}" y="${4 + (j - (c.length - 1) / 2) * 15}">${esc(t)}</text>`).join('');
  const el = $('fan'), had = document.activeElement?.dataset?.fan;
  el.innerHTML = `<div class="way"><nav aria-label="The way to this person">${fanWay.map((i, j) => j < fanWay.length - 1 ? `<button data-back="${j}">${esc(first(i))}</button><i aria-hidden="true">\u203a</i>` : `<span>${esc(first(i))}\u2019s ${all.toLocaleString()} ${all === 1 ? 'ancestor' : 'ancestors'}</span>`).join('')}</nav><button data-fanproof aria-pressed="${fanProof}">${fanProof ? 'Color by family' : 'Color by proof'}</button><button data-shape="tree">Back to the tree</button></div>${fanProof ? `<ul class="fankey">${'FABCD'.split('').map(k => `<li><i style="background:${PFC[k]}"></i>${PF[k][0]}</li>`).join('')}</ul>` : ''}
<svg viewBox="${-rim} ${-rim} ${rim * 2} ${rim * 2}" aria-label="${esc(P()[mid].name)} and their ancestors">${s}</svg>
<div class="who">${im ? `<img src="${im.src}" alt="">` : ''}<div><b>${esc(p.name)}</b><small>${[dates(p), who === focus ? '' : rel(who).t].filter(Boolean).map(esc).join('<br>')}</small></div><span>${who === sel ? '' : `<button data-fancard="${esc(who)}">Open card</button>`}${fanSel && k ? `<button data-fanmid="${esc(who)}">See ${k.toLocaleString()} ${k === 1 ? 'ancestor' : 'ancestors'}</button>` : ''}</span></div>`;
  if (had) [...el.querySelectorAll('[data-fan]')].find(x => x.dataset.fan === had)?.focus({ preventScroll: true });
}

// ---------- how two people next to each other on a path are related
function stepName(a, b) {
  const pa = P()[a], pb = P()[b];
  if (Tree.parentsOf(P(), F(), a).includes(b)) return pb.sex === 'f' ? 'mother' : pb.sex === 'm' ? 'father' : 'parent';
  if (Tree.parentsOf(P(), F(), b).includes(a)) return pb.sex === 'f' ? 'daughter' : pb.sex === 'm' ? 'son' : 'child';
  const mate = Tree.partnersOf(P(), F(), a).find(x => x.id === b);
  if (mate) return mate.f.status === 'apart' ? 'former partner' : mate.f.status === 'divorced' || mate.f.status === 'ended' ? 'former spouse' : pb.sex === 'f' ? 'wife' : pb.sex === 'm' ? 'husband' : 'partner';
  if (pa.parents && pa.parents === pb.parents) return pb.sex === 'f' ? 'sister' : pb.sex === 'm' ? 'brother' : 'sibling';
  return 'relative';
}
function pathHtml(path) {
  if (path.length < 3) return '';
  const steps = path.slice(1).map((id, i) => `<li><small>${esc(stepName(path[i], id))}</small><button data-go="${esc(id)}">${esc(P()[id].name)}</button></li>`).join('');
  return `<div class="path"><small>How you are connected, step by step</small><ol><li><button data-go="${esc(path[0])}">${esc(P()[path[0]].name)}</button></li>${steps}</ol></div>`;
}

// ---------- panel
// a card shows the start of a long note, cut at the end of a sentence, and a button for the rest
function storyHtml(t, all) {
  if (all || t.length < 1000) return `<div class="story">${esc(t)}</div>`;
  const cut = [...t.slice(0, 720).matchAll(/[a-z0-9)][.!?](?=\s+[A-Z])/g)].at(-1), k = cut && cut.index > 250 ? cut.index + 2 : t.lastIndexOf(' ', 650);
  return `<div class="story">${esc(t.slice(0, k))}<button data-rest>Read the rest</button></div>`;
}
// the wording of a gravestone in one of the Jewish cemeteries of Hesse; the photographs stay on the archive's own page
function stoneHtml(p) {
  if (!/^https:\/\/lagis\.hessen\.de\//.test(p.stoneurl || '')) return '';
  return `<div class="epitaph"><small>${p.stone ? 'What the gravestone says' : 'The gravestone'}</small>${p.stone ? `<p>${esc(p.stone)}</p>` : ''}<a href="${esc(p.stoneurl)}" target="_blank" rel="noopener">See a photo of the stone</a><small class="by">${p.stone ? 'Translated from the text recorded by the Commission for the History of the Jews in Hesse, CC BY-SA 4.0.' : 'The wording has not been copied out yet. The photo is on the Hessian state archive site.'}</small></div>`;
}
function panel() {
  const el = $('panel'), p = P()[sel]; el.hidden = !p; $('main').classList.toggle('solo', !p); if (!p) return;
  const link = id => `<button data-go="${esc(id)}">${esc(P()[id].name)}</button>`;
  // marriages in the order they happened; one without a date goes by its first child
  const wed = x => Tree.year(x.f.date) || Math.min(9999, ...Tree.kidsOf(P(), x.fid).map(k => Tree.year(P()[k].born)).filter(Boolean));
  const ps = Tree.parentsOf(P(), F(), sel), pr = Tree.partnersOf(P(), F(), sel).map(x => [wed(x), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]), sib = p.parents ? Tree.kidsOf(P(), p.parents).filter(x => x !== sel) : [];
  const row = (k, v) => `<dt>${k}</dt><dd>${v ? esc(v) : '<span class="blank">not known yet</span>'}</dd>`;
  const src = esc(p.sources).replace(/https:\/\/[^\s<&]+/g, u => `<a href="${u}">${u}</a>`);
  const path = sel !== focus ? rel(sel).path : [], pics = cardPics(p), top = pics.find(x => x.face || x.kind === 'face'); if (top) pics.shift();
  const nk = pr.reduce((n, x) => n + Tree.kidsOf(P(), x.fid).length, 0), pos = p.parents ? Tree.kidsOf(P(), p.parents) : [], born = pos.every(x => Tree.year(P()[x].born));
  const facts = [pos.length > 1 && (born ? `Child ${pos.indexOf(sel) + 1} of ${pos.length} in this tree` : `One of ${pos.length} children in this tree`), nk && `${nk} ${nk === 1 ? 'child' : 'children'}`].filter(Boolean).join(' · ');
  const mix = Object.entries(Tree.weave(P(), F(), sel)).sort((a, b) => b[1] - a[1]);
  const UNTRACED = 'Not traced yet';
  const land = Object.entries(Tree.heritage(P(), F(), sel)).sort((a, b) => (a[0] === UNTRACED) - (b[0] === UNTRACED) || b[1] - a[1]).filter(([, v]) => v >= .0005);
  if (lastCard !== sel) { el.classList.remove('tall'); lastCard = sel; }
  el.innerHTML = `<div class="grab" aria-hidden="true"></div><div class="sw" style="background:${band(sel)}"></div><button id="shut" aria-label="Close" data-name="${esc(p.name)}">×</button>
  ${top ? `<button class="open" data-pic="0"><img class="face" src="${top.src}" alt="${esc(top.cap || p.name)}"></button>` : ''}<h2>${esc(p.name)}</h2><p class="rel">${sel === focus ? 'Relations are shown from here' : esc(relPhrase(sel))}</p>
  ${lineBox(p)}
  <dl>${row('Birth surname', p.birthSurname)}${row('Born', [p.born, p.bpq && p.birthplace ? 'probably ' + p.birthplace : p.birthplace].filter(Boolean).join('\n'))}${p.died || p.deathplace ? row('Died', [p.died + (age(p.born, p.died) !== null ? ` (aged ${age(p.born, p.died)})` : ''), p.deathplace].filter(Boolean).join('\n')) : ''}${p.buried ? row('Buried', p.buried).replace('</dd>', yardOf(p) ? `<button class="tomap" data-grave="${esc(sel)}">See it on the map</button></dd>` : '</dd>') : ''}${p.work ? row('Work', p.work) : ''}</dl>
  <div style="margin-top:12px">${facts ? `<p class="facts">${facts}</p>` : ''}${ps.length ? `<div class="kin"><small>Parents</small>${ps.map(link).join('')}</div>` : ''}
  ${pr.map(x => { const k = Tree.kidsOf(P(), x.fid), other = P()[x.id]; return `<div class="kin"><small>${other ? (x.f.status === 'divorced' ? 'Divorced from' : x.f.status === 'married' ? 'Married to' : x.f.status === 'apart' ? 'Separated from' : x.f.status === 'ended' ? 'Was married to' : 'Partner') : 'Children'}${x.f.date || x.f.place ? ` (married ${esc([x.f.date, x.f.place].filter(Boolean).join(', '))})` : ''}</small>${other ? link(x.id) : ''}${k.length ? `${other ? '<small>Children</small>' : ''}${k.map(link).join('')}` : ''}</div>`; }).join('')}
  ${sib.length ? `<div class="kin"><small>Siblings</small>${sib.map(link).join('')}</div>` : ''}</div>
${proofHtml(sel)}
${p.doubt ? `<div class="doubtline"><b>These dates do not add up</b>${esc(p.doubt)}</div>` : ''}
${p.unproven ? `<div class="doubtline"><b>This link is not proven</b>${esc(p.unproven)}</div>` : ''}${/[js]/.test(p.sure || '') ? sureBox(p) : ''}
${p.maybesame ? `<div class="doubtline"><b>This may be the same person as another on the tree</b>${esc(p.maybesame)}</div>` : ''}
${p.fame ? `<div class="fameline${/NOT PROVEN/.test(p.fame) ? ' iffy' : ''}"><b>\u2605 ${/NOT PROVEN/.test(p.fame) ? 'A name from history, not proven' : 'A name from history'}</b>${esc(p.fame.replace(' NOT PROVEN: this person is reached only through a user-entered tree.', ''))}${/NOT PROVEN/.test(p.fame) ? '<em>Reached only through a user-entered tree, so treat it as a lead.</em>' : ''}</div>` : ''}${p.notes ? `${storyHtml(p.notes)}` : ''}${stoneHtml(p)}${pics.map((x, k) => `<figure class="k-${esc(x.kind || '')}"><button class="open" data-pic="${k + (top ? 1 : 0)}"><img src="${x.src}" alt="${esc(x.cap || p.name)}" loading="lazy"></button><figcaption>${esc(x.cap || '')}</figcaption></figure>`).join('')}
  <div class="recs life" id="life"></div>
  <div class="recs" id="recs"></div>
  ${pathHtml(path)}
  ${pedigreeHtml(sel)}
  ${/[js]/.test(p.sure || '') ? '' : sureBox(p)}
  <div class="mix">${mix.map(([n, v]) => `<span style="--c:${surHue(n)}">${n ? esc(n) : 'Unknown surname'} ${frac(v)}</span>`).join('')}</div>
  <div class="lands"><small>Where the lines go back to</small><p>${land.map(([n, v]) => `<span>${esc(n)} <b>${pc(v)}</b></span>`).join('')}</p>${land.some(([n]) => n === 'Alsace (France)') ? '<small class="aside">The Alsace villages are on the German border and their families were German-speaking.</small>' : ''}</div>

  <div><div class="acts">${sel !== focus ? `<button data-do="focus">Make this ${esc((p.call || p.name.split(' ')[0]))}'s tree</button>` : ''}<button data-do="copy">Copy link to this person</button><button data-do="sheet">Make a picture of this family</button></div>${p.sources ? `<div class="kin src"><small>Sources (${p.sources.split('\n').filter(x => x.trim()).length})</small>${/public tree|anyone may edit|treated as a lead/i.test(p.sources) ? '<p class="warn">Part of this rests on a public tree that anyone can edit, not on a record.</p>' : ''}${src}</div>` : ''}</div>`;
  records(sel);
}
// ---------- the records that name this person
// They come in 64 small files, fetched when a card is opened. Each entry is [what, date, place, who, link]:
// who is empty for the person's own record, "&Name" for whom they married, "*" for a relative not named.
const recs = {}, recFiles = {};
window.RECS = o => Object.assign(recs, o);
const recFile = id => { const n = [...id].reduce((t, c) => t + c.charCodeAt(0), 0) % 64;
  return recFiles[n] ||= new Promise(done => { const t = document.createElement('script'); t.src = `records/r${String(n).padStart(2, '0')}.js`; t.onload = t.onerror = done; document.head.append(t); }); };
// A whole life in order: what the tree knows about them and their nearest family, and where each census found them.
const WHEN = s => { s = String(s || ''); const y = Tree.year(s); if (!y || /\b(bef|before|aft|after|between|from|or)\b/i.test(s)) return null; const k = monthDay(s); return { y, t: y + (k ? (+k.split('-')[0] * 31 + +k.split('-')[1]) / 400 : 0), full: !!k }; };
const placeOf = s => { const a = [...new Set(String(s || '').split(',').map(x => x.trim()).filter(x => x && !/^(united states( of america)?|usa|united kingdom|british colonial america)$/i.test(x)))], t = a[0] && a.length > 2 && /^(ward|ed|district|magisterial district|precinct)\b/i.test(a[0]) ? a.slice(1) : a; const z = t.at(-1); return t.length < 2 ? t.join('') : `${t[0]}, ${{ KY: 'Kentucky', OH: 'Ohio', IN: 'Indiana', VA: 'Virginia', PA: 'Pennsylvania', TN: 'Tennessee', NC: 'North Carolina', IL: 'Illinois', MO: 'Missouri', WV: 'West Virginia' }[z] || z}`; };
function lifeOf(id) {
  const p = P()[id], b = WHEN(p.born), d = WHEN(p.died), out = [], add = (s, h, at, rank = 0) => { const w = WHEN(s); if (w) out.push({ ...w, h, at: placeOf(at), rank }); };
  const nm = (i, t) => `<button class="name" data-go="${esc(i)}">${esc(t || first(i))}</button>`, of = (x, m, f, n) => x.sex === 'm' ? m : x.sex === 'f' ? f : n;
  add(p.born, 'Born', p.birthplace, -1);
  for (const x of Tree.parentsOf(P(), F(), id)) add(P()[x].died, `${of(P()[x], 'Father', 'Mother', 'Parent')} ${nm(x)} died`);
  for (const pr of Tree.partnersOf(P(), F(), id)) {
    const o = P()[pr.id];
    if (o) { add(pr.f.date, `Married ${nm(pr.id, o.name)}`, pr.f.place, 1); if (pr.f.status !== 'divorced' && pr.f.status !== 'ended') add(o.died, `${of(o, 'Husband', 'Wife', 'Partner')} ${nm(pr.id)} died`); }
    for (const c of Tree.kidsOf(P(), pr.fid)) { const k = P()[c]; add(k.born, `${of(k, 'Son', 'Daughter', 'Child')} ${nm(c)} born`, k.birthplace, 2); if (k.died) add(k.died, `${of(k, 'Son', 'Daughter', 'Child')} ${nm(c)} died`); }
  }
  let last = '';
  for (const [y, at] of recs['~' + id] || []) { const t = placeOf(at); if (!t || t === last || d && y === d.y) continue; last = t; out.push({ y, t: y + .3, h: 'Living in', at: t, rank: 1, res: true }); }
  for (const r of recs[id] || []) if (!r[3] && /^(World War I|World War II|Civil War|Military record|Immigration|Revolutionary)/.test(r[0])) add(String(r[1]), { 'Military record': 'Army or navy record', 'Civil War record': 'Named in a Civil War record', 'Revolutionary War record': 'Named in a Revolutionary War record', 'Immigration record': 'Named in an immigration record', 'World War I draft card': 'Registered for the First World War draft', 'World War II draft card': 'Registered for the Second World War draft' }[r[0]] || r[0], r[2], 1);
  const l = out.filter(e => (!b || e.t >= b.t || e.y === b.y && !(b.full && e.full)) && (!d || e.t <= d.t || e.y === d.y && !(d.full && e.full))).sort((x, y) => x.t - y.t || x.rank - y.rank);
  add(p.died, 'Died', p.deathplace, 9); if (d) l.push(out.at(-1));
  // with no death date of their own, nobody is carried past a hundred by what happened to their children
  return l.filter(e => !b || e.y - b.y <= 100 || e.h === 'Died').map(e => ({ ...e, age: !b ? '' : b.full && e.full ? `age ${e.y - b.y - (e.t % 1 < b.t % 1 ? 1 : 0)}` : e.y > b.y ? `about ${e.y - b.y}` : '' }));
}
function life(id, all) {
  const box = $('life'); if (!box || id !== sel) return;
  const l = lifeOf(id), few = 7, long = l.length > few + 2 && !all, w = first(id);
  if (l.length < 4) { box.innerHTML = ''; return; }
  box.innerHTML = `<h3>${esc(w)}\u2019s life, year by year</h3><ol>${(long ? l.slice(0, few) : l).map(e => `<li><div><time>${e.y}${e.h !== 'Born' && e.age && e.age !== 'age 0' ? `<small>${e.age}</small>` : ''}</time><span>${e.h}${e.at ? (e.res ? ` ${esc(e.at)}` : `<small>${esc(e.at)}</small>`) : ''}</span></div></li>`).join('')}</ol>${long ? `<button data-life>Show the whole life (${l.length})</button>` : ''}`;
}
function records(id, all) {
  recFile(id).then(() => {
    if (!all) life(id);
    const box = $('recs'), l = recs[id]; if (!box || id !== sel || !l) return;
    const w = (P()[id].call || P()[id].name.split(' ')[0]), own = l.filter(r => !r[3] || r[3][0] === '&'), more = l.filter(r => r[3] && r[3][0] !== '&'), few = 6, long = l.length > few + 2 && !all;
    const says = ([k, , , who]) => {
      const low = /^(World|Civil|Social|Revolutionary|\d)/.test(k) ? k : k.toLowerCase();
      if (k === 'Book') return 'Named in a book';
      if (!who) return k;
      if (who === '*') return `A relative\u2019s ${low}`;
      if (who[0] === '&') return `Marriage to ${who.slice(1)}`;
      if (/census$/.test(k)) return `${k}, with ${who}`;
      if (k === 'Marriage record' && / and /.test(who)) return `Marriage of ${who}`;
      return `${who}\u2019s ${low}`;
    };
    const line = r => {
      const url = !r[4] ? '' : /^https?:/.test(r[4]) ? r[4] : `https://www.familysearch.org/ark:/61903/${r[4].includes(':') ? '' : '1:1:'}${r[4]}`;
      const t = `<time>${esc(String(r[1] || 'No date'))}</time><span>${esc(says(r))}${r[2] ? `<small>${esc(r[2])}</small>` : ''}</span>`;
      return `<li>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${t}</a>` : `<div>${t}</div>`}</li>`;
    };
    const a = long ? own.slice(0, few) : own, b = long ? more.slice(0, few - a.length) : more;
    box.innerHTML = `<h3>Records (${l.length})</h3>${a.length ? `<ol>${a.map(line).join('')}</ol>` : ''}${b.length ? `<h4>${esc(w)} is named in</h4><ol>${b.map(line).join('')}</ol>` : ''}
      ${long ? `<button data-recs>Show all ${l.length} records</button>` : ''}<p>People on FamilySearch attached these to ${esc(w)}. Tap one to open it there. A free FamilySearch account is needed.</p>`;
  });
}
// One button, in plain words. The finer choices only mean something once a line is lit, so that is
// when they appear.
function lineBox(p) {
  const on = lineOf === sel && follow, m = lineMode(), w = esc((p.call || p.name.split(' ')[0]));
  const alt = [['lit', 'Fade others'], ['only', 'Hide others'], ['up', 'Ancestors']];
  return `<div class="linebox"><button class="light" data-line="${on ? 'all' : 'lit'}" aria-pressed="${on}"><svg viewBox="0 0 40 34" width="40" height="34" aria-hidden="true"><g class="o"><rect x="1" y="13" width="9" height="8" rx="2"/><rect x="30" y="13" width="9" height="8" rx="2"/><rect x="29" y="25" width="9" height="8" rx="2"/></g><path d="M11 9v2h9v2M29 9v2h-9M20 21v2h-7v2" fill="none"/><rect x="6" y="1" width="9" height="8" rx="2"/><rect x="25" y="1" width="9" height="8" rx="2"/><rect x="15" y="13" width="10" height="8" rx="2"/><rect x="8" y="25" width="9" height="8" rx="2"/></svg><span><b>${on ? `${w}'s line is lit up` : `Light up ${w}'s line`}</b><small>${on ? 'Tap to turn it off' : 'Their ancestors and their descendants'}</small></span></button>${on ? `<div class="alt" role="group" aria-label="What to do with everyone else">${alt.map(([k, x]) => `<button data-line="${k}" aria-pressed="${m === k}">${x}</button>`).join('')}</div>` : ''}</div>`;
}
// How well each step back is backed up, worked out for the direct ancestors of Nicholas and of Julie.
const PF = {
  F: ['First hand', 'The family knows it themselves.'],
  A: ['Proven', 'An original record names the parent.'],
  B: ['Strong', 'A household in a census, or the record of a brother or sister.'],
  C: ['Published', 'A published family history says so. The record behind it has not been read here.'],
  D: ['Not proven', 'Only an online family tree says so.'],
  N: ['Not graded', 'Nobody has looked at this step yet.'] };
function proofOf(c, x) {
  const p = P()[c], f = F()[p.parents], v = p.pf && f && (x === f.a ? p.pf.a : x === f.b ? p.pf.b : 0);
  return v ? Array.isArray(v) ? { g: v[0], t: v[1] || '', u: v[2] || '' } : { g: v, t: '', u: '' } : null;
}
const proofTag = g => `<b class="pf pf${g}">${PF[g][0]}</b>`;
const proofSay = v => `${esc(v.t || PF[v.g][1])}${v.u ? ` <a href="${esc(v.u)}" target="_blank" rel="noopener">See the source</a>` : ''}`;
function proofHtml(id) {
  const l = Tree.parentsOf(P(), F(), id).map(x => [x, proofOf(id, x)]).filter(x => x[1]);
  return l.length ? `<div class="proof"><small>How do we know who their parents were?</small>${l.map(([x, v]) => `<p>${proofTag(v.g)} <span><strong>${esc(P()[x].name)}.</strong> ${proofSay(v)}</span></p>`).join('')}</div>` : '';
}
// How a person reached the tree and how far to trust it, in its own box and out of their story.
const SURE = {
  j: "This person is reached only through a FamilySearch tree that makes Frances Jefferson a daughter of Field Jefferson, uncle of President Thomas Jefferson. No record is cited for that step, and links to founding families are often invented. Read it as a lead, not as fact.",
  s: "The line above Thomas Francis Ramsey Sr. runs into Scotland and the Ramsays of Dalhousie Castle on the strength of a FamilySearch tree alone. Links to titled families are often invented. James Ramsay of Haddington is possible; everyone above him is unproven.",
  r: 'Records this old are patchy. This comes from published family registers, so the link to the next generation is likely, not proven.',
  t: 'This is older than any church book in the region. It comes from tax lists and published registers, so it is only a possible link.',
  p: 'The sources are listed on the FamilySearch public tree, which anyone may edit. The record images have not all been read here.',
  c: 'This comes from a long family report that was read by computer and has not been checked line by line, so a spelling or a date may have a slip in it.',
  o: 'This was copied from an online family tree and has not been checked against the records.',
  i: 'The Irish records behind this are parish registers and civil registration for County Cork.',
};
function howSure(p) {
  const s = [...(p.sure || '')].map(c => SURE[c]);
  // FamilySearch hides its sources for the living, and the family needs no telling who they are
  const told = !p.fs && String(p.sources || '').split('\n').some(l => l.trim() && !/FamilySearch/.test(l));
  if (typeof p.fs === 'number' && !told) s.push(p.fs ? `The FamilySearch tree lists ${p.fs} source${p.fs === 1 ? '' : 's'} for this person.` : 'This comes from a FamilySearch tree that gives no source for this person, so read it as a lead.');
  return s;
}
const sureBox = p => { const s = howSure(p), bad = /[js]/.test(p.sure || ''); return s.length ? `<div class="${bad ? 'doubtline' : 'sure'}"><b>${bad ? 'This link is not proven' : 'How sure is this?'}</b>${s.map(esc).join(' ')}</div>` : ''; };
const pc = v => v >= .9995 ? '100%' : (Math.round(v * 1000) / 10) + '%';
const frac = v => ({ 1: 'only', .5: '½', .25: '¼', .75: '¾', .125: '⅛', .375: '⅜', .625: '⅝', .875: '⅞' })[v] || Math.round(v * 1000) / 10 + '%';

// ---------- lists under the tree
function missing(p) { return [!p.born && 'birth year', !p.birthplace && 'birthplace', !p.birthSurname && 'birth surname', !Tree.parentsOf(P(), F(), Object.keys(P()).find(k => P()[k] === p)).length && 'parents'].filter(Boolean); }
let listSig = '';
function lists() {
  const ids = Object.keys(P()), n = ids.length;
  const old = Math.min(...ids.map(i => Tree.year(P()[i].born) || 9999)), on = Object.keys(VP).length;
  const whole = view === 'full' ? on : Object.keys(visible('full')).length;
  $('count').textContent = onlyLine ? `${on.toLocaleString()} ${on === 1 ? 'person' : 'people'} in ${(P()[lineOf].call || P()[lineOf].name.split(' ')[0])}'s line` : on < whole ? `${on.toLocaleString()} of ${whole.toLocaleString()} people` : `${on.toLocaleString()} people`;
  $('foldall').hidden = onlyLine || !opens.size && view !== 'full'; $('openmore').hidden = onlyLine || !stubs.length;
  { const w = P()[focus].name.split(' '); if (P()[focus].call) w[0] = P()[focus].call; $('whoname').textContent = w.length > 2 && !/^(jr|sr|i+v?)\.?$/i.test(w.at(-1)) ? w[0] + ' ' + w.at(-1) : w.join(' '); }

  wirePickers();
  if (document.activeElement !== $('focusq')) $('focusq').value = P()[focus] ? P()[focus].name : '';

  $('view').value = view;
  // The chart is what was asked for, so it goes up first. What sits below it follows a moment later.
  clearTimeout(below); below = setTimeout(() => { explore(); surnames(); below = setTimeout(viewCounts, 250); }, 60);
}
let below = 0;
function viewCounts() {
  const n = Object.keys(P()).length;
  // The counts beside each view are the only whole-tree sums left here, and they are worth
  // keeping: they tell you what you are about to ask the browser to draw.
  const sig = `${n}|${focus}|${hiddenSide().size}`;
  if (listSig !== sig) {
    listSig = sig;
    for (const o of $('view').options) { const k = Object.keys(visible(o.value === 'all' ? 'full' : o.value)).length; o.dataset.t ??= o.textContent; o.textContent = `${o.value === 'all' ? wholeName() : o.value === 'full' ? 'Every card at once' : o.dataset.t} (${k.toLocaleString()})`; }
  }
}

// ---------- a short title for a picture of a paper: what it is, and the year if the caption gives one
const DOCS = [
  [/^.{0,160}memorial stone set in/i, 'Memorial stone'], [/birth register/i, 'Birth register'], [/birth certificate|return of a birth/i, 'Birth record'], [/baptism/i, 'Baptism record'], [/christening/i, 'Christening record'],
  [/marriage bond and certificate/i, 'Marriage bond and certificate'], [/marriage bond/i, 'Marriage bond'], [/licen[cs]e and certificate/i, 'Marriage license and certificate'], [/marriage licen[cs]e fees/i, 'List of marriage licenses'], [/licen[cs]e notice|licensed to wed/i, 'Marriage license notice'], [/marriage licen[cs]e/i, 'Marriage license'], [/marriage application/i, 'Marriage application'],
  [/wedding certificate|marriage certificate|certificate of (the )?marriage/i, 'Marriage certificate'], [/marriage register|marriage book/i, 'Marriage register'], [/golden wedding/i, 'Golden wedding, newspaper'], [/^marriages written/i, 'Family record of marriages'], [/newspaper.*(marriage|wedding)|^.married.:|wedding, .*intelligencer/i, 'Wedding notice, newspaper'], [/marriage record/i, 'Marriage record'],
  [/census/i, 'Census'], [/first world war draft/i, 'First World War draft card'], [/second world war draft/i, 'Second World War draft card'], [/pension card/i, 'Civil War pension card'], [/pension/i, 'Pension papers'], [/civil war medal/i, 'Civil War medal letter'],
  [/death certificate/i, 'Death certificate'], [/death record/i, 'Death record'], [/family bible|note in the family bible/i, 'Family Bible page'], [/family record/i, 'Family record page'],
  [/abstract of the will|summary of the will/i, 'Summary of a will'], [/\bwill\b/i, 'Will'], [/division of .* land/i, 'Division of land'], [/homestead/i, 'Homestead certificate'], [/deed|sale of land/i, 'Land deed'], [/court notice/i, 'Court notice'], [/claim form/i, 'Signature on a claim'],
  [/find a grave memorial/i, 'Find a Grave page'], [/weber family book/i, 'Weber family book, 1961'], [/yearbook/i, 'School yearbook'], [/postcard/i, 'Postcards'], [/reunion/i, 'Family reunion report'], [/divorce/i, 'Divorce report, newspaper'], [/for sale|reward/i, 'Newspaper advertisement'], [/newspaper/i, 'Newspaper story'], [/printed|sketch/i, 'Life story, printed'],
];
function docName(x) {
  const c = x.cap || '', y = c.match(/\b1[5-9]\d\d\b/)?.[0];
  const name = x.kind === 'grave' ? 'Grave' : x.about === 'obituary' ? (/newspaper|notice/i.test(c) && !/obituary/i.test(c) ? 'Death notice' : 'Obituary') : DOCS.find(([re]) => re.test(c))?.[1] || (x.about === 'marriage' ? 'Marriage record' : 'Record');
  if (name === 'Census') return `${y ? y + ' census' : 'Census page'}${/ireland/i.test(c) ? ' of Ireland' : ''}`;
  const pg = /^(Will|Obituary|Family Bible page|Pension papers)$/.test(name) && c.match(/, (pages? \d+(?:\u2013\d+)?)\. From/)?.[1];
  return [name, y && x.kind !== 'grave' && !name.includes(y) ? y : '', pg || ''].filter(Boolean).join(', ').replace('Family Bible page, page', 'Family Bible, page');
}
// a house or a castle goes under its own name, so it is never taken for a picture of the person beside it
const placeName = x => (x.cap || 'A place').split(/\. (?=[A-Z])|, (?=which|where|built|his|her|near|on the|the seat|stronghold|in an? |an old photograph|a photograph kept|photographed )/)[0].replace(/\.$/, '');
const isPaper = x => /^(doc|shot)$/.test(x.kind);
const yardOf = p => { const c = (p.buried || '').split(/,| \(/)[0].trim(); return /cemet|church|yard|memorial|burial/i.test(c) ? c : ''; };

// ---------- what the surnames mean, for whoever relations are shown to
// name, meaning, a line about it. Spellings that are one name share an entry.
const MEANS = `Leahy|Heroic|Irish, from Ó Laochdha, built on laochda, heroic. It is a Munster name, most at home in Cork, Kerry, Limerick and Tipperary.
O'Neill|Descendant of Niall|Irish, from Ó Néill. The best known family of the name were kings in Ulster, but there were separate O'Neill families in Munster too.
Ahern,Aherne|Lord of horses|Irish, from Ó hEachthighearna, joining each, horse, and tighearna, lord. The family is linked with Clare and later with Cork.
Kelleher|Fond of company|Irish, from Ó Céileachair. A Munster name, found above all in Cork and Kerry.
O'Brien|Descendant of Brian|Irish, from Ó Briain, after Brian Boru, High King of Ireland, who died in 1014.
MacCarthy,McCarthy,MacCarthy Reagh|Son of Cárthach|Irish, from Mac Cárthaigh. Cárthach means loving. They were the leading family of Desmond, in south Munster.
O'Loughlin|Descendant of Lochlann|Irish, from Ó Lochlainn, a given name taken from the word for the land of the Norsemen. A County Clare name.
Maloney|Follower of the church|Irish, from Ó Maoldhomhnaigh, a servant or devotee of the church.
Downey|Of the fort|Irish, from Ó Dúnadhaigh, a given name built on dún, a fort.
Riley,Reilly|Rye clearing, or an Irish name|In England a place name, a clearing where rye grew. In Ireland it is Ó Raghallaigh, a Cavan family.
Kennedy|Descendant of Cennétig|Irish, from Ó Cinnéidigh, often explained as helmeted or rough head. There are separate Scottish Kennedys in Ayrshire.
Fitzgerald|Son of Gerald|Anglo-Norman. Fitz is the Norman French for son.
Fitzpatrick|Servant of Saint Patrick|Irish, from Mac Giolla Phádraig, the only Fitz name with a Gaelic rather than a Norman beginning.
McKee|Son of Aodh|Irish and Scottish, from Mac Aodha. Aodh is an old name meaning fire.
McFarland|Son of Parlan|Scottish, from Mac Pharlain. Parlan is a Gaelic given name.
Christmann,Christman|Follower of Christ|German, from the given name Christian or Christmann.
Schneider|Tailor|German, from schneiden, to cut.
Schäfer,Schaefer,Schafer,Shafer|Shepherd|German, from Schaf, sheep.
Müller,Mueller,Miller|Miller|One of the commonest trade names in both German and English. Many American Millers began as Müller.
Wagner|Wagon maker|German, a cartwright or a driver of wagons.
Baker,Becker|Baker|A trade name, with the same meaning in English and German.
Beck|Baker, or stream|In southern Germany it is a baker. Further north, and in England, it is somebody who lived by a stream.
Smith,Schmidt,Schmitt|Metal worker|A trade name in English and German alike, and the commonest surname in the English-speaking world.
Geiger|Fiddler|German, from Geige, a fiddle.
Pfeifer,Pfeiffer,Pfeffer|Piper|German, somebody who played the pipe or fife.
Kestner,Kastner|Keeper of the granary|German, the steward who looked after a lord's grain and rents.
Diehl|From Dietrich|German, a short form of Dietrich, ruler of the people.
Uhlmann|From Ulrich|German, from a pet form of the given name Ulrich.
Heyn,Hein|From Heinrich|German, a pet form of Heinrich, the German Henry.
Gerhard|Brave with the spear|German, from the given name, the same one that gave English Gerard.
Siegfried|Victory and peace|German, from the given name made famous by the old legends.
Bertram|Bright raven|From an old Germanic given name.
Burkhart,Burkhardt|Strong as a castle|German, from the given name Burkhard.
Kephart,Gebhardt,Gebhard|Generous and strong|An American spelling of Gebhard, an old German given name built on giving and strength.
Leonard|Brave as a lion|From an old Germanic given name carried across Europe by a popular saint.
Rauch|Smoke, or shaggy|German. It was given to smiths and others who worked in smoke, or to a hairy man, from an older word meaning rough.
Klein|Small|German, a nickname for a short man or the younger of two people with one name.
Winter|Winter|German and English, a nickname from the season.
Graf|Count, or steward|German, a title. It usually marks somebody who worked for a count or held a local office, not a nobleman.
Krumm,Crum|Bent|German, a nickname for somebody who stooped.
Urban|From the town|From the given name Urbanus, carried by several popes.
Huffaker,Hoffacker,Hofacker|Field by the farm|An American spelling of Hoffacker, from Hof, farm, and Acker, field.
Rector,Richter|Judge|An American form of Richter, the man who kept order in a village.
Falkenburg,Falkenberg|Falcon's castle or hill|German, from one of several places of that name.
Auerbach|Place on a stream|German, from one of several towns called Auerbach.
Feldner|One who lives by the field|German, from Feld, field.
Hunsicker|From Hunzikon|Swiss and German, somebody from the village of Hunzikon near Zurich.
Hauswirth|Master of the house|German, a householder or innkeeper.
Kuntz,Cuntz,Kunz|From Konrad|German, a pet form of Konrad.
Jost|From Saint Josse|German, from the saint known as Judoc or Josse.
Ostertag|Easter Day|German, usually given to somebody born or baptised at Easter.
Handschumaker,Handschumacher|Glove maker|German, from Handschuh, glove.
Matz|From Matthias|German, a pet form of Matthias.
Kern|Kernel|German, a nickname from seed or grain, used for a sturdy man or a farmer.
Hansel|Little Hans|German, a pet form of Johannes, the German John.
Stader|From Stade|German, somebody from the town of Stade, or from a landing place on a shore.
Mathias|Gift of God|From the biblical given name Matthias.
Hill|One who lives by the hill|English, one of the plainest of place names.
Holt|Small wood|English, from an old word for a wood or copse.
Ellis|From Elias|English, from the medieval form of Elijah.
Hodge|From Roger|English, a pet form of Roger.
Norris|From the north|English, from Old French noreis, a northerner.
Whitacre,Whitaker|White field, or wheat field|English, from places such as Whitacre in Warwickshire.
Johnson|Son of John|English.
Jackson|Son of Jack|English. Jack began as a pet form of John.
Wilson,Willis|Son of Will|English and Scottish, from the short form of William.
Simpson|Son of Sim|English and Scottish. Sim is short for Simon.
Pierson,Pearson|Son of Piers|English. Piers is an old form of Peter.
Harris|Son of Harry|English and Welsh.
Davis|Son of David|English and Welsh.
Anderson|Son of Andrew|Scottish and English.
Robertson|Son of Robert|Scottish.
Richardson|Son of Richard|English and Scottish.
Jefferson|Son of Geoffrey|English, from the medieval spelling Jeffrey.
Reynolds|Son of Reynold|English, from a Norse and Norman given name.
Walters|Son of Walter|English and Welsh.
Mitchell,Michell|From Michael|English and Scottish, from an everyday form of the name.
Martin|Of Mars|From the given name Martinus, spread by Saint Martin of Tours.
Alexander|Defender of men|Scottish, from the Greek given name.
Winslow|Wine's burial mound|English, from Winslow in Buckinghamshire. Wine is an old given name.
Bridgewater|From Bridgwater|English, usually from the town in Somerset.
Stoughton|Outlying farm|English, from one of several places of that name.
Strickland|Pasture for young cattle|English, from a place in Westmorland.
Cottingham|Homestead of Cotta's people|English, from places in Yorkshire and Northamptonshire.
Harrington|A farm or village|English, from places of that name in Cumberland, Lincolnshire and Northamptonshire. Some Irish Harringtons began as Ó hIongardail.
Shirley|Bright clearing|English, from one of several places called Shirley.
Barnett|Land cleared by burning|English, from an old word that also gave the town of Barnet.
Roscoe|Wood of the roe deer|English, from a place in Lancashire with a Norse name.
Arbuckle|From Arbuckle|Scottish, from a place in Lanarkshire.
Littlejohn|Little John|Scottish and English, sometimes a joke about a very large man.
Carter|Driver of a cart|English, a trade name.
Carpenter|Worker in wood|English, a trade name.
Cook|Cook|English, a trade name for a cook or a seller of cooked meat.
Roper|Rope maker|English, a trade name.
Kitchen|Kitchen worker|English, for somebody who worked in the kitchen of a great house.
Freeman|Free man|English, somebody who was not bound to a lord.
Steele|Hard as steel|English and Scottish, a nickname or a trade name.
Roach,Roche|Rock|Norman French, from la roche. The Roches settled in Cork and Wexford after the Norman invasion of Ireland.
Scott|A Scot|A person from Scotland, or earlier a Gaelic speaker.
Wallace|Welsh, or a stranger|Scottish. It was used of the Britons of Strathclyde.
Branch|Branch|From the Old French and English word.
Long|Tall|English, a nickname.
Gray|Grey haired|English and Scottish, a nickname.
Hamilton|Bare or scarred hill|From a lost village in Leicestershire. The family carried the name to Scotland.
Stewart,Stuart|Steward|Scottish. The family were High Stewards of Scotland before they were its kings.
Butler|In charge of the wine|From the Old French for a bottler, later the head servant of a house. The Butlers of Ormond took it from a royal office.
Campbell|Crooked mouth|Scottish, from the Gaelic cam beul.
Ramsay,Ramsey|Wild garlic island|From Old English hramsa, wild garlic, and eg, island.
Sinclair|Saint Clair|From one of the places called Saint-Clair in Normandy.
Montgomery,Montgomerie|Gumaric's hill|From a place in Normandy.
Gordon|From Gordon|Scottish, from a place in Berwickshire.
Graham|From Grantham|The family came to Scotland in the 1100s, and the name is usually traced to Grantham in Lincolnshire.
Douglas|Dark water|Scottish, from the Gaelic dubh glas.
Cunningham|From Cunninghame|Scottish, from the district in Ayrshire.
Innes|Island|Scottish, from a place in Moray.
Sutherland|Southern land|Scottish. The Norse of Orkney and Caithness looked south to it.
Ross|Headland|Scottish, from a Celtic word for a promontory.
Dunbar|Fort on the height|Scottish, from the town in East Lothian.
Lindsay|From Lindsey|Scottish, usually traced to Lindsey in Lincolnshire.
Murray|From Moray|Scottish. The name of the district means settlement by the sea.
Grant|Large|Scottish, a nickname from the Norman French grand.
Crawford|Crow ford|Scottish, from the place in Lanarkshire.
Bruce|From Brix|Norman, usually traced to Brix, near Cherbourg.
Cardenas|From Cárdenas|Spanish, from a place whose name comes from cárdeno, bluish purple.
Castello,Costello|Castle, or an Irish name|Italian and Spanish for a castle. In Ireland it is a spelling of Costello, from Mac Oisdealbhaigh, the first Norman family there to take a Mac name. Which one fits is not known for every family.
Haas,Hase|Hare|German, a nickname for a quick or a timid person, or from a house marked with the sign of a hare.
Rechenmacher|Rake maker|German, from Rechen, a rake, and Macher, a maker.
Goldmeier|Gold, with Meier|A name taken by a Jewish family in Hesse when fixed surnames became law. Gold was a popular choice, and Meier is both a given name and the word for a farm steward.
Schiff|Ship|German, often from a house that carried the sign of a ship.
Schwartz,Schwarz|Black|German, a nickname for black hair or a dark complexion.
Decker|Roofer|German and Dutch, somebody who covered roofs with thatch, tile or slate.
Israel|From the biblical name|The name given to Jacob in the Book of Genesis.
Baumgartner|Orchard keeper|German, from Baumgarten, a garden of fruit trees.
Bauer|Farmer|German, a peasant farmer.
Grimm|Fierce|German, from an old word meaning grim or fierce.
Weiss,Weiß|White|German, a nickname for white hair or a pale complexion.
Wieninger|From near Vienna|Austrian and Bavarian, somebody from a place called Wiening or, in some families, from Wien, Vienna.
Maier,Meier,Mayer|Steward of an estate|German, the man who ran a farm for a lord. In Jewish families it can come from the Hebrew name Meir, meaning giving light.
Hartmann|Strong man|German, from an old given name.
Lenert,Lehnert|From Leonhard|German, a form of Leonard, brave as a lion.
Kearns|Descendant of Ciarán or Céirín|Irish, from Ó Céirín, found mostly in Mayo and Sligo.
Donahue|Descendant of Donnchadh|Irish, from Ó Donnchadha. The given name is often explained as brown warrior.
Bremmer,Bremer|From Bremen|German, somebody from the city of Bremen.
Beatty|From Bartholomew or Beatrice|Scottish and Irish, from Beatie, a pet form.
Matousek|From Matthew|Czech, Matoušek, a pet form of Matouš.
Hankes|From Johannes|German, from a pet form of Johannes, the German John.
Hayes|Descendant of Aodh, or an enclosure|Irish, from Ó hAodha. In England it comes from places named for a hedge or enclosure.
Schulte,Schulz,Schultz|Village headman|German, the officer who collected dues and kept order for a lord.
Mach|From Matthew or Martin|Czech, a short form of a given name such as Matěj or Martin.
Brown,Browne|Brown|English, a nickname for brown hair, skin or clothes.
Keegan|Son of Aodhagán|Irish, from Mac Aodhagáin, a family of hereditary lawyers.
Walsh|Welshman|Irish, given to people who came with the Normans from Wales.
Spinner|Spinner|German and English, somebody who spun thread.
Gorman|Blue or dark|Irish, from Mac Gormáin or Ó Gormáin. Gorm means blue.
Denk|From Degenhard, or thoughtful|German, usually a short form of an old given name.
Plumber,Plummer|Worker in lead|English, from the Latin word for lead.
Konsbruck,Konsbrück|From Konsbrück|From a place name on the Luxembourg side of the Moselle.
Roberts|Son of Robert|English and Welsh.
Voight,Voigt,Vogt|Steward or bailiff|German, an officer who managed land or a court for a lord.
Kuntzelman,Kunzelmann|From Konrad|German, from Kunzel, a pet form of Konrad.
Roos,Rose|Rose|German and Dutch for the flower, or for a house with that sign. In some families it is from an old given name.
Cronin|Descendant of Cróinín|Irish, from Ó Cróinín, a Cork and Kerry name. Crón means swarthy or tawny.
Williams|Son of William|English and Welsh.
Entz,Enz|From Anselm or Lorenz, or from the Enz|South German. It can come from a short given name or from the river Enz.
Yetter,Jetter|Weeder|German, somebody who cleared weeds, or from a similar old given name.
Grimwood|From Grimwood|English, probably from a lost place, a wood linked with the name Grim.
Sanders|Son of Alexander|English, Scottish and German, from the short form Sander.
Heckman,Heckmann|One who lives by the hedge|German, from Hecke, a hedge.
Brummel|From Brummel, or bramble|German and Dutch. It is usually a place name, and Brummel is also a Low German word for a bramble.
Bosch|Woodland|Dutch and German, somebody who lived by a wood.
Raymond|Counsel and protection|From an old Germanic given name brought to England by the Normans.
Myers|Son of the steward, or doctor|English and German. The American spelling often stands for German Meyer.
Bentz,Benz|From Bernhard or Berthold|German, a pet form of a given name beginning with Ber.
Sessler,Seßler|Chair maker|German, from Sessel, a seat.
Marquis|Marquess|French and Scottish, a nickname from the title.
Parish|From Paris, or the parish|English. Many early bearers came from Paris.
Czyz|Siskin|Polish, Czyż, the name of a small yellow-green finch.
Gehrke|From Gerhard|Low German, a pet form of Gerhard, brave with the spear.
Kelley,Kelly|Descendant of Ceallach|Irish, from Ó Ceallaigh, the second commonest surname in Ireland.
Gruber|One who lives in a hollow|German and Austrian, from Grube, a pit or hollow.
Schoellkopf|Tuft of hair|South German, a nickname linked with an old word for a forelock.
Matejka|From Matthew|Czech, Matějka, a pet form of Matěj.
Flick|Patch, or quick|German, a nickname for a mender of clothes or shoes.
Peterson|Son of Peter|English, and an American spelling of the Scandinavian Petersen and Pettersson.
Cline|Small|An American spelling of the German Klein.
Gonzales,Gonzalez|Son of Gonzalo|Spanish. Gonzalo is an old Visigothic given name built on the word for battle.
Kight,Knight|Knight|English, first a servant or a lad, later a mounted soldier.
Pavia|From Pavia|Italian, somebody from the city of Pavia in Lombardy.
Berman,Bermann|Bear man|German and Jewish, from the given name Ber, a bear.
Thomas|Twin|From the biblical given name, an Aramaic word for twin.
Berg|Hill or mountain|German and Scandinavian, somebody who lived on or near a hill.
Zidek|From žid, a Jew|Czech, Žídek. It was a nickname and does not prove Jewish descent.
Robbins|Son of Robin|English. Robin is a pet form of Robert.
Dean,Deane|Valley, or dean|English, somebody who lived in a valley, or who served the dean of a church.
Bower|Cottage|English, somebody who lived or worked at a small house or chamber.
Amadeo|Lover of God|Italian, from the Latin given name Amadeus.
Harper|Harp player|English and Scottish.
Schaffer,Schäffer,Schaffner|Steward|German, the man who managed a household or an estate. Some families have it from Schäfer, a shepherd.
Hansen,Hanson|Son of Hans|Danish, Norwegian and North German.
Doherty|Descendant of Dochartach|Irish, from Ó Dochartaigh, the leading family of Inishowen in Donegal.
McDonald|Son of Donald|Scottish, from Mac Dhòmhnaill. The given name means ruler of the world.
Dover|From Dover|English, from the port in Kent, which has a Celtic name for its waters.
Simms|Son of Sim|English and Scottish. Sim is short for Simon.
Madison|Son of Maud, or of Matthew|English. Mad was a pet form of Maud.
Haywood|Fenced wood|English, from one of several places of that name.
Hogan|Descendant of Ógán|Irish, from Ó hÓgáin. Óg means young.
Lydecker|From a place name|Dutch, one of the old families of New Jersey.
Angle|One who lives in the corner|English, from a nook of land. In American families it is often a respelling of German Engel, an angel.
Storie,Story|From a Norse nickname|Scottish and English, from Stóri, the big one.
Bangert|Orchard|German, a short form of Baumgarten.
Moser|One who lives by the marsh|South German and Swiss, from Moos, a bog.
Frohlich,Fröhlich|Cheerful|German, a nickname for a happy person.
Cohen,Cohn,Kahn|Priest|Hebrew, carried by families descended from the priests of the Temple.
Parenti|Relatives|Italian, a nickname for somebody with many kin.
Gill|Servant, or ravine|In Ireland and Scotland from giolla, a servant or lad. In northern England somebody who lived by a ravine.
McArthur|Son of Arthur|Scottish, from Mac Artair.
Evans|Son of Evan|Welsh. Evan is a Welsh form of John.
Foos,Fuss|Foot|German, a nickname for something about a man's foot.
Lukes,Lukeš|From Luke|Czech and English, from the given name Lucas.
Nelson|Son of Neil|English and Scottish, and an American form of the Scandinavian Nilsson.
Falconio,Falcone|Falcon|Italian, a falconer or a nickname from the bird.
Malavolti|Unlucky turns|Italian, the name of an old family of Siena.
Billings|From Billing|English, from a place in Northamptonshire.
Fischer|Fisherman|German, the same trade name as English Fisher.
Bracken|Fern, or descendant of Breacán|English for somebody who lived among ferns. In Ireland it is Ó Breacáin.
Jones|Son of John|Welsh and English, the commonest surname in Wales.
Dooley|Descendant of Dubhlaoch|Irish, from Ó Dubhlaoich, dark hero or champion.
Dermody|Descendant of Diarmaid|Irish, from Ó Diarmada or Mac Diarmada.
Adams|Son of Adam|English and Scottish.
Wiegand,Weigand|Warrior|German, from an old given name.
Cushing|From a word for cousin, or a place|English and Irish, long settled in Norfolk and then in Massachusetts.
Stroud|Marshy ground with brushwood|English, from a place in Gloucestershire or Middlesex.
Ellison|Son of Ellis|English and Scottish. Ellis is the medieval form of Elijah.
Goudie|From Goldie|Scottish, a pet form of an old given name built on gold.
Wolf,Wolff|Wolf|German and Jewish, from the animal or a given name such as Wolfgang. In Jewish families it often stands for Benjamin, whose sign was a wolf.
Dickinson|Son of Dicken|English. Dicken is a pet form of Richard.
Schaub|Bundle of straw|German, a nickname for a thin man or a thatcher.
McLaughlin|Son of Lochlann|Irish and Scottish. Lochlann was the land of the Norsemen.
Cravens|From Craven|English, from the district of Craven in Yorkshire.
Christenson|Son of Christen|From the Danish Christensen, son of Christian.
Robert|Bright fame|From an old Germanic given name.
Wingfield|From Wingfield|English, from one of several places of that name.
Strickling|Pasture for young cattle|An American spelling of Strickland, a place in Westmorland.
Petty|Small|English, from the French petit.
Morris|From Maurice|English and Welsh, from the Latin for a Moor.
Hall|One who lives or works at the hall|English.
Stine,Stein|Stone|An American spelling of the German Stein.
Felton|Farm in the open country|English, from one of several places of that name.
Rosen|Roses|German and Jewish, often a shortened form of a longer name.
Agnew|From Agneaux, or lamb|Scottish and Irish. In some families from a place in Normandy, in others from the French for lamb.
Olshansky|From Olshany|Ukrainian and Jewish, somebody from Olshany or Holszany. Olkha is the alder tree.
Lindstrom|Linden stream|Swedish, Lindström, an ornamental name made of two words from nature.
Just|From Saint Justus or Jost|German, from a saint's name.
Kabat|Jacket|Polish and Czech, a nickname for a tailor or for a man's coat.
Kuhn|From Konrad|German, a pet form of Konrad, bold in counsel.
Tracy|From Tracy|Norman, from places called Tracy in France. In Ireland it is Ó Treasaigh.
Hoffman,Hoffmann|Farmer of an estate|German, a man who worked or managed a manor farm.
Werth|River island|German, from land in or beside a river.
McNeil|Son of Neil|Scottish and Irish, from Mac Néill.
Guy|Guide, or wood|From the Norman given name Guy.
Craig|Rocky hill|Scottish, from the Gaelic creag.
Baum|Tree|German and Jewish.
Hochstetler|From Hochstetten|Swiss and German, somebody from a high place or farm. A well known Amish and Mennonite name.
Swanson|Son of Sven|An American form of the Swedish Svensson.
Drendel|From Tröndel, a spinning top|South German, probably a nickname for a lively person.
Denney|From Denis|English, Irish and Scottish, from a pet form of Denis.
O'Halloran|Descendant of Allmhurán|Irish, from Ó hAllmhuráin. The given name means stranger from overseas. A Galway and Clare name.
Engels|From Engel|German, from a short form of a given name such as Engelbert.
Huff|High ground or farmyard|English for a spur of a hill, or an American spelling of the German Hof.
Rogers|Son of Roger|English and Welsh.
Larsen|Son of Lars|Danish and Norwegian. Lars is Laurence.
Nosek|Little nose|Czech and Polish, a nickname.
Lamb|Lamb|English, a nickname for a gentle person, or from Lambert.
Berry|Fortified place, or berry|English, from Old English burh, a stronghold.
Lewis|From Louis|English and Welsh. In Wales it often stands for Llywelyn.
Kreger,Krueger,Krüger|Innkeeper or potter|German. In the north a Krüger kept an inn. Farther south he made jugs.
Lingenfelder|From Lingenfeld|German, from a village in the Palatinate.
Bartlett|From Bartholomew|English, a pet form.
Esposito|Placed outside|Italian, once given to children left at a church or a foundling home.
Ramirez|Son of Ramiro|Spanish, from an old given name.
Silva|Wood|Portuguese and Spanish, from the Latin for a forest.
McCleary|Son of the clerk|Scottish and Irish, from Mac Cléirigh.
Keiser,Kaiser|Emperor|German, a nickname for a proud man or for somebody who played the part in a pageant.
Spiegel|Mirror|German, a maker of mirrors, or a house with that sign.
Manning|From an Old English name|English. In Ireland it stands for Ó Mainnín, a Galway family.
Fiori|Flowers|Italian.
Reiter|Rider|German, a horseman or mounted soldier.
Zahn|Tooth|German, a nickname.
Kent|From Kent|English, from the county.
Tucker|Cloth finisher|English, from the south-west, a man who fulled and thickened cloth.
Haliday,Halliday|Holy day|Scottish and English, for somebody born on a feast day.
Kellenberger|From Kellenberg|Swiss and German, from a place name.
Connelly|Descendant of Conghal or Conghalach|Irish, from Ó Conghaile, a Galway and Monaghan name.
Kangas|Heath or cloth|Finnish, a farm name for dry pine heath.
Rooney|Descendant of Ruanaidh|Irish, from Ó Ruanaidh, often explained as champion.
Amundson|Son of Amund|Norwegian.
Daly|Descendant of Dálach|Irish, from Ó Dálaigh, a famous family of poets. The name is linked with dáil, an assembly.
Fogle,Vogel|Bird|An American spelling of the German Vogel.
Stokes|Outlying farm|English, from one of many places called Stoke.
Westphal|From Westphalia|German.
Thornton|Farm among the thorn bushes|English, from one of many places of that name.
Romo|Blunt nosed, or from Romo|Spanish, a nickname or a place name.
Wheeler|Wheel maker|English, a trade name.
Haag|Hedge or enclosure|German and Dutch.
Kenna|Son of Cionaodh|Irish, a short form of McKenna.
Nunes|Son of Nuno|Portuguese.
Butterfield|Pasture that gave good butter|English, from places in Yorkshire.
Reed|Red haired|English and Scottish, a nickname. Some families have it from a place by reeds or a clearing.
White|White|English, a nickname for fair hair or complexion.
Gannon|Fair headed|Irish, from Mag Fhionnáin, a Mayo name. Fionn means fair.
Strasser|One who lives by the road|German and Austrian, from Strasse, a street.
Ebner|One who lives on level ground|Austrian and South German, from eben, flat.
Steinkellner|Cellar steward|Austrian. A Kellner looked after a lord's or a monastery's cellar, and Stein is stone.
Schweighofer|From the cattle farm|Austrian and Bavarian. A Schweighof was a dairy farm.
Picard|From Picardy|French, from the region in the north of France.
Goldschmidt|Goldsmith|German and Jewish, a trade name.
Riedy|Clearing or marsh land|Swiss and Alsatian, from Ried.
Hiltenbrand,Hildebrand|Battle sword|German, from the old given name of a hero of legend.
Brostowicz|Son of Brosz|Polish. The ending means son of, and Brosz is short for Ambroży, Ambrose.
Mehnert,Meinert|Strong and hardy|German, from the given name Meinhard.
Hook|One who lives by the bend|English, from a hook-shaped hill or river bend. In American families it can be the German Huck.
Moore|One who lives by the moor|English. In Ireland it is often Ó Mórdha, from mór, meaning great or proud.
Ostermeier|The eastern steward|German, the farm steward whose land lay to the east.
Rudnick,Rudnik|Ore mine|Polish and Jewish, from one of many places called Rudnik.
Burcenski,Burczyński|From Burczyn|Polish, from a place name. The ending -ski usually means from.
Mierzwa|Straw litter|Polish, a word for trampled straw or manure, used as a nickname for a farmer.
Pilch|Dormouse, or a fur coat|Polish, a nickname. Pilch was also a word for a garment of skins.
Benedikt,Benedict|Blessed|From the Latin given name. Jewish families used it for Baruch.
Hess|From Hesse|German, somebody from the region of Hesse.
Reese|From Rhys, or giant|Welsh, from Rhys. It can also be an American spelling of the German Ries.
Katz|Priest of justice|Jewish, from the first letters of the Hebrew kohen tzedek. It looks like the German for cat, but in Jewish families it marks descent from the priests.
Katzmann|From Katz|German and Jewish, built on Katz, a family of priestly descent.
Höxter|From Höxter|From the town of Höxter on the river Weser.
Werner|Army of the Varini|German, from an old given name often explained as protecting army.
Rosengarten|Rose garden|German and Jewish, a place or house name.
Hirsch|Deer|German and Jewish. In Jewish families it often stands for Naphtali, whose sign was a deer.
Anschel|From Asher or Anselm|A Yiddish given name, usually used for Asher.
Foley|Descendant of Foghlaidh|Irish, from Ó Foghladha, a plunderer. A Waterford and Kerry name.
Goldberg|Gold hill|German and Jewish, often an ornamental name.
Rosenstock|Rose bush|German and Jewish.
Rosenow|From Rosenow|From one of several villages of that name in Mecklenburg, Brandenburg and Pomerania.
Schubert|Shoemaker|German, from an older form of Schuhmacher.
Schumacher|Shoemaker|German.
Trees|One who lives by the trees|English, or an American spelling of a German name.
Volaj|From volať, to call|Slovak, probably a nickname from the verb to call or shout. The meaning is not certain.
Rak|Crayfish|Slovak, Czech and Polish, a nickname, perhaps for a man with a red face.
Trizna|From an old word for a feast|Slovak and Czech. A tryzna was a feast held in memory of the dead.
Repa|Turnip or beet|Slovak and Czech, Řepa, a nickname for a grower or seller.
Faber|Smith|The Latin for a smith, often a scholar's version of Schmidt.
Machay|From Matthew or Martin|Slovak and Polish, from Mach, a short form of a given name.
Lang|Tall|German, a nickname.
Levy,Lévi,Levi|Levite|Hebrew, carried by families descended from the tribe of Levi, who served in the Temple.
Weil,Weill|From Weil|From one of several towns called Weil in southern Germany. Many Jewish families of Alsace carry it.
Netter|From Nieder, or a seamster|Alsatian. It was a well known Jewish family name there.
Willard|Bold and resolute|English, from an old given name.
McWilliams|Son of William|Scottish and Irish.
Lawrence|From Laurentum, or laurel|English, from the Latin given name Laurentius.
Dillon|From a Norman given name|Irish, from a Norman family who settled in Westmeath and Mayo.
Hulme|River island|English, from places in Lancashire and Cheshire with a Norse name.
Hague,Haigh|Enclosure|English, from places in Yorkshire and Lancashire.
Bolton,Boulton|Settlement with a hall|English, from one of several northern places called Bolton.
Bond|Householder|English, from a Norse word for a farmer who held his own land.
Palmer|Pilgrim|English, somebody who had been to the Holy Land and carried back a palm.
Pancoast|From Saint Pancras|English, usually traced to the given name Pancras.
Cather|From Cathar or Catherine|Scottish and Northern Irish. Its origin is not settled.
Aron|From Aaron|From the biblical given name, the brother of Moses.
Blum|Flower|German and Jewish.
Dreyfuss|From Trier|A Jewish name from the city of Trier, whose Latin name was Treveris.
Feist|Fat, or cheerful|German. In Jewish families it stands for Feibush, a given name.
Elias|From Elijah|From the biblical given name.
Parker|Keeper of a park|English, the man who looked after a hunting park.
Whittaker|White field, or wheat field|English, from places such as Whitacre.
Falkner|Falconer|German and English, somebody who kept or trained falcons.
Hardman|Bold man, or herdsman|English, from an old given name or from a keeper of herds.
Holland|From Holland|English, from places in Lancashire and Lincolnshire, and sometimes from the Netherlands.
Murphy|Descendant of the sea warrior|Irish, from Ó Murchadha, the commonest surname in Ireland.
Byrne|Descendant of Bran|Irish, from Ó Broin. Bran means raven. The family were chiefs in Wicklow, and the name is also found in Mayo.
Sweeney|Son of Suibhne|Irish, from Mac Suibhne. Suibhne is an old given name, usually said to mean pleasant.
Hoban|Descendant of Úbán|Irish, from Ó hÚbáin, a County Mayo name.
Quirk|Descendant of Corc|Irish, from Ó Cuirc. A Munster name.
Totten,Tottin|From Totton, or a pet name|English and Northern Irish, from a place or from a given name.
Whitenack|From Weitnacht or a similar name|A Dutch and German family of New Jersey. The spelling is American and the first form is not settled.
Whisenand,Visinand|From Visinand|A Swiss name from the French-speaking canton of Vaud. Visinand became Whisenand and Whisnant in America.
Meckling|From Mecklingen or a pet name|German, from a place or a short given name.
Schenck|Cup bearer|German and Dutch, a servant who poured the wine, later a court office.
Winland,Windland|From Wieland, or a place|An American spelling that may stand for the German Wieland or Weinland.
Dorton|Valley farm|English, from a place in Buckinghamshire.
Van Sickle|From Van Sicklen|Dutch, from an old family of New Netherland named after a place.
Susong|From a French name|An American spelling. The family are usually traced to a Frenchman in Virginia.
Coughman|From Kaufmann|Probably an American spelling of the German Kaufmann, a merchant.
Kauffman,Kaufmann|Merchant|German.
Sherman|Shearer|English, the man who sheared the nap from finished cloth.
Edwards|Son of Edward|English and Welsh.
Newberry|New fort or town|English, from places such as Newbury.
Stauffer|From Stauffen|Swiss and German, from a place on a steep hill.
Hensel|Little Hans|German, a pet form of Johannes.
Goode|Good|English, a nickname.
Wood|One who lives by the wood|English.
Buchannan,Buchanan|From Buchanan|Scottish, from a place by Loch Lomond, the canon's house.
Bumpus,Bumpas|Good step|From the French bon pas, a nickname for a brisk walker.
Keller|Cellar master|German, the man in charge of a lord's wine and stores.
Vetter|Cousin|German, a male cousin or relative.
Winckler|One who lives on a corner|German, or somebody who kept a corner shop.
Roth|Red|German, a nickname for red hair.
Brunner|One who lives by the well|German and Swiss.
Hübner,Huebner|Holder of a hide of land|German, a farmer with a full share of land.
Schön,Schöne|Handsome|German, a nickname.
Eberhardt,Eberhard|Strong as a boar|German, from an old given name.
Metz|From Metz, or Matilda|German, from the city in Lorraine or from a pet form of Mechthild.
Metzger|Butcher|German.
Brecht|Bright|German, from a short form of a given name such as Albrecht.
Sanford|Sandy ford|English, from one of several places of that name.
Collins|From Nicholas|English, from the pet form Colin. In Ireland it stands for Ó Coileáin.
Fletcher|Arrow maker|English, from the French flèche, an arrow.
Arnold|Eagle power|English and German, from an old given name.
Osborne|God and bear|English, from a Norse given name.
Tyler|Tile maker or layer|English, a trade name.
Emery|Home ruler|English, from a Norman given name.
Stern|Star|German and Jewish.
Blumenthal|Valley of flowers|German and Jewish, from a place name.
Houston|Hugh's town|Scottish, from a place in Renfrewshire.
Newton|New farm|English, the commonest of all English place names.
Richards|Son of Richard|English and Welsh.
Nichols|Son of Nicholas|English.
Harrison|Son of Harry|English.
Morgan|Sea-born, or bright|Welsh, from an old given name.
Griffin|From Gruffudd|Welsh, and in Ireland from Ó Gríobhtha. Gríobhtha means like a griffin.
Lowe|Hill, or wolf|English for somebody who lived by a mound, or a nickname from the French for a wolf.
Green|One who lives by the village green|English.
Hopton|Farm in a valley|English, from one of several places of that name.
Hawthorne|One who lives by a hawthorn|English and Scottish.
Jordan|From the river Jordan|A given name brought home by crusaders who carried back its water for baptisms.
Stephenson|Son of Stephen|English and Scottish.
Bradford|Broad ford|English, from one of several places of that name.
Brooks|One who lives by the brook|English.
Hatch|One who lives by the gate|English, a gate into a forest or park.
Andrews|Son of Andrew|English and Scottish.
Thompson|Son of Thom|Scottish and English.
Davidson|Son of David|Scottish and English.
Sullivan|Descendant of the dark eyed one|Irish, from Ó Súilleabháin, a Cork and Kerry name.
Bachrach|From Bacharach|From the town on the Rhine. Many Jewish families carry it.
Hockett|From a nickname or a corner of land|English, a Quaker family of North Carolina. Its origin is not settled.
Barlow|Barley hill or clearing|English, from places in Lancashire and Derbyshire.
Mullendore|From Mühlendorf|An American spelling of a German name, the village with the mill.
Whitehead|White haired|English, a nickname.
Abney|From Abney|English, from a village in Derbyshire.
Dodd|From an old nickname|English, from the Old English given name Dodda.
Shaffer|Shepherd|An American spelling of the German Schäfer.
Judith|From the biblical given name|A Hebrew name meaning a woman of Judea.
Locke|One who lives by the lock or enclosure|English, or a nickname for somebody with curly hair.
Hutchison|Son of Hutchin|Scottish. Hutchin is a pet form of Hugh.
Fleming|From Flanders|Scottish, English and Irish, somebody from Flanders.
Vickery|Son of the vicar|English, a Devon and Somerset name.
Yoder,Joder|From Saint Theodore|Swiss German, from a short form of Theodor. A well known Amish and Mennonite name.
Lindamood|From Lindemuth|An American spelling of the German Lindemuth, a gentle spirit.
May|From Matthew, or the month|English and German.
Neff|Nephew|German and Swiss.
Snepp|Snipe|An American spelling of the German Schnepp, a nickname from the bird.
Shealy|From Schiele or Ó Síthigh|In the American South usually a German family name respelled. In Ireland it is a form of Sheehy.
Hosley|From Horsley or a similar place|English, a clearing, often one where horses were kept.
Kaskel|From Ezekiel|Jewish, from Kaskel or Haskel, everyday Yiddish forms of the Hebrew name Yechezkel.
Pelling|From Peelings|English, a Sussex name, from the old manor of Peelings near Pevensey.
Cena|Supper, or price|In Italian it means supper. In Polish and Czech it means price. Which one began a family's name depends on where it came from.
Horrell|Muddy hill|English, from a Devon place name.
Stocchero|From stocco, a stick or blade|Italian, a name of the Veneto, probably from a trade or a nickname.
Groeblinghoff,Gröblinghoff|From the Gröbling farm|German, a farm name of Westphalia. The ending -hoff means farmstead.
Quittner|Quince grower or seller|German and Jewish, from Quitte, a quince.
Rygiewicz|Son of Ryga|Polish. The ending -wicz means son of.
Gustofson|Son of Gustav|From the Swedish Gustafsson.
Hazinski|From a place name|Polish. The ending -ski usually means from.
Golovchinsky|From Golovchin|Jewish, from a small town in what is now Belarus.
Irizarry|Old town|Basque, from Irisarri, built on iri, town, and zahar, old.
Friedheim|Peaceful home|German, from one of several places of that name.
Reinking|From Reinhard|Low German, from a pet form of the given name.
Lapa,Łapa|Paw|Polish, a nickname for a man with big hands.
Skaugrud|Clearing in the forest|Norwegian, a farm name.
Grochowski|From Grochów|Polish, from a place named for groch, peas.
Chapleau|Hat|French Canadian, from an old word for a hat, used for a man who made them.
Maschio|Male|Italian, a nickname for a sturdy man.
Vonk|Spark|Dutch, a nickname, often for a smith.
Hynson|Son of Hine|English. A hine was a farm servant.
Teets,Dietz|From Dietrich|German, a short form of Dietrich, ruler of the people.
Wachowski|From Wachów|Polish, from a place name.
Rosalez,Rosales|Rose gardens|Spanish, from one of many places of that name.
Wilmes|From Wilhelm|German, a short form of the German William.
Koller|Charcoal burner|South German and Austrian, a form of Köhler.
Lulling|From Lullingen|Luxembourgish, from a village in the north of the country.
Engstrom|Meadow stream|Swedish, Engström, an ornamental name made of two words from nature.
Jungles,Jungels|Young|From Luxembourg and the Rhineland, a form of jung, for the younger of two people with one name.
Jaidhauser|From the hunting lodge|Austrian. Jaid is an old southern form of Jagd, the hunt.
Grassinger|From Grassing|Austrian and Bavarian, from a place name.
Juneau|From Jean|French, usually explained as a form of a given name.
Faulkenstein,Falkenstein|Falcon's rock|German, from one of several castles and villages of that name.
Weissberg|White hill|German and Jewish, from a place or as an ornamental name.
Haan,Hahn|Rooster|Dutch and German, a nickname or the sign on a house.
Daudelin|From an old given name|French Canadian, from a pet form.
Bouzek|From an old given name|Czech, a pet form of names beginning with Bud or Bohu.
Kasprak|From Casper|Polish, from Kasper, one of the Three Kings.
Tirevold|From a farm|Norwegian, a farm name.
Gress|One who lives by the grass, or by gravel|German, from an old word for either.
Nehrkom,Nehrkorn|Feeds on grain|German, a nickname for a farmer or a grain dealer.
Keasch,Kirsch|Cherry|German, a grower or seller of cherries.
Isenogle|Iron nail|An American spelling of the German Eisennagel, for a nail smith.
Boldebuck|From Boldebuck|German, from a place in Mecklenburg.
Havlacheck,Havlíček|Little Havel|Czech, a pet form of Havel, the Czech form of Gallus.
Elverman|Eel catcher, or from the river|Low German and Dutch.
Shinogle|Shingle maker|Probably an American spelling of the German Schindel or Schinagel.
Dittus|From Dietrich|South German, a short form of the given name.
Bendon|From a place name|English and Irish.
Springbom,Springborn|Spring of water|Low German, somebody who lived by a spring.
Grossteiner|From the big stone|Austrian, somebody who lived by a great rock.`.split('\n').map(l => l.split('|'));
let surFor = '', surAll = false;
function surnames() {
  if (!P()[focus]) return;
  const key = `${focus}|${surAll}|${Object.keys(P()).length}|${Object.keys(D.names).length}`; if (key === surFor) return; surFor = key;
  // every surname among their ancestors, with how many steps away it is and who is nearest
  const got = new Map(), up = new Map([[focus, 0]]);
  for (const [i, d] of up) { const s = P()[i].birthSurname; if (s) got.has(s) ? got.get(s).n++ : got.set(s, { s, d, i, n: 1 }); if (d < 9) for (const y of Tree.parentsOf(P(), F(), i)) if (!up.has(y)) up.set(y, d + 1); }
  const mine = Object.values(D.names), out = [], used = new Set(), bare = [];
  for (const g of got.values()) { const m = mine.find(x => x.name === g.s), k = MEANS.find(x => x[0].split(',').includes(g.s)), id = k ? k[0] : g.s;
    if (used.has(id)) continue; used.add(id);
    if (m || k) out.push({ ...g, means: m ? m.means : k[1], text: m ? m.text : k[2], link: m?.link }); else bare.push(g.s); }
  const who = (P()[focus].call || P()[focus].name.split(' ')[0]), show = surAll ? out : out.slice(0, 12);
  $('nameshead').textContent = `What the surnames in ${who}'s family mean`;
  $('nameslead').innerHTML = out.length ? `The names among ${esc(P()[focus].name)}'s own ancestors, nearest first. A meaning shows where a name began. It does not prove where a family did.` : `No surname among ${esc(P()[focus].name)}'s known ancestors has a meaning written for it yet.`;
  $('names').innerHTML = show.map(x => `<div><i style="background:${surHue(x.s)}"></i><h3>${esc(x.s)}</h3><strong>${esc(x.means)}</strong><p>${esc(x.text)}${/^https:\/\//.test(x.link) ? ` <a href="${esc(x.link)}">Source</a>` : ''}</p>${x.i === focus ? '' : `<button class="near" data-near="${esc(x.i)}">${esc(P()[x.i].name)}<small>${esc(relText(x.i))}</small></button>`}</div>`).join('');
  $('namesmore').innerHTML = (out.length > 12 ? `<button data-sur="1">${surAll ? 'Show fewer' : `Show all ${out.length}`}</button>` : '') + (bare.length ? `<p>Also among the ancestors, with no meaning written yet: ${bare.slice(0, surAll ? 60 : 12).map(esc).join(', ')}${bare.length > (surAll ? 60 : 12) ? ' and others' : ''}.</p>` : '');
}
$('names-top').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.near) { pick(b.dataset.near, true); toChart(); } else if (b.dataset.sur) { surAll = !surAll; surnames(); } });

// ---------- shareable links
// The address carries who is selected, whose relations are shown, the view and which sides are open,
// so a link opens the page exactly as the sender left it.
// Messages apps read a page's name and picture from its address and never see what follows the #. So on the
// shared site each close relative has an address of their own (window.SHARE, made by share.js), and the address
// follows whoever relations are shown from.
const PAGES = /^http/.test(location.protocol) && window.SHARE || {}, HOME = PAGES.home, slugNow = () => decodeURIComponent(location.pathname.slice(HOME ? new URL(HOME).pathname.length : 0)).split('/')[0];
const fromPath = () => { const s = HOME && slugNow(); return s && (PAGES.was?.[s] || Object.keys(PAGES.of).find(i => PAGES.of[i] === s)) || null; };
let linkRead = false;
// Records arrive in several documents, so a person named in the link may not be loaded on the first draw.
// Returns true once there is nothing left to wait for.
function readLink() {
  const h = new URLSearchParams(location.hash.slice(1));
  const own = fromPath(); if (own && !h.has('off')) h.set('off', '');
  if (![...h].length) return true;
  const f = h.get('f') || own, p = h.get('p'), v = h.get('v');
  if (known(f)) aim(f); else if (!f && known(p) && !P()[p]) aim(worldOf(p));
  if (P()[p]) sel = p;
  if (['all', 'full', 'wide', 'near', 'line'].includes(v)) view = v;
  setShape(h.get('s') === 'fan' ? 'fan' : 'tree');
  if (h.has('off')) {
    const off = new Set(h.get('off').split(',').filter(Boolean));
    for (const sd of sideSets()) store.set('side:' + sd.id, off.has(sd.id) ? 'off' : 'on');
  }
  return (!p || !!P()[p]) && (!f || !!P()[f]);
}
function linkFor(id) {
  const h = new URLSearchParams();
  if (id) h.set('p', id);
  const slug = PAGES.of?.[focus];
  if (focus && !slug) h.set('f', focus);
  if (view !== 'all') h.set('v', view);
  if (shape === 'fan') h.set('s', 'fan');
  const off = sideSets().filter(sd => sideOff(sd.id)).map(sd => sd.id);
  if (sideSets().length === 2 && (off.length || !slug)) h.set('off', off.join(','));
  const q = String(h);
  return (HOME ? HOME + (slug ? slug + '/' : '') : location.origin + location.pathname) + (q || !HOME ? '#' + q : '');
}
// Every move used to replace the history entry, so the browser's Back button left the site
// instead of going back to the person you were just looking at. Moving to someone new pushes
// an entry; changing the view or the sides only replaces the current one.
let lastHref = '';
function writeLink() {
  if (!linkRead) return;
  const href = linkFor(sel); if (href === lastHref) return;
  const push = lastHref && new URLSearchParams(lastHref.split('#')[1] || '').get('p') !== (sel || '');
  lastHref = href;
  try { history[push ? 'pushState' : 'replaceState'](null, '', href); } catch {}
}
addEventListener('popstate', () => {
  if (!P()) return;
  const h = new URLSearchParams(location.hash.slice(1)), p = h.get('p'), f = h.get('f') || fromPath(), v = h.get('v');
  lastHref = location.href;
  if (known(f)) aim(f);
  if (['all', 'full', 'wide', 'near', 'line'].includes(v)) view = v;
  setShape(h.get('s') === 'fan' ? 'fan' : 'tree');
  sel = p && P()[p] ? p : null;
  draw(); if (sel) center(sel);
});
async function copyLink() {
  const u = linkFor(sel);
  try { await navigator.clipboard.writeText(u); toast('Link copied. It opens on this person.'); }
  catch { toast(u); }
}

// ---------- messages
let timer;
function toast(t) { $('toast').firstElementChild.textContent = t; $('toast').hidden = false; clearTimeout(timer); timer = setTimeout(() => $('toast').hidden = true, 7000); }

// ---------- GEDCOM
function gedcom() {
  const pid = {}, fid = {}, o = ['0 HEAD', '1 SOUR FamilyTreePage', '1 GEDC', '2 VERS 5.5.1', '2 FORM LINEAGE-LINKED', '1 CHAR UTF-8', '1 SUBM @U1@', '0 @U1@ SUBM', '1 NAME Family tree'];
  Object.keys(P()).forEach((k, i) => pid[k] = `@I${i + 1}@`); Object.keys(F()).forEach((k, i) => fid[k] = `@F${i + 1}@`);
  const flat = s => String(s).replace(/@/g, '@@'), long = (tag, s) => s && String(s).split(/\r?\n/).forEach((l, i) => { const c = flat(l).match(/.{1,200}/gu) || ['']; o.push(`${i ? '2 CONT' : '1 ' + tag} ${c[0]}`); c.slice(1).forEach(x => o.push(`2 CONC ${x}`)); });
  const ev = (t, d, p) => { if (d || p) { o.push('1 ' + t + (t === 'DEAT' && !p && d === 'Deceased' ? ' Y' : '')); d = d && gedDate(d); d && o.push('2 DATE ' + d); p && o.push('2 PLAC ' + flat(p)); } };
  for (const [k, p] of Object.entries(P())) {
    const s = p.birthSurname || '', last = p.name.split(' ').at(-1), given = p.name.endsWith(' ' + s) && s ? p.name.slice(0, -s.length - 1) : p.name.split(' ').slice(0, -1).join(' ') || p.name;
    o.push(`0 ${pid[k]} INDI`, `1 NAME ${flat(given)} /${flat(s)}/`); if (last !== s && last !== given) o.push(`1 NAME ${flat(given)} /${flat(last)}/`, '2 TYPE married');
    o.push('1 SEX ' + (p.sex ? p.sex.toUpperCase() : 'U')); ev('BIRT', p.born, p.birthplace); ev('DEAT', p.died, p.deathplace); ev('BURI', '', p.buried); if (p.work) o.push('1 OCCU ' + flat(p.work)); long('NOTE', [p.notes, ...howSure(p)].filter(Boolean).join('\n')); if (p.sources) long('NOTE', 'Sources: ' + p.sources);
    if (fid[p.parents]) o.push('1 FAMC ' + fid[p.parents]); Tree.partnersOf(P(), F(), k).forEach(x => o.push('1 FAMS ' + fid[x.fid]));
  }
  for (const [k, f] of Object.entries(F())) {
    let [h, w] = [f.a, f.b]; if (P()[h]?.sex === 'f' || P()[w]?.sex === 'm') [h, w] = [w, h];
    o.push(`0 ${fid[k]} FAM`); pid[h] && o.push('1 HUSB ' + pid[h]); pid[w] && o.push('1 WIFE ' + pid[w]); Tree.kidsOf(P(), k).forEach(c => o.push('1 CHIL ' + pid[c]));
    if (f.date || f.place) ev('MARR', f.date, f.place); else if (f.status === 'married' || f.status === 'divorced' || f.status === 'ended') o.push('1 MARR Y'); if (f.status === 'divorced') o.push('1 DIV Y');
  }
  return o.concat('0 TRLR').join('\n') + '\n';
}
// GEDCOM readers want 24 JUN 1998, ABT 1857, BET 1846 AND 1848; anything that will not fit goes in brackets as a phrase
function gedDate(s) {
  const M = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' '), S = String(s).trim();
  const one = t => { const m = t.trim().match(/^(?:([A-Z][a-z]+)(?: (\d{1,2}),)? )?(\d{3,4})(\/\d{1,2})?$/); if (!m) return ''; const n = m[1] ? M.indexOf(m[1].slice(0, 3).toUpperCase()) : 0; if (n < 0 || (m[4] && m[4].length !== 3)) return ''; return [m[2], m[1] && M[n], m[3] + (m[4] || '')].filter(Boolean).join(' '); };
  let m, a, b;
  if (a = one(S)) return a;
  if ((m = S.match(/^(about|before|after|by) (.+)$/)) && (a = one(m[2]))) return { about: 'ABT ', before: 'BEF ', by: 'BEF ', after: 'AFT ' }[m[1]] + a;
  if ((m = S.match(/^(from|between) (?:about )?(.+?) (?:to|and) (.+)$/)) && (a = one(m[2])) && (b = one(m[3]))) return m[1] === 'from' ? `FROM ${a} TO ${b}` : `BET ${a} AND ${b}`;
  if ((m = S.match(/^(\d{4})[-\/](\d{4})$/))) return `BET ${m[1]} AND ${m[2]}`;
  return S === 'Deceased' ? '' : `(${S.replace(/[()]/g, '').replace(/@/g, '@@')})`;
}
// a plain, uncompressed .zip holding one file: inside Claude a page may save a .zip but not a .ged
function zipOne(name, text) {
  const E = new TextEncoder(), n = E.encode(name), d = E.encode(text); let c = -1;
  const T = new Int32Array(256).map((_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? (i >>> 1) ^ 0xEDB88320 : i >>> 1; return i; });
  for (let i = 0; i < d.length; i++) c = T[(c ^ d[i]) & 255] ^ (c >>> 8);
  const t = new Date(), core = [20, 0x800, 0, t.getHours() << 11 | t.getMinutes() << 5 | t.getSeconds() >> 1, (t.getFullYear() - 1980) << 9 | (t.getMonth() + 1) << 5 | t.getDate()];
  const head = (sig, pre, post) => { const v = new DataView(new ArrayBuffer(200)); let p = 0; const w = x => { v.setUint16(p, x, true); p += 2; }, l = x => { v.setUint32(p, x, true); p += 4; }; l(sig); pre.concat(core).forEach(w); l(~c); l(d.length); l(d.length); w(n.length); w(0); post(w, l); return v.buffer.slice(0, p); };
  const L = head(0x04034b50, [], () => {}), C = head(0x02014b50, [20], (w, l) => { w(0); w(0); w(0); l(0); l(0); });
  const v = new DataView(new ArrayBuffer(22)); v.setUint32(0, 0x06054b50, true); v.setUint16(8, 1, true); v.setUint16(10, 1, true); v.setUint32(12, C.byteLength + n.length, true); v.setUint32(16, L.byteLength + n.length + d.length, true);
  return new Blob([L, n, d, C, n, v.buffer], { type: 'application/zip' });
}

// ---------- events
document.addEventListener('click', e => {
  const mk = e.target.closest?.('rect.mark');
  if (mk && !moved) { if (zoom < .8) setZoom(.8); pick(mk.dataset.id, true); return; }
  const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
  if (d.open) { if (!moved) openStub(d.open); } else if (d.fold) { if (!moved) foldStub(d.fold); }
  else if (d.id && !moved) pick(d.id, matchMedia('(max-width:999px)').matches); else if (d.go) pick(d.go, true);
  else if (t.id === 'openmore') openMore();
  else if (d.z) $(d.z).click();
  else if (d.line) setLine(d.line, sel || lineOf);
  else if (d.do === 'sheet') { X.who = sel; openTab('sheet'); $('explore').scrollIntoView(); }
  else if (d.do === 'focus') { const id = sel; setFocus(id); toast(`Every card now says how it is related to ${(P()[id].call || P()[id].name.split(' ')[0])}.`); }
  else if (d.do === 'copy') copyLink();
  // closing a card only closes the card. The line stays, and the pill on the chart ends it.
  else if (t.id === 'shut') { sel = null; draw(); }
});
document.addEventListener('change', e => { const k = e.target.dataset?.q; if (k) save([['questions', k, { ...D.questions[k], done: e.target.checked }]], e.target.checked ? 'Marked as answered' : 'Marked as open'); });
// ---------- the strip across the top: the whole chart at a glance
// Everyone cannot be made to fit; the widest generation holds 2,447 people and 2,447 cards is
// most of the chart's width on its own. What can be done is to show the whole of it at once --
// where people stand, where the empty stretches are, which part you are looking at, and where
// the person you picked is -- and let you go straight there.
let miniShot = null, miniFor = '';
const smallMap = () => !!L.rowY || Object.keys(L.pos).length < 2500;
const miniY = (y, h) => L.rowY ? 2 + y / L.h * (h - 4) : 2 + (y - Tree.PAD) / ROW() * (h - 4) / L.rows, miniH = h => L.rowY ? Math.max(1, Tree.H / L.h * (h - 4)) : (h - 4) / L.rows;
function miniBuild() {
  const cv = $('mini'); if (!L || !cv.clientWidth) return;
  const w = cv.clientWidth | 0, dpr = Math.min(2, devicePixelRatio || 1), h = cv.clientHeight | 0;
  const key = `${layoutSig}|${focus}|${w}|${h}`; if (key === miniFor && miniShot) return;
  miniFor = key;
  cv.width = w * dpr; cv.height = h * dpr;
  const off = document.createElement('canvas'); off.width = w * dpr; off.height = h * dpr;
  const g = off.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#1d0b19'; g.fillRect(0, 0, w, h);
  if (smallMap()) {
    // few enough people to draw the tree itself, in miniature
    const rh = miniH(h), bw = Math.max(L.rowY ? 1 : 1.5, 176 / L.w * w - .5);
    for (const id in L.pos) { const q = L.pos[id], u = hues(id); g.globalAlpha = (u.born ? 1 : .5) * (L.rowY ? .8 : 1); g.fillStyle = u.c.length > 1 ? MIXED : u.c[0];
      g.fillRect(q.x / L.w * w - bw / 2, miniY(q.y, h), bw, L.rowY ? rh : Math.max(1.5, rh - 1)); }
    miniShot = off; return;
  }
  // each column is coloured by the families standing in it, so the strip shows where each one is
  const bins = new Float64Array(w), who = {};
  for (const id in L.pos) { const k = L.pos[id].x / L.w * w | 0; if (k < 0 || k >= w) continue; bins[k]++;
    const u = hues(id), c = u.c.length > 1 ? MIXED : u.c[0], m = who[k] ||= {}; m[c] = (m[c] || 0) + (u.born ? 1 : .5); }
  let top = 0; for (let i = 0; i < w; i++) if (bins[i] > top) top = bins[i];
  for (let i = 0; i < w; i++) {
    if (!bins[i]) continue;
    // a column with one person in it still has to be visible, so the scale is a square root
    const v = Math.sqrt(bins[i] / top); let y = h - 2; const bh = Math.max(3, v * (h - 4)), t = Object.values(who[i]).reduce((a, b) => a + b, 0);
    for (const c in who[i]) { const q = bh * who[i][c] / t; g.fillStyle = c; g.fillRect(i, y - q, 1, q); y -= q; }
  }
  miniShot = off;
}
function miniPaint() {
  const cv = $('mini'), st = $('stage'), sz = $('size');
  if (!L || !cv.clientWidth) return;
  miniBuild(); if (!miniShot) return;
  const w = cv.clientWidth | 0, h = cv.clientHeight | 0, dpr = Math.min(2, devicePixelRatio || 1);
  const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cv.width, cv.height); g.drawImage(miniShot, 0, 0);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const at = x => Math.max(0, Math.min(w, x / L.w * w));
  // the people of the line being followed, so you can see where it runs
  if (follow && !onlyLine && P()[lineOf] && !smallMap()) { g.fillStyle = '#ffffff';
    // each at the height of their own row: full-height strokes for a big line ran together into a white bar
    const rh = (h - 4) / L.rows; for (const id of lineage(lineOf).who) if (L.pos[id]) g.fillRect(at(L.pos[id].x) - .5, 2 + (L.pos[id].y - Tree.PAD) / ROW() * rh, 1.5, Math.max(1.5, rh - 1)); }
  if (sel && L.pos[sel]) { g.fillStyle = '#ffc93c'; if (smallMap()) g.fillRect(at(L.pos[sel].x) - 3, miniY(L.pos[sel].y, h) - 1, 6, Math.max(4, miniH(h) + 1)); else g.fillRect(at(L.pos[sel].x) - 1.5, 0, 3, h); }
  const x0 = at((st.scrollLeft - sz.offsetLeft) / zoom), x1 = at((st.scrollLeft - sz.offsetLeft + st.clientWidth) / zoom);
  let y0 = 0, y1 = h;
  if (smallMap()) { const v = y => miniY(y, h); y0 = Math.max(0, v((st.scrollTop - sz.offsetTop) / zoom)); y1 = Math.min(h, v((st.scrollTop - sz.offsetTop + st.clientHeight) / zoom)); if (y1 - y0 < 6) { if (L.rowY) { const m = Math.max(3, Math.min(h - 3, (y0 + y1) / 2)); y0 = m - 3; y1 = m + 3; } else { y0 = 0; y1 = h; } } }
  g.fillStyle = '#ffffff26'; g.fillRect(x0, y0, Math.max(2, x1 - x0), y1 - y0);
  g.strokeStyle = '#fff'; g.lineWidth = 1.5;
  g.strokeRect(x0 + .75, y0 + .75, Math.max(2, x1 - x0) - 1.5, y1 - y0 - 1.5);
}
{ const cv = $('mini'); let dragging = false;
  const go = e => { if (!L) return; const b = cv.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width));
    const st = $('stage');
    st.scrollLeft = f * L.w * zoom - st.clientWidth / 2 + $('size').offsetLeft;
    if (smallMap()) st.scrollTop = Math.max(0, Math.min(1, (e.clientY - b.top) / b.height)) * L.h * zoom - st.clientHeight / 2 + $('size').offsetTop;
    miniPaint(); };
  cv.addEventListener('pointerdown', e => { dragging = true; cv.setPointerCapture(e.pointerId); go(e); });
  cv.addEventListener('pointermove', e => { if (dragging) go(e); });
  addEventListener('pointerup', () => dragging = false);
  addEventListener('resize', () => { miniFor = ''; miniPaint(); });
}

// Who you picked can end up a long way off screen on a chart this wide, with nothing to say
// which direction they lie in. This offers the way back, and only shows itself when it is needed.
function backBtn() {
  const b = $('back'), q = sel && L?.pos[sel];
  if (!q || !P()[sel]) { b.hidden = true; return; }
  const st = $('stage'), sz = $('size');
  const x = (st.scrollLeft - sz.offsetLeft) / zoom, y = (st.scrollTop - sz.offsetTop) / zoom;
  const w = st.clientWidth / zoom;
  // the card covers the foot of the chart on a phone, so what is behind it does not count as seen
  const pn = $('panel'), hid = getComputedStyle(pn).position === 'fixed' && !pn.hidden ? pn.getBoundingClientRect().height : 0;
  const h = Math.max(80, (st.clientHeight - hid) / zoom);
  const away = q.x + 95 < x || q.x - 95 > x + w || q.y + Tree.H < y || q.y > y + h;
  b.hidden = !away;
  if (!away) return;
  const nm = P()[sel].name, side = q.x < x ? '\u2190' : q.x > x + w ? '\u2192' : q.y < y ? '\u2191' : '\u2193';
  b.innerHTML = `${side} <b>${esc(nm)}</b><i>back</i>`;
  b.setAttribute('aria-label', 'Go back to ' + nm);
}
$('back').onclick = () => { if (sel) { if (zoom < .6) setZoom(.8); center(sel); backBtn(); } };
{ let t = 0; $('stage').addEventListener('scroll', () => { cancelAnimationFrame(t); t = requestAnimationFrame(() => { backBtn(); miniPaint(); }); }, { passive: true }); }

// The bar at the top of a card was only a picture of a handle. On a phone it works now: drag it
// up, or tap it, to read the whole card, and drag it down to put the card away.
(() => { const el = $('panel'); let sy = null, moved = false;
  // once the name has scrolled away it stays in a bar beside the close button, so text never runs under the button
  el.addEventListener('scroll', () => el.classList.toggle('down', el.scrollTop > (el.querySelector('h2')?.offsetTop || 0) + 10), { passive: true });
  el.addEventListener('pointerdown', e => { if (!e.target.closest('.grab')) return; sy = e.clientY; moved = false; });
  addEventListener('pointermove', e => { if (sy != null && Math.abs(e.clientY - sy) > 8) moved = true; });
  addEventListener('pointerup', e => { if (sy == null) return; const d = e.clientY - sy; sy = null;
    if (d > 60) { el.classList.remove('tall'); sel = null; draw(); }
    else if (d < -40) el.classList.add('tall');
    else if (!moved) el.classList.toggle('tall');
    if (sel) requestAnimationFrame(() => center(sel)); });
})();
$('view').onchange = e => { view = e.target.value; store.set('view', view); opens.clear(); e.target.blur(); draw(); fit(view !== 'all' && view !== 'full'); shutTools(); };
// Searching only names wasted most of what is in here. A person carries places, years, work and
// often a long research note, so the box now looks at all of it. Name matches still rank first,
// so typing a name behaves exactly as before; typing "Wayne County" or "1869" now works too.
function hay(i) { const p = P()[i]; return (p._h ??= [p.name, p.birthSurname, p.born, p.birthplace, p.died, p.deathplace, p.buried, p.work, p.notes].filter(Boolean).join(' ').toLowerCase()); }
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019'`]/g, '').toLowerCase();
function nameOf(i) { const p = P()[i]; return (p._n ??= ' ' + plain(`${p.name} ${p.birthSurname || ''} ${(p.notes || '').match(/^(?:.*\n)?Known as ([A-Z][\w']+)/)?.[1] || ''}`).replace(/[^a-z0-9]+/g, ' ')); }
// People type the name they know. Any order, middle names left out, accents left off, and the
// everyday short forms all find the person.
const SHORT = 'debbie debby deb debra deborah|jackie jacqueline jaqueline|jack john jon johnny|bill billy will william willie|bob bobby rob robert|dick rick richard|jim jimmy james|joe joey joseph|tom tommy thomas|mike mick michael|chuck charlie charles|ed eddie ted edward|dan danny daniel|dave david|steve steven stephen|tony anthony|pat patrick|pat patty patti patricia|peg peggy maggie margie margaret|liz lizzie beth betty bessie elizabeth|kate katie kathy cathy katherine catherine kathryn|bridget brigid bridie|tammy tamara|pam pamela|sue susie susan suzannah|nick nicholas|marty martin|kris kristen kristin|chris christopher christine christina|jan janie jane janice|nell nellie ellen helen|annie ann anna anne hannah|mary molly polly|sally sarah|fred frederick friedrich|hank harry henry heinrich|sam samuel|ben benjamin|ron ronnie ronald|ray raymond|larry lawrence|jerry gerald gerard|greg gregory|jeff jeffrey|matt matthew|meg megan margaret|maureen mo|terry terrence terence'.split('|').map(g => g.split(' '));
const asked = q => plain(q).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map(w => [w, ...SHORT.filter(g => g.includes(w)).flat().filter(x => x !== w)]);
const isNamed = (n, ws) => ws.every(([w, ...alt]) => n.includes(' ' + w) || alt.some(a => n.includes(' ' + a + ' ') || n.endsWith(' ' + a)));

// One pass, not three. The old search scanned every person to collect matches, scanned them all
// again to count the ones matched by name, and then asked, for each of 8,600 cards, whether an
// array of matches contained it. On a phone three letters took nearly fifteen seconds.
const factsOf = i => { const p = P()[i]; return (p._w ??= ' ' + plain([p.born, p.birthplace, p.died, p.deathplace, p.buried].filter(Boolean).join(' ')).replace(/[^a-z0-9]+/g, ' ')); };

function search(q, cap = 400) {
  const named = [], other = [], ws = asked(q || '');
  if (!q || !ws.length) return { named, other, total: 0, capped: false };
  let total = 0;
  for (const i in P()) {
    if (isNamed(nameOf(i), ws)) { total++; named.push(i); }
    // "weber ohio": some of the words are the name, the rest a place or a year
    else if (hay(i).includes(q) || ws.length > 1 && ws.every(w => isNamed(nameOf(i), [w]) || factsOf(i).includes(' ' + w[0]))) { total++; other.push(i); }
  }
  // the closest relatives first, so a great-grandfather comes before a distant cousin of the same name
  nearWalk();
  const by = l => l.map(i => [near(i), i]).sort((a, b) => a[0] - b[0]).slice(0, cap).map(x => x[1]);
  return { named: by(named), other: by(other), total, capped: total > cap };
}

const whoLine = i => { const p = P()[i]; return [dates(p), p.birthplace ? town(p.birthplace) : ''].filter(Boolean).join(' · '); };

// ---------- the two pickers
// A select holding one option per person is 8,818 elements and about 460 KB of markup, and a
// phone has to build the whole thing before it will open. These show at most a couple of dozen
// rows, chosen as you type.
function picker(input, list, onChoose, rows = 24) {
  let at = -1, cur = [];
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); at = -1; };
  const open = items => {
    cur = items.slice(0, rows);
    list.innerHTML = cur.length
      ? cur.map((i, n) => `<li role="none"><button type="button" role="option" id="${list.id}-${n}" aria-selected="false" data-pickid="${esc(i)}">${esc(P()[i].name)}<small class="as">${esc(relText(i))}</small><small>${esc(whoLine(i))}</small></button></li>`).join('')
        + (items.length > rows ? `<li class="more" role="none">${(items.length - rows).toLocaleString()} more — keep typing to narrow it down</li>` : '')
      : '<li class="none" role="none">Nobody on the tree matches that</li>';
    list.hidden = false; input.setAttribute('aria-expanded', 'true'); at = -1;
  };
  const move = d => {
    const btns = list.querySelectorAll('button'); if (!btns.length) return;
    at += d; if (at < 0) at = btns.length - 1; if (at >= btns.length) at = 0;
    btns.forEach((b, n) => b.setAttribute('aria-selected', String(n === at)));
    btns[at].scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', btns[at].id);
  };
  const take = id => { close(); onChoose(id); };
  list.addEventListener('mousedown', e => { const b = e.target.closest('[data-pickid]'); if (b) { e.preventDefault(); take(b.dataset.pickid); } });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (list.hidden) input.dispatchEvent(new Event('input')); else move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Escape') { if (!list.hidden) { e.stopPropagation(); close(); } }
    else if (e.key === 'Enter') { const b = list.querySelectorAll('button')[at]; if (b) { e.preventDefault(); take(b.dataset.pickid); } }
  });
  input.addEventListener('blur', () => setTimeout(close, 120));
  return { open, close, items: () => cur };
}

// the people opened lately on this device, newest first, so somebody met on the way can be found again
const recent = () => (store.get('recent') || '').split(' ').filter(i => i && P()?.[i]);
let findTimer = 0, findPick = null, focusPick = null;
function wirePickers() {
  if (findPick) return;
  findPick = picker($('find'), $('findlist'), id => { $('find').value = P()[id].name; hits = new Set([id]); paint(true); pick(id, true); shutTools(); });
  focusPick = picker($('focusq'), $('focuslist'), id => {
    $('focusq').value = P()[id].name; setFocus(id); shutTools();
  });

  const lately = () => { const l = recent().filter(i => i !== sel); if (l.length) { findPick.open(l); $('findlist').insertAdjacentHTML('afterbegin', '<li class="none" role="none">Looked at recently</li>'); } else findPick.close(); };
  $('find').addEventListener('focus', e => { if (P() && !e.target.value.trim()) lately(); });
  $('find').addEventListener('input', e => {
    clearTimeout(findTimer);
    const q = e.target.value.trim().toLowerCase();
    findTimer = setTimeout(() => {
      if (!P()) return;
      if (!q) { hits = new Set(); $('found').textContent = ''; lately(); paint(true); return; }
      const r = search(q);
      $('found').textContent = !r.total ? 'no matches'
        : `${r.total.toLocaleString()} match${r.total === 1 ? '' : 'es'}${r.named.length && r.other.length ? ` (${r.named.length === 400 ? '400+' : r.named.length} by name)` : ''}`;
      findPick.open(r.named.concat(r.other));
      // Highlighting is done where the chart is drawn, so this no longer rebuilds every card
      // and no longer drags the whole tree into view in the middle of typing.
      hits = new Set(r.named.concat(r.other).slice(0, 400));
      paint(true);
    }, 140);
  });

  $('focusq').addEventListener('input', e => {
    if (!P()) return;
    const q = e.target.value.trim().toLowerCase();
    const r = q ? search(q, 200) : { named: Object.keys(P()).slice(0, 0), other: [] };
    focusPick.open(q ? r.named.concat(r.other) : nearby());
  });
  // everything on the page is worked out from this person, so the box always holds somebody: it
  // opens on a list of close relatives, and goes back to the name it had if nobody is chosen
  $('focusq').addEventListener('focus', () => { if (P()) { $('focusq').select(); focusPick.open(nearby()); } });
  $('focusq').addEventListener('blur', () => setTimeout(() => { if (P()?.[focus]) $('focusq').value = P()[focus].name; }, 160));
}
// with the box empty, offer the people closest to the starting person rather than nothing
function nearby() {
  if (!P()) return [];
  const out = [focus], seen = new Set(out);
  const push = i => { if (P()[i] && !seen.has(i)) { seen.add(i); out.push(i); } };
  Tree.parentsOf(P(), F(), focus).forEach(push);
  Tree.partnersOf(P(), F(), focus).forEach(x => { push(x.id); Tree.kidsOf(P(), x.fid).forEach(push); });
  if (P()[focus].parents) Tree.kidsOf(P(), P()[focus].parents).forEach(push);
  for (const i of Object.keys(VP)) { if (out.length > 40) break; push(i); }
  return out;
}

$('find').addEventListener('keydown', e => {
  if (e.key === 'Enter' && $('findlist').hidden) { const first = [...hits][0]; first ? pick(first, true) : toast('No one by that name in the tree.'); }
});

// Walking the tree with the keyboard: up to a parent, down to a child, left and right along the
// row of brothers and sisters. Only when the focus is not in a field, so typing is never hijacked.
addEventListener('keydown', e => {
  if (e.key === 'Escape' && (sel || follow) && !document.body.classList.contains('showtools')) { if (sel) { sel = null; draw(); } else setLine('all'); return; }
  if (!P() || !sel || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target, tag = t && t.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || (t && t.isContentEditable)) return;
  const p = P()[sel];
  let go = null;
  if (e.key === 'ArrowUp') go = Tree.parentsOf(P(), F(), sel)[0];
  else if (e.key === 'ArrowDown') { const pr = Tree.partnersOf(P(), F(), sel); for (const x of pr) { const k = Tree.kidsOf(P(), x.fid); if (k.length) { go = k[0]; break; } } }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const row = p.parents ? Tree.kidsOf(P(), p.parents) : [];
    if (row.length > 1) { const at = row.indexOf(sel); go = row[(at + (e.key === 'ArrowRight' ? 1 : row.length - 1)) % row.length]; }
  } else return;
  e.preventDefault();
  if (go) pick(go, true); else toast(e.key === 'ArrowUp' ? 'No parents recorded for this person yet.' : e.key === 'ArrowDown' ? 'No children recorded for this person yet.' : 'No brothers or sisters recorded here.');
});
$('in').onclick = () => { if (L) { lastFit = false; setZoom(zoom * 1.2); } }; $('out').onclick = () => { if (L) { lastFit = false; setZoom(zoom / 1.2); } }; $('fit').onclick = () => fit(true);
// ---------- tree or fan
function toShape(s) { const id = fanSel || fanWay.at(-1); setShape(s); draw(); if (s === 'tree') { fit(view !== 'all' && view !== 'full'); if (id && id !== focus) pick(id, true); } else if (sel) { if (fanTo(sel)) fanPaint(); } }
$('shape').onclick = e => { const b = e.target.closest('[data-shape]'); if (b) { if (b.dataset.shape !== shape) toShape(b.dataset.shape); shutTools(); } };
const fanTap = e => { const at = k => e.target.closest(`[data-${k}]`); let b;
  if (b = at('fan')) { const id = b.dataset.fan; fanSel = id === fanWay.at(-1) ? null : id; if (matchMedia('(min-width:1000px)').matches) pick(id); else fanPaint(); }
  else if (b = at('back')) { fanWay = fanWay.slice(0, +b.dataset.back + 1); fanSel = null; fanPaint(); }
  else if (b = at('fanmid')) { fanWay = fanWay.concat(fanSteps(fanWay.at(-1), b.dataset.fanmid).slice(1)); fanSel = null; fanPaint(); }
  else if (b = at('fancard')) pick(b.dataset.fancard);
  else if (at('fanproof')) { fanProof = !fanProof; $('fan').classList.toggle('proofed', fanProof); fanPaint(); $('fan').querySelector('[data-fanproof]').focus({ preventScroll: true }); }
  else if (at('shape')) toShape('tree'); };
$('fan').onclick = e => { fanTap(e); if (e.target.closest('[data-fanmid],[data-back]') && scrollY) scrollTo(0, 0); };
$('fan').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset.fan) { e.preventDefault(); fanTap(e); } });
{ let was = 0; new ResizeObserver(() => { const w = $('fan').clientWidth; if (shape === 'fan' && w && Math.abs(w - was) > 20) { was = w; fanPaint(); } }).observe($('fan')); }
$('sides').onclick = e => { const b = e.target.closest('[data-side]'); if (!b) return;
  // half a fan would say half the ancestors are not known, so switching a side off goes back to the tree
  if (shape === 'fan') setShape('tree');
  const k = 'side:' + b.dataset.side; store.set(k, sideOff(b.dataset.side) ? 'on' : 'off'); lastFit = true; draw(); fit(view !== 'all' && view !== 'full'); };
function showTools(on) {
  $('opts').setAttribute('aria-expanded', String(on));
  document.body.classList.toggle('showtools', on);
  $('toolshut').hidden = !on;
  $('scrim').hidden = !on;
  if (on) $('tools').scrollTop = 0;
  if (L && lastFit) setTimeout(fit, 0);
}
// on a phone the controls lie over the chart, so close them once the question is answered
const onPhone = () => getComputedStyle($('opts')).display !== 'none';
function shutTools() { if (onPhone()) showTools(false); }
$('opts').onclick = () => showTools($('opts').getAttribute('aria-expanded') !== 'true');
$('toolshut').onclick = () => showTools(false);
// tapping the dimmed area outside the sheet closes it, as a sheet is expected to
$('scrim').onclick = () => showTools(false);
$('scrim').addEventListener('touchstart', e => { e.preventDefault(); showTools(false); }, { passive: false });
addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('showtools')) showTools(false); });
// the generation rail's detail lines collide when the rows are short on screen, so drop them
function tightRail() { $('gens').classList.toggle('tight', ROW() * zoom < 74); }

$('genbtn').onclick = e => { const off = !gensOff(); store.set('gens', off ? 'off' : 'on'); e.currentTarget.setAttribute('aria-pressed', String(!off)); placeGens(); };
const st = $('stage'); let grab = null, moved = false, pinch = null;
st.onpointerdown = e => { moved = false; if (e.pointerType === 'mouse' && !e.button) grab = [e.clientX, e.clientY, st.scrollLeft, st.scrollTop]; };
addEventListener('pointermove', e => { if (!grab) return; const dx = e.clientX - grab[0], dy = e.clientY - grab[1]; if (Math.abs(dx) + Math.abs(dy) > 5) { moved = true; st.classList.add('drag'); } if (moved) { st.scrollLeft = grab[2] - dx; st.scrollTop = grab[3] - dy; } });
addEventListener('pointerup', () => { grab = null; st.classList.remove('drag'); setTimeout(() => moved = false); });
st.addEventListener('wheel', e => { if ((e.ctrlKey || e.metaKey) && L) { e.preventDefault(); const r = st.getBoundingClientRect(); lastFit = false; setZoom(zoom * Math.exp(-e.deltaY / 300), e.clientX - r.left, e.clientY - r.top); } }, { passive: false });
const gap = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
st.addEventListener('touchstart', e => { if (e.touches.length === 2) pinch = [gap(e.touches), zoom]; }, { passive: true });
st.addEventListener('touchmove', e => { if (pinch && e.touches.length === 2 && L) { e.preventDefault(); const r = st.getBoundingClientRect(); lastFit = false; setZoom(pinch[1] * gap(e.touches) / pinch[0], (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top); } }, { passive: false });
st.addEventListener('touchend', () => pinch = null);
st.addEventListener('scroll', () => { placeGens(); repaint(); }, { passive: true });
// where the chart starts, so that on a tablet it can be exactly as tall as the screen that is left
function setTop() { document.documentElement.style.setProperty('--top', Math.round($(shape === 'fan' ? 'fan' : 'stage').getBoundingClientRect().top + scrollY) + 'px'); }
const topRo = new ResizeObserver(setTop);
[$('top'), $('tools'), $('chart')].forEach(x => topRo.observe(x));
let seenW = 0; const ro = new ResizeObserver(() => { const w = st.clientWidth; if (L && lastFit && Math.abs(w - seenW) > 40) fit(fitAll); seenW = w; }); ro.observe(st);

$('findbtn').onclick = () => { showTools(true); $('find').focus({ preventScroll: true }); };
$('whobtn').onclick = () => { if (onPhone()) showTools(true); $('focusq').focus({ preventScroll: true }); };
$('totree').onclick = () => scrollTo({ top: 0, behavior: 'smooth' });
// out of the way while reading down the page, back as soon as you scroll up
{ let last = 0; addEventListener('scroll', () => { const y = scrollY; if (Math.abs(y - last) < 6) return; $('totree').classList.toggle('away', y > last && innerHeight + y < document.documentElement.scrollHeight - 40); last = y; }, { passive: true }); }

// ---------- Explore: things to do with the tree besides the chart
// One section under the chart with a row of tabs. Only the open tab is ever worked out, and every
// tab answers for whoever "Show relations to" names, the same person the side buttons answer for.
const TABS = { album: 'Photo album', map: 'Where they lived', graves: 'Where they\u2019re buried', story: 'Stories', kin: 'How are we related?', proof: 'How sure are we?', fame: 'Famous names', sea: 'Who crossed the ocean', day: 'On this day', best: 'Family records', sheet: 'Share a picture' };
const X = { tab: 'album', a: null, b: null, day: null, kind: 'people', all: false, who: null, key: '', blob: null };
const first = i => P()[i].call || P()[i].name.replace(/^(sir|lady|lord|dr\.?|rev\.?)\s+/i, '').split(' ')[0];
const whose = i => `${first(i)}'s`;
const go = (id, t) => `<button class="name" data-show="${esc(id)}">${esc(t || P()[id].name)}</button>`;
const xBtn = (what, t, on) => `<button data-x="${what}"${on === undefined ? '' : ` aria-pressed="${on}"`}>${esc(t)}</button>`;

// Everyone in the chosen person's own lines, whichever side buttons are on. It is the same rule the
// chart follows, so Kim's album and Kim's dates never fill up with Jacqueline's relatives.
function kinSet() {
  const { list, shared } = sideCalc(); if (list.length !== 2) return null;
  const s = new Set([focus, ...shared]); list.forEach(x => { s.add(x.id); x.set.forEach(i => s.add(i)); }); return s;
}
const ancestorsOf = id => { const m = new Map([[id, 0]]), q = [id];
  while (q.length) { const x = q.shift(); for (const p of Tree.parentsOf(P(), F(), x)) if (!m.has(p)) { m.set(p, m.get(x) + 1); q.push(p); } }
  return m; };
// How close everybody is, for putting the nearest first. Asking for each relationship by itself took
// most of the time of changing the person; one walk outwards gives the same steps for all of them:
// up to ancestors, down from those, then whoever they married, then anybody further off.
let nearMap = new Map(), nearKey = '';
const near = i => i === focus ? 0 : nearMap.get(i) ?? 999;
function nearWalk() { // once for each person chosen: counting everybody again on every comparison was slower still
  const k = `${focus}|${Object.keys(P()).length}|${Object.keys(F()).length}`;
  if (nearKey !== k) {
    nearKey = k; const up = ancestorsOf(focus), m = nearMap = new Map(), rows = [];
    up.forEach((d, x) => (rows[d] ||= []).push(x));
    for (let d = 0; d < rows.length; d++) for (const x of rows[d] || []) { if (m.has(x)) continue; m.set(x, d);
      for (const pr of Tree.partnersOf(P(), F(), x)) for (const y of Tree.kidsOf(P(), pr.fid)) if (!m.has(y)) (rows[d + 1] ||= []).push(y); }
    for (const [x, d] of [...m]) for (const pr of Tree.partnersOf(P(), F(), x)) if (P()[pr.id] && (m.get(pr.id) ?? 999) > d + 1 && !m.has(pr.id)) m.set(pr.id, d + 1);
    const q = [...m.keys()]; for (let h = 0; h < q.length; h++) for (const y of beside(q[h])) if (P()[y] && !m.has(y)) { m.set(y, 200 + m.get(q[h])); q.push(y); }
  }
}

// The shortest way through parents, children and marriages. Tree.relation names blood relatives and
// their spouses; this finds the way between any two people at all, since the whole tree is joined.
function route(a, b) {
  if (a === b) return [a];
  const from = new Map([[a, null]]), q = [a];
  for (let h = 0; h < q.length; h++) {
    const x = q[h], next = [...Tree.parentsOf(P(), F(), x)];
    for (const pr of Tree.partnersOf(P(), F(), x)) { if (P()[pr.id]) next.push(pr.id); next.push(...Tree.kidsOf(P(), pr.fid)); }
    for (const y of next) if (!from.has(y)) { from.set(y, x); if (y === b) { const out = []; for (let k = b; k; k = from.get(k)) out.unshift(k); return out; } q.push(y); }
  }
  return [];
}

const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// A whole date, as month and day, or null. "about", "or" and bare years are not whole dates.
function monthDay(s) {
  s = String(s || ''); if (/\b(about|abt|or|before|after|bef|aft|between|from|circa|c)\b/i.test(s)) return null;
  const m = /\b([A-Z][a-z]{2,8})\.? (\d{1,2}),? \d{4}\b/i.exec(s) || /\b(\d{1,2}) ([A-Z][a-z]{2,8})\.? \d{4}\b/i.exec(s); if (!m) return null;
  const [w, d] = /^\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]], k = MON.findIndex(x => x.slice(0, 3).toLowerCase() === w.slice(0, 3).toLowerCase());
  return k < 0 || +d < 1 || +d > 31 ? null : `${k}-${+d}`;
}
let dayCache = null;
function days() {
  const key = `${focus}|${Object.keys(P()).length}`; if (dayCache?.key === key) return dayCache.v;
  const kin = kinSet(), v = {}, add = (k, e) => k && (v[k] ??= []).push(e);
  for (const i in P()) { const p = P()[i]; if (kin && !kin.has(i) || p.doubt) continue;
    add(monthDay(p.born), { t: 'born', i, y: Tree.year(p.born), at: p.birthplace });
    add(monthDay(p.died), { t: 'died', i, y: Tree.year(p.died), at: p.deathplace }); }
  for (const k in F()) { const f = F()[k], a = P()[f.a], b = P()[f.b]; if (!a || !b || kin && !(kin.has(f.a) && kin.has(f.b))) continue;
    add(monthDay(f.date), { t: 'married', i: f.a, j: f.b, y: Tree.year(f.date), at: f.place }); }
  dayCache = { key, v }; return v;
}

const OLDW = /england|scotland|ireland|wales|german|france|switz|bavaria|bayern|pfalz|palatinate|alsace|united kingdom|netherlands|prussia|deutsch|holy roman/i;
const NEWW = /america|united states|\busa\b|ohio|virginia|pennsylvania|kentucky|indiana|maryland|new jersey|new york|carolina|tennessee|missouri|illinois|massachusetts|connecticut|delaware/i;
const FROM = [[/alsace|bas-rhin|haut-rhin|elsass/i, 'Alsace'], [/german|bavaria|bayern|pfalz|palatinate|prussia|deutsch/i, 'Germany'], [/ireland/i, 'Ireland'], [/scotland/i, 'Scotland'], [/wales/i, 'Wales'], [/england|united kingdom/i, 'England'], [/switz/i, 'Switzerland'], [/france/i, 'France'], [/netherlands/i, 'the Netherlands']];
const shaky = path => path.some(i => P()[i] && (P()[i].unproven || P()[i].doubt || /[js]/.test(P()[i].sure || '') || /not verified|unverified/i.test(P()[i].notes || '')));

const T = {
  kin() {
    const a = P()[X.a] ? X.a : focus, b = P()[X.b] ? X.b : null;
    let out = '<p class="fine">Choose the second person to see how they connect.</p>';
    if (b && a === b) out = '<p>That is the same person twice.</p>';
    else if (b) {
      const r = Tree.relation(P(), F(), a, b), path = r.path.length > 1 ? r.path : route(a, b), t = r.t[0].toLowerCase() + r.t.slice(1);
      out = `<p class="big">${r.path.length ? `${esc(P()[b].name)} is ${esc(P()[a].name)}'s ${esc(t)}.` : path.length ? `${esc(P()[a].name)} and ${esc(P()[b].name)} are not blood relatives. They connect through marriages, in ${path.length - 1} steps.` : 'No connection is recorded between them.'}</p>
      ${path.length > 1 ? `<ol class="route">${path.map((i, n) => `<li>${n ? `<small>${esc(stepName(path[n - 1], i))}</small>` : '<small>start</small>'}${go(i)}</li>`).join('')}</ol>${shaky(path) ? '<p class="fine">One or more of these links is not proven. The cards say which.</p>' : ''}<div class="acts">${xBtn('kinchart', 'Show this on the chart')}</div>` : ''}`;
    }
    return `<div class="two"><div class="pick"><label for="kina">First person</label><input id="kina" type="text" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="kinal" aria-autocomplete="list" value="${esc(P()[a].name)}"><ul id="kinal" class="opts" role="listbox" aria-label="People" hidden></ul></div>
    <div class="pick"><label for="kinb">Second person</label><input id="kinb" type="text" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="kinbl" aria-autocomplete="list" placeholder="Type a name" value="${b ? esc(P()[b].name) : ''}"><ul id="kinbl" class="opts" role="listbox" aria-label="People" hidden></ul></div></div><div aria-live="polite">${out}</div>`;
  },
  day() {
    const d = X.day ??= new Date(), k = `${d.getMonth()}-${d.getDate()}`, now = new Date().getFullYear();
    const list = (days()[k] || []).slice().sort((x, y) => Math.min(near(x.i), x.j ? near(x.j) : 999) - Math.min(near(y.i), y.j ? near(y.j) : 999) || y.y - x.y), n = X.all ? list.length : 6;
    const say = e => { const ago = now - e.y, w = e.t === 'married' ? `${go(e.i)} and ${go(e.j)} were married` : `${go(e.i)} ${e.t === 'born' ? 'was born' : 'died'}`, r = e.j && near(e.j) < near(e.i) ? e.j : e.i;
      return `<li><b>${e.y}</b><div>${w}${e.at ? ` in ${esc(town(e.at))}` : ''}.<small>${esc(relPhrase(r))}, ${ago} years ago</small></div></li>`; };
    return `<div class="daybar">${xBtn('dayback', '‹ Earlier')}<strong>${MON[d.getMonth()]} ${d.getDate()}</strong>${xBtn('dayon', 'Later ›')}</div>
    ${list.length ? `<ul class="days">${list.slice(0, n).map(say).join('')}</ul>${list.length > n ? `<div class="acts">${xBtn('more', `Show all ${list.length}`)}</div>` : ''}` : `<p>Nothing is recorded in ${esc(whose(focus))} family for this day. The buttons go to the nearest day that has something.</p>`}
    <p class="fine">Closest relatives first.</p>`;
  },
  map() {
    return `<p id="mapsay" class="mapsay" aria-live="polite">Loading the map\u2026</p>
    <div class="mapbar"><button data-x="mapplay" aria-pressed="false">Play</button><input id="mapy" type="range" min="1650" max="2020" step="5" value="${X.y ??= 1830}" aria-label="Year"><output id="mapn" for="mapy">${X.y}</output></div>
    <div class="mapbox" id="mapbox"><svg id="mapsvg" role="img" aria-label="Map of where ${esc(whose(focus))} ancestors were living"><g id="mapland"></g><g id="mapway"></g><g id="mapdots"></g></svg><div class="mapzoom"><button data-x="mapin" aria-label="Zoom in">+</button><button data-x="mapout" aria-label="Zoom out">\u2212</button></div></div>
    <div class="chips" id="mapgo">${Object.entries(REGION).map(([k, r]) => xBtn('map-' + k, r[0])).join('')}</div>
    <div id="maplist"></div>
    <p class="fine">Drawn from births, weddings, children\u2019s births, censuses and deaths. Between two records a person stays where they were last found. Ancestors whose link is not proven are left out, and so are places known only to a state or a country.</p>`;
  },
  graves() {
    return `<p id="mapsay" class="mapsay" aria-live="polite">Loading the map\u2026</p>
    <div class="chips">${xBtn('gwho-anc', 'Direct ancestors', !X.gall)}${xBtn('gwho-all', 'Whole family', !!X.gall)}</div>
    <div class="mapbox" id="mapbox"><svg id="mapsvg" role="img" aria-label="Map of where ${esc(whose(focus))} family is buried"><g id="mapland"></g><g id="mapway"></g><g id="mapdots"></g></svg><div class="mapzoom"><button data-x="mapin" aria-label="Zoom in">+</button><button data-x="mapout" aria-label="Zoom out">\u2212</button></div></div>
    <div class="chips" id="mapgo"></div>
    <div id="maplist"></div>
    <p class="fine">A solid dot is the cemetery itself. A ring means the exact spot isn\u2019t known, so it sits in the middle of the town or county. Graves known only to a state or a country are left out, and so are ancestors whose link is not proven. Cemetery positions come from the US Geological Survey.</p>`;
  },
  sea() {
    const list = [...ancestorsOf(focus)].filter(([i]) => { const p = P()[i], b = p.birthplace || '', e = p.deathplace || '', y = Tree.year(p.died) || Tree.year(p.born) + 40; return OLDW.test(b) && !NEWW.test(b) && NEWW.test(e) && y > 1600; }).sort((x, y) => x[1] - y[1]);
    if (!list.length) return `<p>No ancestor of ${esc(first(focus))} is recorded as born in Europe and buried in America yet.</p>`;
    const from = {}; for (const [i] of list) { const c = FROM.find(([re]) => re.test(P()[i].birthplace))?.[1]; if (c) from[c] = (from[c] || 0) + 1; }
    const n = X.all ? list.length : 9;
    return `<p>${list.length} of ${esc(whose(focus))} direct ancestors ${list.length === 1 ? 'was' : 'were'} born in Europe and died in America: ${Object.entries(from).sort((a, b) => b[1] - a[1]).map(([c, k]) => `${k} from ${c}`).join(', ')}.</p>
    <ul class="sea">${list.slice(0, n).map(([i]) => { const p = P()[i]; return `<li>${go(i)}<small>${esc(relText(i))}${shaky(rel(i).path) ? ', not proven' : ''}</small><dl><dt>Born</dt><dd>${esc([yr(p.born), town(p.birthplace)].filter(Boolean).join(', '))}</dd><dt>Died</dt><dd>${esc([yr(p.died), town(p.deathplace)].filter(Boolean).join(', '))}</dd></dl></li>`; }).join('')}</ul>${list.length > n ? `<div class="acts">${xBtn('more', `Show all ${list.length}`)}</div>` : ''}`;
  },
  album() {
    const kin = kinSet(), ABOUT = x => x.about === 'marriage' || x.about === 'obituary', KIND = { people: x => (x.face || !['grave', 'doc', 'shot', 'place'].includes(x.kind)), place: x => x.kind === 'place', marriage: x => x.about === 'marriage', obituary: x => x.about === 'obituary', grave: x => x.kind === 'grave', doc: x => (x.kind === 'doc' || x.kind === 'shot') && !ABOUT(x) }; const by = new Map();
    // one picture once, under the nearest relative in it. A close-up is left out when the photograph it was cut from is already here under that name.
    for (const i in P()) if (!kin || kin.has(i)) for (const x of P()[i].pics || []) if (okPic(x) && !x.again) { const e = by.get(x.src); e ? e.who.push(i) : by.set(x.src, { x, who: [i] }); }
    // the person's own direct line first, up and down, with husbands and wives; then cousins and everybody else, nearest first
    const line = new Set(ancestorsOf(focus).keys()), down = [focus]; line.add(focus);
    for (const d of down) for (const pr of Tree.partnersOf(P(), F(), d)) { line.add(pr.id); for (const y of Tree.kidsOf(P(), pr.fid)) if (!line.has(y)) { line.add(y); down.push(y); } }
    const nearest = (a, b) => line.has(b) - line.has(a) || near(a) - near(b);
    for (const e of by.values()) { e.who.sort(nearest); e.i = e.who[0]; }
    const all = [...by.values()].filter(({ i, x }) => { const big = x.of && by.get(x.of); return !(big && KIND.people(big.x) && big.who.includes(i) && (big.i === i || big.who.length < 4)); });
    const names = ({ who: w }) => esc(P()[w[0]].name) + (w.length === 2 ? ' and ' + esc(P()[w[1]].name) : w.length > 2 ? ` and ${w.length - 1} others` : '');
    const of = k => all.filter(e => KIND[k](e.x)), list = of(X.kind).sort((a, b) => nearest(a.i, b.i)), n = X.all ? list.length : 12;
    return `<div class="chips">${[['people', 'People'], ['place', 'Places'], ['marriage', 'Marriages'], ['obituary', 'Obituaries'], ['grave', 'Graves'], ['doc', 'Other records']].filter(([k]) => k === X.kind || of(k).length).map(([k, t]) => xBtn('kind-' + k, `${t} (${of(k).length})`, X.kind === k)).join('')}</div>
    ${list.length ? `<div class="album">${(X.list = list).slice(0, n).map((e, k) => [e, e.i, e.x, k]).map(([e, i, x, k]) => `<button data-look="${k}"${/^(doc|shot)$/.test(x.kind) || x.whole ? ' class="paper"' : x.kind === 'place' ? ' class="spot"' : ''}><img src="${x.src}" alt="${esc(x.cap || P()[i].name)}" loading="lazy">${isPaper(x) ? `<strong>${esc(docName(x))}</strong>` : x.kind === 'place' ? `<strong>${esc(placeName(x))}</strong>` : ''}<b>${names(e)}</b><small>${esc(relText(i))}</small>${x.kind === 'grave' && yardOf(P()[i]) ? `<small>${esc(yardOf(P()[i]))}</small>` : ''}</button>`).join('')}</div>${list.length > n ? `<div class="acts">${xBtn('more', `Show all ${list.length}`)}</div>` : ''}` : `<p>No pictures of this kind in ${esc(whose(focus))} family yet.</p>`}`;
  },
  story() {
    // direct ancestors only, and only the ones with a real story to tell
    const list = [...ancestorsOf(focus)].filter(([i]) => i !== focus && P()[i].tale).sort((a, b) => a[1] - b[1]), n = X.all ? list.length : 6;
    if (!list.length) return `<p>No story has been written about ${esc(whose(focus))} own ancestors yet. The cards on the chart hold whatever is known.</p>`;
    return `<p>${list.length === 1 ? 'One story' : `${list.length} stories`} from ${esc(whose(focus))} own ancestors, nearest first.</p><ul class="stories">${list.slice(0, n).map(([i]) => { const im = face(P()[i]), [head, body] = P()[i].tale; return `<li>${okPic(im) ? `<img src="${im.src}" alt="" loading="lazy">` : ''}<div><h3>${esc(head)}</h3>${go(i)}<small>${esc(relText(i))}${P()[i].died || Tree.year(P()[i].born) ? ', ' + esc(dates(P()[i]).replace(/^[BD]/, m => m.toLowerCase())) : ''}</small><p>${esc(body)}</p></div></li>`; }).join('')}</ul>${list.length > n ? `<div class="acts">${xBtn('more', `Show all ${list.length}`)}</div>` : ''}`;
  },
  fame() {
    const kin = kinSet(), open = i => /NOT PROVEN/.test(P()[i].fame) ? 1 : 0, list = Object.keys(P()).filter(i => P()[i].fame && (!kin || kin.has(i))).sort((a, b) => open(a) - open(b) || near(a) - near(b)), n = X.all ? list.length : 10;
    if (!list.length) return `<p>Nobody well known has turned up in ${esc(whose(focus))} family yet.</p>`;
    return `<p>People in ${esc(whose(focus))} family whose names are in the history books. They carry a star on the chart. Where it says \u201cnot proven\u201d, the link rests on somebody else's tree and should be read as a lead.</p><ul class="stories">${list.slice(0, n).map(i => { const im = face(P()[i]); return `<li>${okPic(im) ? `<img src="${im.src}" alt="" loading="lazy">` : ''}<div>${go(i)}<small>${esc(relText(i))}, ${esc(dates(P()[i]))}${open(i) ? ' <b>not proven</b>' : ''}</small><p>${esc(P()[i].fame.replace(/ NOT PROVEN:.*$/, ''))}</p></div></li>`; }).join('')}</ul>${list.length > n ? `<div class="acts">${xBtn('more', `Show all ${list.length}`)}</div>` : ''}`;
  },
  proof() {
    const worst = { F: 0, A: 0, B: 1, C: 2, D: 3, N: 3 }, run = new Map([[focus, 0]]), gen = new Map([[focus, 0]]), step = new Map(), q = [focus];
    for (const c of q) for (const x of Tree.parentsOf(P(), F(), c)) {
      const g = proofOf(c, x)?.g || (c === focus && !P()[c].died ? 'F' : 'N'), r = Math.max(run.get(c), worst[g]);
      if (!gen.has(x)) { gen.set(x, gen.get(c) + 1); q.push(x); step.set(x, { c, g }); } else if (r >= run.get(x)) continue;
      if (run.has(x)) { step.set(x, { c, g }); q.push(x); } run.set(x, r);
    }
    const all = [...step], graded = all.filter(([, s]) => s.g !== 'N' && s.g !== 'F').length, me = P()[focus], hers = whose(focus);
    if (!graded) return `<p>This has been worked out for the direct ancestors of Nicholas and of Julie. ${esc(first(focus))}'s own lines have not been checked this way.</p>`;
    const deep = Math.min(10, Math.max(...gen.values())), rows = [];
    let solid = 0; for (let g = 1; g <= deep; g++) { const l = all.filter(([x]) => gen.get(x) === g); if (l.length && l.every(([, s]) => 'FAB'.includes(s.g)) && solid === g - 1) solid = g; }
    const upName = g => g === 1 ? 'Parents' : g === 2 ? 'Grandparents' : g === 3 ? 'Great-grandparents' : `${g - 2}\u00d7 great-grandparents`;
    for (let g = 1; g <= deep; g++) { const l = all.filter(([x]) => gen.get(x) === g), n = {}; for (const [, s] of l) n[s.g] = (n[s.g] || 0) + 1;
      rows.push(`<tr><th scope="row">${upName(g)}<small>${l.length.toLocaleString()} of ${(2 ** g).toLocaleString()} found</small></th><td><div class="pfbar" role="img" aria-label="${Object.keys(PF).filter(k => n[k]).map(k => `${n[k]} ${PF[k][0].toLowerCase()}`).join(', ')}">${Object.keys(PF).filter(k => n[k]).map(k => `<i class="pf${k}" style="flex:${n[k]} 1 0">${n[k] / l.length > .07 ? n[k] : ''}</i>`).join('')}</div></td></tr>`); }
    const firm = all.filter(([x]) => run.get(x) <= 1), far = firm.filter(([x]) => /\d{4}/.test(P()[x].born || '')).sort((a, b) => P()[a[0]].born.match(/\d{4}/)[0] - P()[b[0]].born.match(/\d{4}/)[0])[0];
    // only the first weak step on each line: nothing above it can be surer than it is
    const weak = all.filter(([, s]) => 'DN'.includes(s.g) && run.get(s.c) <= 2).sort((a, b) => gen.get(a[0]) - gen.get(b[0])), show = X.all ? weak : weak.slice(0, 12);
    const ends = [...gen].filter(([i, g]) => g && run.get(i) <= 2 && Tree.parentsOf(P(), F(), i).length < 2).sort((a, b) => a[1] - b[1]).slice(0, 14);
    return `<p class="big">${solid ? `Every step found so far is proven, strong or known first hand back to ${esc(hers)} ${upName(solid).toLowerCase()}.` : `Some of ${esc(hers)} nearest lines still need a record.`}</p>
    <p>${firm.length.toLocaleString()} of ${all.length.toLocaleString()} direct ancestors stand on an unbroken run of such steps${far ? `. The furthest back is ${go(far[0])}, born ${esc(P()[far[0]].born)}` : ''}.</p>
    <table class="pftab"><caption>How well each step is backed up</caption><tbody>${rows.join('')}</tbody></table>
    <ul class="pfkey">${Object.keys(PF).filter(k => all.some(([, s]) => s.g === k)).map(k => `<li>${proofTag(k)} ${PF[k][1]}</li>`).join('')}</ul>
    ${weak.length ? `<h3>Steps that still need proof</h3><p class="fine">The first weak step on each line, nearest first. Everyone above it is only as sure as it is.</p><ul class="pflist">${show.map(([x, s]) => { const v = proofOf(s.c, x); return `<li>${go(s.c)} <span>to</span> ${go(x)}<small>${v ? proofSay(v) : PF.N[1]}</small></li>`; }).join('')}</ul>${weak.length > show.length ? `<p>${xBtn('more', `Show all ${weak.length}`)}</p>` : ''}` : ''}
    ${ends.length ? `<h3>Where the nearest lines stop</h3><ul class="pflist">${ends.map(([i]) => { const o = Tree.parentsOf(P(), F(), i); return `<li>${go(i)}<small>${esc(relText(i))}. ${o.length ? `${/^m/i.test(P()[o[0]].sex) ? 'Mother' : 'Father'} not found` : 'Parents not found'}.</small></li>`; }).join('')}</ul>` : ''}`;
  },
  best() {
    const anc = [...ancestorsOf(focus)].filter(([i]) => i !== focus), sure = new Set(anc.map(([i]) => i).filter(i => !P()[i].doubt && !shaky(rel(i).path))), ids = anc.map(([i]) => i), rows = [], isA = new Set(ids);
    const top = (t, l, say) => { if (l.length) rows.push(`<li><h3>${t}</h3>${say(l)}</li>`); };
    const line = i => `<small>${esc(relText(i))}</small>`;
    const old = ids.filter(i => sure.has(i)).map(i => [i, age(P()[i].born, P()[i].died)]).filter(([, a]) => a && a <= 105).sort((a, b) => b[1] - a[1]);
    top('Longest life', old, l => `<strong>${l[0][1]} years</strong>${go(l[0][0])}${line(l[0][0])}<p>${esc(dates(P()[l[0][0]]))}</p>`);
    const wed = [], big = [], done = new Set();
    for (const i of ids) for (const pr of Tree.partnersOf(P(), F(), i)) { if (done.has(pr.fid) || !P()[pr.id]) continue; done.add(pr.fid);
      if (!isA.has(pr.id) || !sure.has(i) || !sure.has(pr.id)) continue;
      const k = Tree.kidsOf(P(), pr.fid).length; big.push([i, pr.id, k]);
      const ends = [i, pr.id].map(x => age(pr.f.date, P()[x].died)); if (pr.f.status !== 'divorced' && pr.f.status !== 'ended' && ends.every(x => x !== null && x >= 0)) wed.push([i, pr.id, Math.min(...ends), pr.f.date]); }
    top('Longest marriage', wed.filter(x => x[2] <= 80).sort((a, b) => b[2] - a[2]), l => `<strong>${l[0][2]} years</strong>${go(l[0][0])} and ${go(l[0][1])}${line(l[0][0])}<p>Married ${esc(l[0][3])}</p>`);
    top('Most children', big.filter(x => x[2] > 1).sort((a, b) => b[2] - a[2]), l => `<strong>${l[0][2]} children</strong>${go(l[0][0])} and ${go(l[0][1])}${line(l[0][0])}`);
    const names = s => { const c = {}; ids.forEach(i => { const n = first(i); if (P()[i].sex === s && n.length > 2 && !/unknown|unnamed|mrs?\b/i.test(n)) c[n] = (c[n] || 0) + 1; }); return Object.entries(c).filter(x => x[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 5); };
    for (const [s, t] of [['f', "Most common women's names"], ['m', "Most common men's names"]]) top(t, names(s), l => `<strong>${esc(l[0][0])}</strong><p>${l.map(([n, k]) => `${esc(n)} ${k}`).join(', ')}</p>`);
    return `<p>Among ${esc(whose(focus))} ${ids.length.toLocaleString()} recorded direct ancestors. The first three leave out anyone whose dates do not add up or whose link is not proven.</p>${rows.length ? `<ul class="best">${rows.join('')}</ul>` : '<p>Not enough is recorded on these lines yet.</p>'}`;
  },
  sheet() {
    const w = P()[X.who] ? X.who : sel || focus;
    return `<p>A picture of one person's parents, grandparents and beyond, made to be sent in a message or printed.</p>
    <div class="two"><div class="pick"><label for="whoq">Whose family</label><input id="whoq" type="text" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="whol" aria-autocomplete="list" value="${esc(P()[w].name)}"><ul id="whol" class="opts" role="listbox" aria-label="People" hidden></ul></div><div class="acts">${xBtn('send', 'Send or save')}</div></div>
    <img id="sheetimg" alt="Family chart for ${esc(P()[w].name)}: parents, grandparents and two generations more"><p class="fine">On a phone you can also press and hold the picture.</p>`;
  }
};

// ---------- the map: where the chosen person's ancestors were living, year by year
// map.js holds the outlines, the places, and for each person a list of year, place, year, place.
let geo = null, geoFile = null, mapWho = null, mapTimer = 0, mapPlace = -1;
window.MAPDATA = o => { geo = o; };
const REGION = { all: ['Whole map', 230, 311.1, 1230, 420], us: ['America', 300, 511.1, 265, 200], uk: ['Britain and Ireland', 1205, 281.1, 150, 165], de: ['German villages', 1409.6, 450.8, 7, 5.4] };
function mapFit(k) { // a region, widened to the shape of the box it is shown in
  const b = $('mapbox').getBoundingClientRect(), [, x, y, w, h] = REGION[k] || X.regs[k], r = b.width / b.height, W = Math.max(w, h * r), H = W / r;
  X.vb = [x + w / 2 - W / 2, y + h / 2 - H / 2, W, H]; X.region = k; mapView();
}
function mapView() {
  const v = X.vb; if (!v || X.tab !== 'map' && X.tab !== 'graves' || !$('mapsvg')) return; $('mapsvg').setAttribute('viewBox', v.map(n => n.toFixed(2)).join(' '));
  for (const b of $('mapgo').children) b.setAttribute('aria-pressed', b.dataset.x === 'map-' + X.region);
  $('mapsvg').classList.toggle('close', v[2] < 45); X.tab === 'graves' ? graveDots() : mapDots();
}
function mapZoom(by, cx, cy) {
  const v = X.vb, b = $('mapbox').getBoundingClientRect(), fx = cx === undefined ? .5 : (cx - b.left) / b.width, fy = cy === undefined ? .5 : (cy - b.top) / b.height, w = Math.min(1500, Math.max(X.tab === 'graves' ? .8 : 6, v[2] * by)), h = w * b.height / b.width;
  X.vb = [v[0] + (v[2] - w) * fx, v[1] + (v[3] - h) * fy, w, h]; X.region = ''; mapSoon();
}
function mapPeople() { // ancestors whose place on the tree is not in doubt, with the years they lived
  const key = focus + '|' + Object.keys(P()).length; if (mapWho?.key === key) return mapWho.v;
  const v = [];
  for (const [i] of ancestorsOf(focus)) { const p = P()[i], t = geo.t[i], b = Tree.year(p.born), d = Tree.year(p.died); if (i !== focus && shaky(rel(i).path)) continue;
    const from = b || t?.[0], to = d || Math.min(t ? Math.max(t[t.length - 2] + 10, (b || 0) + 60) : (b || 0) + 60, p.died ? 9999 : (b || 0) > 1925 || i === focus ? 9999 : (b || t?.[0] || 0) + 80); if (from) v.push({ i, from, to, t, c: hues(i).c[0] }); }
  mapWho = { key, v }; return v;
}
const spot = (e, y) => { if (!e.t) return -1; let k = -1; for (let n = 0; n < e.t.length && e.t[n] <= y; n += 2) k = n; return k; };
// Dots for either map. at: place number -> the people there. Places too close together to tell apart share one dot.
function paintDots(at, pts, px, soft = () => false, call = c => pts[c[0]][2].split(',')[0]) {
  const l = [], size = n => Math.min(26, 2.6 * Math.sqrt(n));
  for (const [n, es] of [...at].sort((a, b) => b[1].length - a[1].length)) { const [x, yy] = pts[n], hit = l.find(c => Math.hypot(pts[c[0]][0] - x, pts[c[0]][1] - yy) < px * (17 + size(c[1].length))); if (hit) { hit[1].push(...es); hit[2]++; hit[3].push(n); } else l.push([n, [...es], 1, [n]]); }
  l.sort((a, b) => b[1].length - a[1].length); X.maps = l; if (mapPlace >= 0 && !l.some(c => c[0] === mapPlace)) mapPlace = -1;
  // a name goes beside its dot, on whichever side has room, and is left off if it would cover another dot or name
  const vb = X.vb, seen = l.filter(([n]) => pts[n][0] > vb[0] && pts[n][0] < vb[0] + vb[2] && pts[n][1] > vb[1] && pts[n][1] < vb[1] + vb[3]), box = new Map(l.map(([n, es]) => { const [x, yy] = pts[n], r = (6 + size(es.length)) * px; return [n, [x - r, yy - r, x + r, yy + r]]; })), taken = [...box.values()], names = new Map();
  for (const c of [...l.filter(c => c[0] === mapPlace), ...seen.slice(0, vb[2] < 60 ? 14 : 8)]) { const [n, es] = c; if (names.has(n)) continue; const [x, yy] = pts[n], r = (10 + size(es.length)) * px, w = call(c).length * 7 * px;
    for (const side of [1, -1]) { const a = side > 0 ? x + r : x - r - w, b = [a, yy - 8 * px, a + w, yy + 8 * px]; if (a < vb[0] || a + w > vb[0] + vb[2] || taken.some(t => t !== box.get(n) && t[0] < b[2] && t[2] > b[0] && t[1] < b[3] && t[3] > b[1])) continue; taken.push(b); names.set(n, side); break; } }
  $('mapdots').innerHTML = l.map(c0 => { const [n, es, , all] = c0, [x, yy] = pts[n], c = {}, side = names.get(n); es.forEach(e => c[e.c] = (c[e.c] || 0) + 1); const h = Object.entries(c).sort((a, b) => b[1] - a[1])[0][0], r = (4.5 + size(es.length)) * px;
    return `<g data-spot="${n}" class="${n === mapPlace ? 'on' : ''}${all.every(soft) ? ' ring' : ''}"><circle cx="${x}" cy="${yy}" r="${Math.max(r, 15 * px).toFixed(3)}" fill="transparent"/><circle class="dot" cx="${x}" cy="${yy}" r="${r.toFixed(3)}" style="--c:${h}" stroke-width="${(1.5 * px).toFixed(3)}"/>${es.length > 2 ? `<text x="${x}" y="${yy}" font-size="${(11 * px).toFixed(3)}" dy=".35em">${es.length}</text>` : ''}${side ? `<text class="where" x="${(x + side * (r + 4 * px)).toFixed(3)}"${side < 0 ? ' style="text-anchor:end"' : ''} y="${yy}" font-size="${(12.5 * px).toFixed(3)}" stroke-width="${(3 * px).toFixed(3)}" dy=".35em">${esc(call(c0))}</text>` : ''}</g>`; }).join('');
  return l;
}
function mapDots() {
  if (!geo || !$('mapdots')) return;
  const y = X.y, at = new Map(), px = X.vb[2] / $('mapbox').getBoundingClientRect().width, live = mapPeople().filter(e => e.from <= y && e.to >= y); let lost = 0, ways = '';
  for (const e of live) { const k = spot(e, y); if (k < 0) { lost++; continue; } const n = e.t[k + 1]; (at.get(n) || at.set(n, []).get(n)).push(e);
    if (k && y - e.t[k] < 12) { const a = geo.p[e.t[k - 1]], b = geo.p[n], dx = b[0] - a[0], dy = b[1] - a[1]; if (Math.hypot(dx, dy) > px * 14) ways += `<path d="M${a[0]} ${a[1]}Q${a[0] + dx / 2 + dy * .16} ${a[1] + dy / 2 - Math.abs(dx) * .16} ${b[0]} ${b[1]}" stroke="${e.c}" stroke-width="${(2 * px).toFixed(2)}"/>`; } }
  const l = paintDots(at, geo.p, px); $('mapway').innerHTML = ways;
  $('mapn').textContent = y; $('mapy').value = y;
  $('mapsay').innerHTML = live.length ? `In <b>${y}</b>, ${live.length} of ${esc(whose(focus))} known ancestors were alive${live.length - lost ? `, in ${at.size} place${at.size === 1 ? '' : 's'}` : ''}.${lost ? ` For ${lost} of them nobody recorded where.` : ''}` : `No ancestor of ${esc(first(focus))} is known from ${y}.`;
  mapList();
}
// ---------- the burial map
// geo.g holds one entry for each burial ground: x, y, name, how exact it is (2 the ground itself, 1 a named ground
// somewhere near, 0 only a town or county), place, county, latitude and longitude, and who lies there.
let graveWho = null, listTimer = 0, graveBusy = false, viewDue = 0;
const mapSoon = () => { viewDue ||= requestAnimationFrame(() => { viewDue = 0; graveBusy = true; mapView(); graveBusy = false; }); }; // while dragging: once a frame
function graveSets() {
  const key = `${focus}|${!!X.gall}|${Object.keys(P()).length}`; if (graveWho?.key === key) return graveWho;
  const kin = X.gall ? kinSet() : null, anc = X.gall ? null : new Set([...ancestorsOf(focus).keys()].filter(i => i !== focus && !shaky(rel(i).path))), v = [];
  geo.g.forEach((g, n) => { const who = g[7].filter(i => P()[i] && i !== focus && (anc ? anc.has(i) : !kin || kin.has(i))).sort((a, b) => near(a) - near(b)); if (who.length) v.push({ n, who }); });
  // the counties with the most graves become the shortcuts under the map
  const co = {}; v.forEach(e => { const c = geo.g[e.n][5]; if (c) (co[c] ||= []).push(e); }); X.regs = {};
  const many = e => e.reduce((t, x) => t + x.who.length, 0);
  Object.entries(co).sort((a, b) => many(b[1]) - many(a[1])).slice(0, 5).forEach(([c, es], k) => { const xs = es.map(e => geo.g[e.n][0]), ys = es.map(e => geo.g[e.n][1]), x = Math.min(...xs) - .7, y = Math.min(...ys) - .7; X.regs['c' + k] = [c, x, y, Math.max(...xs) + .7 - x, Math.max(...ys) + .7 - y]; });
  return graveWho = { key, v, at: new Map(v.map(e => [e.n, e.who.map(i => ({ i, c: hues(i).c[0] }))])) };
}
function graveDots() {
  if (!geo || !$('mapdots')) return;
  const { v, at } = graveSets(), px = X.vb[2] / $('mapbox').getBoundingClientRect().width;
  // only what can be seen, and a little round it: the whole family has nearly two thousand burial places
  const vb = X.vb, m = vb[2] * .15, here = new Map([...at].filter(([n]) => { const g = geo.g[n]; return g[0] > vb[0] - m && g[0] < vb[0] + vb[2] + m && g[1] > vb[1] - m && g[1] < vb[1] + vb[3] + m; }));
  // several places under one dot go by their county, not by whichever happens to be the biggest
  paintDots(here, geo.g, px, n => geo.g[n][3] < 2, ([n, , k, all]) => { const c = {}; if (k > 1) all.forEach(x => { const t = geo.g[x][5]; if (t) c[t] = (c[t] || 0) + at.get(x).length; }); const t = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; return (t && k > 1 && new Set(all.map(x => geo.g[x][2])).size > 1 ? t[0] : geo.g[n][2]).split(',')[0]; }); clearTimeout(listTimer); graveBusy ? listTimer = setTimeout(graveList, 160) : graveList();
}
function graveSay() {
  const { v } = graveSets(), t = v.reduce((a, e) => a + e.who.length, 0), yards = v.filter(e => geo.g[e.n][3] === 2), k = yards.reduce((a, e) => a + e.who.length, 0);
  $('mapsay').innerHTML = t ? `<b>${t.toLocaleString()}</b> of ${esc(whose(focus))} ${X.gall ? 'family' : 'direct ancestors'} ${t === 1 ? 'is' : 'are'} on this map.${k ? ` ${k.toLocaleString()} of them ${k === 1 ? 'is' : 'are'} shown at the cemetery itself.` : ''} Tap a dot to see who is buried there.` : `No burial place is known yet for ${esc(whose(focus))} ${X.gall ? 'family' : 'direct ancestors'}.`;
}
function graveList() {
  if (X.tab !== 'graves' || !$('maplist')) return;
  const { v, at } = graveSets(), vb = X.vb, on = (X.maps || []).find(c => c[0] === mapPlace), inView = v.filter(({ n }) => { const g = geo.g[n]; return g[0] > vb[0] && g[0] < vb[0] + vb[2] && g[1] > vb[1] && g[1] < vb[1] + vb[3]; });
  const l = (on ? v.filter(e => on[3].includes(e.n)) : inView).sort((a, b) => (b.n === X.ground) - (a.n === X.ground) || near(a.who[0]) - near(b.who[0])), top = X.all ? l.length : 6;
  X.list = [];
  const person = i => { const p = P()[i], pic = (p.pics || []).find(x => x.kind === 'grave' && okPic(x)), fg = /findagrave\.com\/memorial\/(\d+)/.exec(p.sources || ''); if (pic) X.list.push({ i, x: pic });
    return `<li${pic ? ' class="stone"' : ''}>${pic ? `<button data-look="${X.list.length - 1}"><img src="${pic.src}" alt="Grave of ${esc(p.name)}" loading="lazy"></button>` : ''}<div>${go(i)}<small>${esc(relText(i))}. ${esc(dates(p))}</small>${fg ? `<a href="https://www.findagrave.com/memorial/${fg[1]}" target="_blank" rel="noopener">Find a Grave</a>` : ''}${p.stoneurl ? `<a href="${esc(p.stoneurl)}" target="_blank" rel="noopener">Photo of the stone</a>` : ''}</div></li>`; };
  $('maplist').innerHTML = l.length ? `<h3 class="here">${on ? 'Buried here' : 'Burial places in view'}</h3><ul class="spots">${l.slice(0, top).map(({ n, who }) => { const g = geo.g[n], named = g[3] > 0, open = n === X.ground, m = X.gmore ? who.length : 12, map = g[3] === 2 ? g[6] : named ? `${g[2]}, ${g[4]}` : '';
    return `<li><button data-ground="${n}" aria-expanded="${open}"><i${g[3] < 2 ? ' class="ring"' : ''} style="--c:${at.get(n)[0].c}"></i><span>${esc(g[2])}<small>${named ? esc(g[4]) + (g[3] === 1 ? '. Exact spot not known' : '') : 'Cemetery not recorded'}</small></span><b>${who.length}</b></button>${open ? `${map ? `<p class="way"><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(map)}" target="_blank" rel="noopener">${g[3] === 2 ? 'Directions' : 'Look for it on Google Maps'}</a></p>` : ''}<ul>${who.slice(0, m).map(person).join('')}</ul>${who.length > m ? `<div class="acts">${xBtn('gmore', `Show all ${who.length} people`)}</div>` : ''}` : ''}</li>`; }).join('')}</ul>${l.length > top || on ? `<div class="acts">${l.length > top ? xBtn('gravemore', `Show all ${l.length} places`) : ''}${on ? xBtn('graveback', 'Back to every place in view') : ''}</div>` : ''}` : '<p>No graves in this part of the map.</p>';
}
function graveOpen(id) { // from the button on a card: straight to that person's grave
  const n = geo.g.findIndex(g => g[7].includes(id)); X.gfor = null; if (n < 0) { mapFit('us'); $('mapsay').textContent = `The place where ${first(id)} is buried isn\u2019t known well enough to put on the map.`; return; }
  if (!graveSets().at.has(n) || !graveSets().v.find(e => e.n === n).who.includes(id)) { X.gall = true; document.querySelectorAll('[data-x^=gwho-]').forEach(b => b.setAttribute('aria-pressed', b.dataset.x === 'gwho-all')); graveChips(); graveSay(); }
  const b = $('mapbox').getBoundingClientRect(), w = 5, h = w * b.height / b.width, g = geo.g[n]; X.ground = n; X.gmore = true; X.vb = [g[0] - w / 2, g[1] - h / 2, w, h]; X.region = ''; mapPlace = -1; mapView();
  const dot = X.maps.find(c => c[3].includes(n)); if (dot) { mapPlace = dot[0]; mapView(); }
}
const graveChips = () => { graveSets(); $('mapgo').innerHTML = [...Object.entries(X.regs), ...Object.entries(REGION).filter(([k]) => k !== 'all')].map(([k, r]) => xBtn('map-' + k, r[0])).join(''); };
function mapList() {
  const l = X.maps || [], open = l.find(([n]) => n === mapPlace), n = X.all ? l.length : 6;
  if (mapTimer) { $('maplist').innerHTML = ''; return; }
  $('maplist').innerHTML = l.length ? `<ul class="spots">${(open ? [open, ...l.filter(x => x !== open)] : l).slice(0, n).map(([k, es, m]) => `<li><button data-spot="${k}" aria-expanded="${k === mapPlace}"><i style="background:${es[0].c}"></i><span>${esc(geo.p[k][2])}${m > 1 ? `<small>and ${m - 1} place${m > 2 ? 's' : ''} close by</small>` : ''}</span><b>${es.length}</b></button>${k === mapPlace ? `<ul>${es.sort((a, b) => near(a.i) - near(b.i)).map(e => `<li>${go(e.i)}<small>${esc(relText(e.i))}${Tree.year(P()[e.i].born) ? `, ${X.y - Tree.year(P()[e.i].born) ? 'about ' + (X.y - Tree.year(P()[e.i].born)) + ' years old' : 'born that year'}` : ''}${m > 1 ? `. ${esc(geo.p[e.t[spot(e, X.y) + 1]][2])}` : ''}</small></li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>${l.length > n ? `<div class="acts">${xBtn('mapmore', `Show all ${l.length}`)}</div>` : ''}` : '';
}
function placeTap(n) {
  mapPlace = mapPlace === n ? -1 : n;
  if (X.tab !== 'graves') return mapDots();
  const c = mapPlace >= 0 && X.maps.find(c => c[0] === n); X.ground = c && c[3].length === 1 ? n : -1; X.all = X.gmore = false; graveDots();
}
function mapStop() { clearInterval(mapTimer); mapTimer = 0; const b = document.querySelector('[data-x=mapplay]'); if (b) { b.textContent = 'Play'; b.setAttribute('aria-pressed', 'false'); mapList(); } }
function mapPlay() {
  if (!geo || !X.vb) return;
  if (mapTimer) return mapStop();
  const f = Math.min(...mapPeople().filter(e => e.t).map(e => e.from)), start = Math.max(1650, Math.floor(f / 5) * 5); if (X.y >= 2000 || X.y < start) X.y = start; mapPlace = -1;
  const b = document.querySelector('[data-x=mapplay]'); b.textContent = 'Pause'; b.setAttribute('aria-pressed', 'true');
  mapTimer = setInterval(() => { if (X.tab !== 'map' || !$('mapy')) { clearInterval(mapTimer); mapTimer = 0; return; } X.y += 5; if (X.y >= 2020) { X.y = 2020; mapStop(); } mapDots(); }, 260); mapDots();
}
async function mapStart() {
  const tab = X.tab;
  if (!geo) await (geoFile ||= new Promise(done => { const t = document.createElement('script'); t.src = 'map.js'; t.onload = t.onerror = done; document.head.append(t); }));
  if (X.tab !== tab || !$('mapsvg')) return; if (!geo) { geoFile = null; $('mapsay').textContent = 'The map did not load. Check the connection and open this tab again.'; return; }
  const lived = tab === 'map';
  if (lived) {
  // open on a year with something to show: 1830 if anyone is known from then, otherwise the fullest year
  const placed = y => mapPeople().filter(e => e.from <= y && e.to >= y && spot(e, y) >= 0).length;
  if (!placed(X.y)) { let best = 0; for (let y = 1650; y <= 2020; y += 5) { const n = placed(y); if (n > best) { best = n; X.y = y; } } if (!best) { $('mapsay').textContent = `Nobody has recorded where ${first(focus)}\u2019s family lived.`; for (const k of ['mapbox', 'mapgo']) $(k).hidden = true; document.querySelector('.mapbar').hidden = true; return; } }
  }
  $('mapland').innerHTML = `<path class="land" d="${geo.land}"/><path class="edge" d="${geo.bord}"/><path class="edge cty" d="${geo.cty}"/><path class="edge" d="${geo.states}"/>`;
  if (!lived) { graveChips(); graveSay(); }
  const known = X.region && (lived || X.region !== 'all') && (REGION[X.region] || !lived && X.regs[X.region]);
  if (!lived && X.gfor) graveOpen(X.gfor);
  else if (X.vb && X.region === '' && (!lived || X.vb[2] >= 6)) mapView();
  else mapFit(known ? X.region : !lived ? (geo.g.some((g, n) => graveSets().at.has(n) && g[5]) ? 'us' : 'uk') : onPhone() ? 'us' : 'all');
  if (lived) $('mapy').addEventListener('input', e => { if (mapTimer) mapStop(); X.y = +e.target.value; mapPlace = -1; X.all = false; mapDots(); });
  const box = $('mapbox'), on = new Map(); let moved = 0;
  box.addEventListener('pointerdown', e => { if (e.target.closest('.mapzoom')) return; on.set(e.pointerId, e); if (on.size === 1) moved = 0; });
  box.addEventListener('pointermove', e => { const was = on.get(e.pointerId); if (!was) return; const px = X.vb[2] / box.getBoundingClientRect().width, o = [...on.values()].find(x => x.pointerId !== e.pointerId);
    if (o) { const d = z => Math.hypot(z.clientX - o.clientX, z.clientY - o.clientY); if (d(was) > 8 && d(e) > 8) mapZoom(d(was) / d(e), (e.clientX + o.clientX) / 2, (e.clientY + o.clientY) / 2); moved = 99; }
    else { const dx = e.clientX - was.clientX, dy = e.clientY - was.clientY; moved += Math.hypot(dx, dy); if (moved > 5) { if (!box.hasPointerCapture(e.pointerId)) box.setPointerCapture(e.pointerId); X.vb[0] -= dx * px; X.vb[1] -= dy * px; X.region = ''; mapSoon(); } }
    on.set(e.pointerId, e); });
  for (const t of ['pointerup', 'pointercancel']) box.addEventListener(t, e => on.delete(e.pointerId));
  box.addEventListener('click', e => { const g = e.target.closest('[data-spot]'); if (moved > 5 || !g) return; if (mapTimer) mapStop(); placeTap(+g.dataset.spot); });
}
// Five generations, drawn left to right. Drawn on a canvas so it leaves the page as one picture.
async function drawSheet(who) {
  try { await Promise.all([document.fonts.load('600 26px Figtree'), document.fonts.load('60px "Young Serif"')]); } catch {}
  const W = 2000, HH = 1500, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = HH;
  g.fillStyle = '#4a1c40'; g.fillRect(0, 0, W, HH);
  g.fillStyle = '#fff'; g.font = '60px "Young Serif",Georgia,serif'; g.fillText(`The family of ${P()[who].name}`, 50, 92, W - 100);
  const cut = (t, w) => { if (g.measureText(t).width <= w) return t; while (t && g.measureText(t + '…').width > w) t = t.slice(0, -1); return t.trimEnd() + '…'; };
  const X0 = 50, top = 140, bw = 344, step = 389, span = HH - top - 50, rows = [[who]];
  for (let n = 1; n < 5; n++) rows.push(rows[n - 1].flatMap(i => { const f = i && F()[P()[i].parents]; return [f && P()[f.a] ? f.a : null, f && P()[f.b] ? f.b : null]; }));
  const y = (n, k) => top + span * (k + .5) / 2 ** n, bh = n => n === 4 ? 70 : 104;
  g.lineWidth = 4;
  // the same four colours as the chart: one for each grandparent's family
  const tone = (n, k) => n < 2 ? MIXED : HUES[k >> n - 2];
  rows.forEach((r, n) => { if (n) r.forEach((i, k) => { const x1 = X0 + (n - 1) * step + bw, x2 = X0 + n * step, m = (x1 + x2) / 2; g.strokeStyle = i ? tone(n, k) : '#ffffff30';
    g.beginPath(); g.moveTo(x1, y(n - 1, k >> 1)); g.lineTo(m, y(n - 1, k >> 1)); g.lineTo(m, y(n, k)); g.lineTo(x2, y(n, k)); g.stroke(); }); });
  rows.forEach((r, n) => r.forEach((i, k) => {
    const x = X0 + n * step, h = bh(n), t = y(n, k) - h / 2, p = i && P()[i];
    g.beginPath(); g.roundRect(x, t, bw, h, 8);
    if (!p) { g.fillStyle = '#ffffff12'; g.fill(); g.fillStyle = '#e4c9da'; g.font = '500 22px Figtree,sans-serif'; g.fillText('Not known yet', x + 22, t + h / 2 + 8); return; }
    g.fillStyle = '#fff'; g.fill(); g.fillStyle = tone(n, k); g.beginPath(); g.roundRect(x, t, 10, h, [8, 0, 0, 8]); g.fill();
    const when = dates(p), d = when === 'No dates yet' ? '' : when, at = p.birthplace ? town(p.birthplace) : '';
    g.fillStyle = '#2a1025'; let px = n === 4 ? 23 : 26; do g.font = `600 ${px}px Figtree,sans-serif`; while (g.measureText(p.name).width > bw - 36 && --px > 17);
    g.fillText(cut(p.name, bw - 36), x + 24, t + (!d && !at ? h / 2 + 9 : n === 4 ? 30 : 38));
    g.fillStyle = '#6d4b63'; g.font = '400 20px Figtree,sans-serif';
    if (n === 4) g.fillText(cut(d || at, bw - 36), x + 24, t + 56); else { g.fillText(cut(d || at, bw - 36), x + 24, t + 66); if (d && at) g.fillText(cut(at, bw - 36), x + 24, t + 91); }
  }));
  return c;
}
async function fillSheet() {
  const w = P()[X.who] ? X.who : sel || focus, c = await drawSheet(w), im = $('sheetimg'); if (!im) return;
  im.src = c.toDataURL('image/png'); X.sheetFor = w; X.blob = await new Promise(r => c.toBlob(r, 'image/png'));
}
async function sendSheet() {
  if (!X.blob) return;
  const name = P()[X.sheetFor].name.replace(/[^\w]+/g, '-').toLowerCase() + '-family.png', file = new File([X.blob], name, { type: 'image/png' });
  // the share sheet on a phone goes straight to Messages; elsewhere the picture is saved instead
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
  try { const dl = await window.claude?.use?.('downloads'); if (dl) { await dl.save({ filename: name, data: X.blob }); return; } } catch (e) { if (e?.code === 'declined') return; }
  toast('Saving was blocked here. Press and hold the picture, or right-click it, to save it.');
}

function explore(force) {
  if (!P() || !P()[focus] || !X.seen) return;
  const key = `${X.tab}|${focus}|${Object.keys(P()).length}|${X.all}|${X.gall}|${X.kind}|${X.a}|${X.b}|${X.day && X.day.toDateString()}|${X.tab === 'sheet' ? X.who || sel : ''}`;
  if (!force && key === X.key) return; X.key = key; nearWalk();
  $('xwho').innerHTML = `Showing <b>${esc(P()[focus].name)}'s</b> family. ${xBtn('who', 'Change person')}`;
  $('xtabs').innerHTML = Object.entries(TABS).map(([k, t]) => `<button role="tab" id="xt-${k}" aria-controls="xbody" aria-selected="${k === X.tab}" data-tab="${k}">${t}</button>`).join('');
  $('xbody').setAttribute('aria-labelledby', 'xt-' + X.tab); $('xbody').innerHTML = T[X.tab]();
  const wire = (inp, list, take) => { const pk = picker($(inp), $(list), take, 12), el = $(inp); let t = 0;
    el.addEventListener('focus', () => el.select());
    el.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { const q = el.value.trim().toLowerCase(); if (!q) return pk.close(); const r = search(q, 200); pk.open(r.named.concat(r.other)); }, 140); }); };
  if (X.tab === 'kin') { wire('kina', 'kinal', i => { X.a = i; explore(); }); wire('kinb', 'kinbl', i => { X.b = i; explore(); }); }
  if (X.tab === 'map' || X.tab === 'graves') mapStart();
  if (X.tab === 'sheet') { X.blob = null; wire('whoq', 'whol', i => { X.who = i; explore(); }); fillSheet(); }
}
const toChart = () => $('top').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
function setFocus(id) { dropLine(); opens.clear(); aim(id); store.set('focus', id); hits = new Set(); X.a = null; X.all = false; draw(); center(id); }
function openTab(t) { if (mapTimer) mapStop(); mapPlace = X.ground = -1; X.tab = t; X.all = false; X.seen = true; explore(); }
$('explore').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !P()) return; const d = b.dataset;
  if (d.tab) openTab(d.tab);
  else if (d.x === 'who') { scrollTo(0, 0); if (onPhone()) showTools(true); $('focusq').focus({ preventScroll: true }); $('focusq').select(); }
  else if (d.show) { pick(d.show, true); toChart(); }
  else if (d.look) lookAt(X.list, +d.look);
  else if (d.x === 'mapplay') mapPlay();
  else if (d.x === 'mapin' || d.x === 'mapout') { if (geo) mapZoom(d.x === 'mapin' ? .6 : 1.6); }
  else if (d.x === 'mapmore') { X.all = true; mapList(); }
  else if (d.x?.startsWith('map-')) { if (geo) mapFit(d.x.slice(4)); }
  else if (d.spot) placeTap(+d.spot);
  else if (d.ground) { X.ground = X.ground === +d.ground ? -1 : +d.ground; X.gmore = false; graveList(); $('maplist').querySelector(`[data-ground="${d.ground}"]`)?.focus({ preventScroll: true }); }
  else if (d.x === 'gmore') { X.gmore = true; graveList(); }
  else if (d.x === 'gravemore') { X.all = true; graveList(); }
  else if (d.x === 'graveback') { mapPlace = X.ground = -1; X.all = false; graveDots(); }
  else if (d.x?.startsWith('gwho-')) { X.gall = d.x === 'gwho-all'; mapPlace = X.ground = -1; X.all = false; explore(); }
  else if (d.x === 'more') { X.all = true; explore(); }
  else if (d.x?.startsWith('kind-')) { X.kind = d.x.slice(5); X.all = false; explore(); }
  else if (d.x === 'dayback' || d.x === 'dayon') { const by = d.x === 'dayon' ? 1 : -1, v = days(), t = new Date(X.day); let n = 0;
    do t.setDate(t.getDate() + by); while (!v[`${t.getMonth()}-${t.getDate()}`] && ++n < 366);
    X.day = t; X.all = false; explore(); }
  else if (d.x === 'kinchart') { const to = X.b, a = P()[X.a] ? X.a : focus; if (a !== focus) setFocus(a); pick(to, true); toChart(); }
  else if (d.x === 'send') sendSheet();
});
$('xtabs').addEventListener('keydown', e => { const k = Object.keys(TABS), by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!by) return; e.preventDefault(); e.stopPropagation(); openTab(k[(k.indexOf(X.tab) + by + k.length) % k.length]); $('xt-' + X.tab).focus(); });
// ---------- pictures that travel in packs
// The copy inside Claude keeps the FamilySearch pictures in 64 packs instead of hundreds of files.
// Where a picture is not there under its own name, fetch the pack that holds it.
const packed = {}, packs = {};
window.PACK = o => Object.assign(packed, o);
document.addEventListener('error', e => {
  const g = e.target; if (!g || g.tagName !== 'IMG') return;
  const src = g.getAttribute('src') || '', m = /photos\/(fx-([0-9a-f]{2})[0-9a-f]+\.jpg)$/.exec(src); if (!m) return;
  const n = parseInt(m[2], 16) % 64;
  (packs[n] ||= new Promise(done => { const t = document.createElement('script'); t.src = `photos/pack-${String(n).padStart(2, '0')}.js`; t.onload = t.onerror = done; document.head.append(t); }))
    .then(() => { if (packed[m[1]] && g.getAttribute('src') === src) g.src = 'data:image/jpeg;base64,' + packed[m[1]]; });
}, true);
// ---------- one picture at a time, big enough to read
// Records and newspaper cuttings cannot be read at card size, so any picture opens on its own.
const V = { list: [], n: 0 };
function lookAt(list, n) { V.list = list; V.n = n; V.back = document.activeElement; showPic(); if (!$('viewer').open) $('viewer').showModal(); }
function showPic() {
  const { i, x } = V.list[V.n], p = P()[i], many = V.list.length > 1;
  $('vstage').classList.remove('big'); $('vstage').scrollTo(0, 0); $('vimg').src = x.src; $('vimg').alt = x.cap || p.name;
  $('vcap').innerHTML = `${isPaper(x) ? `<strong>${esc(docName(x))}</strong>` : ''}<b>${esc(p.name)}</b> <span>${esc(i === focus ? '' : relText(i))}</span><p>${esc(x.cap || '')}</p>`;
  $('vprev').hidden = $('vnext').hidden = !many; $('vcount').textContent = many ? `${V.n + 1} / ${V.list.length.toLocaleString()}` : '';
  $('vcard').hidden = sel === i && !document.body.classList.contains('offchart'); $('vcard').textContent = `Open ${first(i)}'s card`; vzoom(false);
}
const stepPic = by => { V.n = (V.n + by + V.list.length) % V.list.length; showPic(); };
function vzoom(on, e) {
  const st = $('vstage'), im = $('vimg'), b = im.getBoundingClientRect(), fx = e ? (e.clientX - b.left) / b.width : .5, fy = e ? (e.clientY - b.top) / b.height : 0;
  im.style.width = on ? Math.round(Math.max(b.width * 2.2, Math.min(im.naturalWidth, 2100))) + 'px' : ''; st.classList.toggle('big', on); $('vbig').textContent = on ? 'Fit' : 'Zoom';
  if (on) st.scrollTo(im.offsetWidth * fx - st.clientWidth / 2, im.offsetHeight * fy - st.clientHeight / 2);
}
$('viewer').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) { if (e.target === $('vimg')) vzoom(!$('vstage').classList.contains('big'), e); else if (e.target === $('viewer') || e.target === $('vstage')) $('viewer').close(); return; }
  if (b.id === 'vprev') stepPic(-1); else if (b.id === 'vnext') stepPic(1); else if (b.id === 'vbig') vzoom(!$('vstage').classList.contains('big')); else if (b.id === 'vshut') $('viewer').close();
  else if (b.id === 'vcard') { const { i } = V.list[V.n]; V.back = null; $('viewer').close(); pick(i, true); toChart(); }
});
$('viewer').addEventListener('keydown', e => { e.stopPropagation(); if (V.list.length > 1 && !$('vstage').classList.contains('big')) { if (e.key === 'ArrowRight') stepPic(1); if (e.key === 'ArrowLeft') stepPic(-1); } });
$('viewer').addEventListener('close', () => { $('vimg').removeAttribute('src'); if (V.back?.isConnected) V.back.focus({ preventScroll: true }); });
document.addEventListener('click', e => { const b = e.target.closest('[data-grave]'); if (b) { X.gfor = b.dataset.grave; X.key = ''; openTab('graves'); ($('mapsay') || $('explore')).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); } });
document.addEventListener('click', e => { if (e.target.closest('[data-recs]')) records(sel, true); if (e.target.closest('[data-life]')) life(sel, true); const rest = e.target.closest('[data-rest]'); if (rest) rest.parentNode.outerHTML = storyHtml(P()[sel].notes, true); });
document.addEventListener('click', e => { const b = e.target.closest('[data-pic]'); if (b && P()[sel]) lookAt(cardPics(P()[sel]).map(x => ({ i: sel, x })), +b.dataset.pic); });

// On a phone the open card is pinned to the bottom of the screen. It belongs to the chart, so it
// steps aside once the chart has been scrolled away and comes back with it.
new IntersectionObserver(es => document.body.classList.toggle('offchart', es.at(-1).intersectionRatio < .25), { threshold: [0, .25, .5] }).observe($('chart'));
// nothing here is worked out until somebody scrolls near it, so the chart still opens as fast
new IntersectionObserver((es, o) => { if (es.some(x => x.isIntersecting)) { X.seen = true; o.disconnect(); explore(); } }, { rootMargin: '300px' }).observe($('explore'));

// ---------- data
function fail(t) { if (P() && F()) toast(t); else { $('note').hidden = false; $('note').textContent = t; } }
async function start() {
  const slow = setTimeout(() => fail('The tree is taking a while to open. Check your connection, and that you are signed in to Claude.'), 10000);
  db = await window.claude?.use?.('db') ?? null;
  if (!db) { clearTimeout(slow); fail('The tree could not be opened here. Sign in to Claude to see it.'); return; }
  let q = 0; // Who the tree starts from is kept with the settings. Drawn before those arrived, the chart
  // fell back to the first name in the alphabet and stayed there, so wait for them.
  const redraw = () => { if (!ready.has('meta')) return; cancelAnimationFrame(q); q = requestAnimationFrame(draw); };
  // Researched records come in a few large 'archive' documents. Edits made here are saved one per record and win over them.
  const ready = new Set(), listen = (c, take) => db.collection(c).limit(1000).onSnapshot(s => {
    if (s.metadata.fromCache && s.empty && !ready.has(c)) return;
    ready.add(c); take(s.docs.map(d => [d.id, d.data()]));
    if (!ready.has('archive')) return;
    for (const k of c === 'archive' ? Object.keys(D) : [c]) if (ready.has(k)) {
      const m = Object.fromEntries(Object.entries({ ...A[k], ...O[k] }).filter(([, v]) => !v.gone));
      if (k === 'people' || k === 'families') ALL[k] = m; else D[k] = m;
    }
    split();
    if (P() && F()) clearTimeout(slow);
    if (c !== 'questions' && c !== 'log') redraw();
  }, () => { clearTimeout(slow); fail('The connection to the tree was lost. Reopen the page to carry on.'); });
  listen('archive', docs => { for (const k in D) A[k] = Object.assign({}, ...docs.map(([, v]) => v[k] || {})); });
  for (const c of Object.keys(D)) listen(c, docs => { O[c] = Object.fromEntries(docs); });
}
start();
(async () => {
  const dl = await window.claude?.use?.('downloads'); if (!dl) return; $('gedbox').hidden = false;
  $('saveged').onclick = async () => {
    if (!P()) return;
    const f = (worldNow ? treeName().toLowerCase().replace(/[^a-z]+/g, '-') || 'family-tree' : 'ramsey-weber-family-tree') + '.ged', t = gedcom();
    try { await dl.save(dl.ged ? { filename: f, data: t } : { filename: f + '.zip', data: zipOne(f, t) }); } catch (e) { if (e?.code !== 'declined') toast('The file could not be saved here. Try again in a moment.'); }
  };
})();
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ sel }));
hot?.ready?.(d => { if (d?.sel) { const t = setInterval(() => { if (P() && F()) { clearInterval(t); sel = d.sel; draw(); } }, 200); } });
}
