{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const D = { people: null, families: null, names: {}, questions: {}, log: {}, meta: {} }, A = {}, O = {}; const dyed = {};
let view = 'near', VP = {}; let db = null, sel = null, zoom = 1, L = null, focus = null, opened = false, lastFit = true;
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
// the page opens on the closest family, unless the reader last chose otherwise
if (['all', 'wide', 'near', 'line'].includes(store.get('view'))) view = store.get('view');
const DYES = ['#f2b705', '#ff5d5d', '#2fae8f', '#4a9be8', '#b07be0', '#f08a3c', '#d94f9b', '#7fb53a', '#3fc1c9', '#a86b4c', '#8d99ff', '#ffa0b4', '#c7d63e', '#5f7f9f', '#c25a2e', '#79d6a4', '#9c3f6d', '#e3c08a', '#4c6bd1', '#6e8f3c', '#d98bd9', '#b8433c', '#5bb0a0', '#91723b'], UNDYED = '#cfc3bb';
// Strands that rise to a couple who are not on the chart get their own brighter colour, so they do not read as loose ends.
const NOTOP = '#efe4da';

// ---------- colours and woven swatches
function dye(n) {
  if (!n) return UNDYED;
  const known = Object.values(D.names).find(x => x.name === n); if (known && known.thread >= 0) return DYES[known.thread % DYES.length];
  if (dyed.p !== D.people || dyed.n !== D.names) { const on = new Set(Object.values(D.names).map(k => k.name)); Object.assign(dyed, { p: D.people, n: D.names, at: Object.fromEntries([...new Set(Object.values(D.people).map(p => p.birthSurname).filter(x => x && !on.has(x)))].sort().map((x, i) => [x, i])) }); }
  return DYES[(Object.keys(D.names).length + (dyed.at[n] ?? 0)) % DYES.length];
}
const cloth = {};
function swatch(mix, rows = 3) {
  const list = Object.entries(mix).sort((a, b) => b[1] - a[1]), ends = [];
  list.forEach(([n, v]) => { for (let i = 0; i < Math.max(1, Math.round(v * 14)); i++) ends.push(dye(n)); });
  const key = ends.join() + rows; if (cloth[key]) return cloth[key];
  const c = document.createElement('canvas'); c.width = 28; c.height = rows; const x = c.getContext('2d');
  for (let i = 0; i < 28; i++) for (let j = 0; j < rows; j++) {
    const over = (i + j) % 2; x.fillStyle = over ? ends[i % ends.length] : ends[(j * 3) % ends.length]; x.fillRect(i, j, 1, 1);
    if (!over) { x.fillStyle = '#2a102530'; x.fillRect(i, j, 1, 1); }
  }
  return cloth[key] = `url(${c.toDataURL()})`;
}

// ---------- tree
const P = () => D.people, F = () => D.families;
const rel = id => Tree.relation(P(), F(), focus, id);
const relText = id => id === focus ? 'Starting person' : rel(id).t;
// "Connected by marriage of Lois Jean Weber" is not a sentence anyone would say.
const relPhrase = id => { const t = rel(id).t, who = P()[focus].name;
  return t === 'Connected by marriage' ? `Related to ${who} by marriage` : `${t} of ${who}`; };
const yr = s => { const y = Tree.year(s); return y ? (/\b(bef|before)\b/i.test(s) ? 'before ' : /\b(aft|after)\b/i.test(s) ? 'after ' : /\b(abt|about|c|circa|probably|or)\b/i.test(s) ? 'c. ' : '') + y : ''; };
const dates = p => { const b = yr(p.born), d = yr(p.died); return b && d ? `${b} – ${d}` : b ? `Born ${b}` : d ? `Died ${d}` : p.died ? 'Died, date not known' : 'No dates yet'; };
const town = s => { const a = String(s || '').split(',').map(x => x.trim()).filter(Boolean), b = a.filter((x, i) => !i && a.length < 3 || !/county|township/i.test(x)); return b.slice(0, 2).join(', ') || String(s || ''); };
const PICRANK = { face: 0, photo: 1, grave: 2, doc: 3, shot: 4 };
const face = p => (p.pics || []).find(x => x.face || x.kind === 'face');
const okPic = x => /^photos\/[\w.-]+$/.test(x?.src || '');
// Whole days between two full dates, as a finished number of years, or null.
function age(b, d) { const f = s => { const t = Date.parse(s); return /\b[A-Z][a-z]+\.? \d{1,2}, \d{4}\b/.test(s || '') && !/\bor\b|about/i.test(s) && !isNaN(t) ? new Date(t) : null; }; const x = f(b), y = f(d); if (!x || !y) return null; let n = y.getFullYear() - x.getFullYear(); if (y.getMonth() < x.getMonth() || (y.getMonth() === x.getMonth() && y.getDate() < x.getDate())) n--; return n >= 0 ? n : null; }
// ---------- the two sides of the family, one for each parent of the HOME person
// These used to be worked out from whoever relations were being shown from, which reads well and
// falls apart in use. Ask for relations to someone on the Meyer side and the buttons became her
// own two parents -- one of whom has no parents on this tree and so claimed nobody at all, while
// the entire Ramsey and Weber half of the family, which hangs off a marriage further down, belonged
// to neither button and could not be put away. The 'quiet' default below names one of the home
// person's parents as well, so it too only ever matched when the chart was centred on them, and
// every other view opened with both sides on. The halves of a tree do not change with who you are
// looking at: they are this tree's two halves whoever you ask about. So they are worked out once,
// from the home person, and the buttons mean the same thing on every card.
function sideRoot() { const h = D.meta.tree?.home; return P()[h] ? h : focus; }
let sideCache = null;
function sideCalc() {
  const root = sideRoot();
  const key = `${root}|${Object.keys(P()).length}|${Object.keys(F()).length}`;
  if (sideCache?.k === key) return sideCache.v;
  const ps = Tree.parentsOf(P(), F(), root), out = [];
  let shared = new Set();
  if (ps.length === 2) {
    const reach = id => {
      const up = new Set(), q = [id];
      while (q.length) { const x = q.shift(); if (up.has(x)) continue; up.add(x); Tree.parentsOf(P(), F(), x).forEach(y => q.push(y)); }
      const all = new Set(up), seen = new Set();
      const down = i => { if (seen.has(i)) return; seen.add(i); all.add(i);
        for (const pr of Tree.partnersOf(P(), F(), i)) { if (P()[pr.id]) all.add(pr.id); Tree.kidsOf(P(), pr.fid).forEach(down); } };
      up.forEach(down); return all;
    };
    const got = ps.map(reach);
    shared = new Set([...got[0]].filter(x => got[1].has(x)));
    // people on both sides, such as the focus person and their parents, stay on the chart either way
    const own = new Map(), q = [];
    got.forEach((g, i) => g.forEach(x => { if (!got[1 - i].has(x)) { own.set(x, i); q.push(x); } }));
    // anyone attached by marriage, or a sibling through a family with no parents recorded, joins the side they hang from
    const near = id => { const o = [...Tree.parentsOf(P(), F(), id)], fid = P()[id].parents;
      if (fid) Tree.kidsOf(P(), fid).forEach(k => o.push(k));
      Tree.partnersOf(P(), F(), id).forEach(pr => { if (P()[pr.id]) o.push(pr.id); Tree.kidsOf(P(), pr.fid).forEach(k => o.push(k)); });
      return o; };
    for (let h = 0; h < q.length; h++) { const x = q[h], i = own.get(x);
      for (const y of near(x)) if (!own.has(y) && !(got[0].has(y) && got[1].has(y))) { own.set(y, i); q.push(y); } }
    ps.forEach((id, i) => out.push({ id, name: P()[id].name.split(' ')[0], set: new Set([...own].filter(([, v]) => v === i).map(([k]) => k)) }));
  }
  const v = { list: out, shared };
  sideCache = { k: key, v }; return v;
}
function sideSets() { return sideCalc().list; }
// A side named as 'quiet' in meta/tree starts hidden, so the chart opens on one side rather than all 21,000.
function sideOff(id) { const v = store.get('side:' + id); return v ? v === 'off' : id === D.meta.tree?.quiet; }
let hideCache = null;
function hiddenSide() {
  const ss = sideSets();
  const key = `${focus}|${sideRoot()}|${ss.map(sd => sideOff(sd.id) ? '0' : '1').join('')}|${Object.keys(P()).length}`;
  if (hideCache?.k === key) return hideCache.v;
  const off = new Set();
  for (const sd of ss) if (sideOff(sd.id)) sd.set.forEach(x => off.add(x));
  // Asking whether anything got hidden is not the same as asking whether a side is off. One side
  // can hold nobody of its own -- everybody it reaches is shared with the other -- and then this
  // read as 'no side is off' and skipped the whole cut, so pressing that button did nothing at all.
  if (ss.length === 2 && ss.some(sd => sideOff(sd.id))) {
    // A button only claims the people its own parent's line reaches. Everyone else -- a cousin's
    // in-laws, a whole family married in further down -- belongs to neither button, and while both
    // were on that never showed. Once a button is off the other one has to mean "only this side",
    // so anybody outside a side still on goes as well. Without this, switching a side off on a
    // chart centred on anyone but the home person left nearly the whole tree standing: with the
    // chart on Kim Siegfried, turning BOTH sides off still drew 20,978 of 21,051 people, because
    // the Ramsey and Weber half hangs off a marriage and so sat in neither side.
    // The shared middle -- the home person, their parents as a couple, their brothers and sisters --
    // belongs to both sides at once, so it stays while either side is showing. With BOTH sides off
    // it goes too. Asking for neither side and still being shown your own mother and father makes
    // no sense: your mother and father ARE the two sides. What is left then is you, whoever you
    // married and your own children, who are on no side but your own.
    const keep = new Set();
    if (ss.some(sd => !sideOff(sd.id))) {
      sideCalc().shared.forEach(x => keep.add(x));
      for (const sd of ss) if (!sideOff(sd.id)) sd.set.forEach(x => keep.add(x));
    }
    for (const id in P()) if (!keep.has(id)) off.add(id);
    // the selected person, whoever they married and their children always stay
    const must = new Set([focus]);
    Tree.partnersOf(P(), F(), focus).forEach(x => { if (x.id) must.add(x.id); Tree.kidsOf(P(), x.fid).forEach(k => must.add(k)); });
    must.forEach(k => off.delete(k));
  }
  hideCache = { k: key, v: off }; return off;
}
function sideBtns() {
  const el = $('sides'), ss = sideSets();
  el.innerHTML = ss.length === 2 ? ss.map(sd => `<button data-side="${esc(sd.id)}" aria-pressed="${!sideOff(sd.id)}" title="${sd.set.size} people">${esc(sd.name)}'s side</button>`).join('') : '';
}
function visible(v = view) {
  const off = hiddenSide(), cut = o => off.size ? Object.fromEntries(Object.entries(o).filter(([i]) => !off.has(i))) : o;
  if (v === 'all') return cut(P());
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
    up.forEach((g, i) => { if (g <= (v === 'wide' ? 5 : 3)) { stack.push(i); down(); } });
  }
  Tree.partnersOf(P(), F(), focus).forEach(x => { add(x.id); Tree.kidsOf(P(), x.fid).forEach(add); });
  return cut(Object.fromEntries(Object.entries(P()).filter(([i]) => keep.has(i))));
}
// The heading names the two strongest surname lines of whoever relations are shown from, so it
// reads as that person's tree. Shares are tied often -- Nicholas has six lines at an eighth each
// -- so a tie goes to the surname more of the tree carries, which puts the larger family first.
// The browser tab and the page's own title are left alone, or links would stop making sense.
// Shares tie often -- Nicholas has six lines at an eighth each -- so a tie goes to the surname
// whose nearest ancestor is closest: his mother was born a Weber, his grandmother a Ramsey, so
// Weber comes first. Breaking the tie on how many people carry the name was wrong, because
// importing six thousand Ramseys then renamed his tree.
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
  const mix = Object.entries(Tree.weave(P(), F(), focus)).filter(([n, v]) => n && v > .001)
    .sort((a, b) => b[1] - a[1] || surnameNear(a[0]) - surnameNear(b[0]));
  const two = mix.slice(0, 2).map(x => x[0]);
  return two.length ? two.join(' ') + ' family tree' : '';
}
function headline() {
  const h = document.querySelector('h1'); if (!h) return;
  const n = treeName(); if (!n) return;
  h.textContent = n;
  h.title = `Named for the two strongest surname lines of ${P()[focus].name}`;
}

// ---------- generations
const ROW = () => Tree.H + Tree.RG, ROWY = i => Tree.PAD + i * ROW();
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
  const rowOf = id => Math.round((L.pos[id].y - Tree.PAD) / ROW()), here = rowOf(anchor);
  const born = Array.from({ length: L.rows }, () => []);
  for (const id in L.pos) { const y = Tree.year(P()[id].born); if (y) born[rowOf(id)].push(y); }
  const first = P()[anchor].name.split(' ')[0];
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
    let when = '', also = '', name = genName(here - i, first), off = false;
    if (m.length) {
      const lo = m[0], hi = m[m.length - 1];
      when = hi - lo > 25 ? `born ${dec(lo)}s to ${dec(hi)}s` : `born about ${dec(m[m.length >> 1])}s`;
      if (b.length > m.length) {
        const blo = b[Math.floor(b.length * .1)], bhi = b[Math.floor(b.length * .9)];
        if (dec(blo) !== dec(lo) || dec(bhi) !== dec(hi)) also = `others here born ${dec(blo)}s to ${dec(bhi)}s`;
      }
    } else if (b.length) {
      // nobody of this line is dated at this depth, so the row can only speak for itself
      off = true;
      const lo = b[Math.floor(b.length * .1)], hi = b[Math.floor(b.length * .9)];
      name = hi - lo > 45 ? `Born ${dec(lo)}s to ${dec(hi)}s` : `Born about ${dec(b[b.length >> 1])}s`;
    }
    return `<b data-y="${ROWY(i) + Tree.H / 2}" role="button" tabindex="0" title="Go to this generation"><em>${esc(name)}</em><i>${k.toLocaleString()} ${k === 1 ? 'person' : 'people'}</i>${when ? `<u>${when}</u>` : ''}${also ? `<u class="aside">${esc(also)}</u>` : ''}${off ? `<u class="aside">${esc(genName(here - i, first).replace(/'? generation$/, ''))} by the chart</u>` : ''}</b>`;
  }).join('');
  placeGens();
}
$('gens').onclick = e => {
  const b = e.target.closest('b'); if (!b || !L) return;
  const st = $('stage'); st.scrollTo({ top: (+b.dataset.y - Tree.H) * zoom - st.clientHeight / 2 + $('size').offsetTop, behavior: 'smooth' });
};
function placeGens() {
  const el = $('gens'), st = $('stage'); if (!el.firstChild) return;
  el.classList.toggle('tight', ROW() * zoom < 34);
  el.classList.toggle('off', store.get('gens') === 'off');
  // the rail is beside the chart, not over it, so rows are placed against the stage's own scroll
  const off = $('size').offsetTop - st.scrollTop;
  for (const b of el.children) b.style.top = (+b.dataset.y * zoom + off) + 'px';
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
function structSig() { return `${Object.keys(P()).length}|${view}|${focus}|${[...hiddenSide()].sort().join(',')}|${onlyLine ? (upOnly ? 'up' : 'only') + sel : ''}`; }
const overlaps = (b, r) => b[0] < r[2] && b[2] > r[0] && b[1] < r[3] && b[3] > r[1];

// the rectangle of the chart now on screen, in chart units, with a margin either side so that
// a small scroll does not need a repaint
function seenRect() {
  const st = $('stage'), sz = $('size'), w = st.clientWidth / zoom, h = st.clientHeight / zoom;
  const x = (st.scrollLeft - sz.offsetLeft) / zoom, y = (st.scrollTop - sz.offsetTop) / zoom;
  const m = Math.max(420, w * .55, h * .55);
  return [x - m, y - m, x + w + m, y + h + m];
}

// how far each family's threads reach, so the ones off screen can be skipped
function boxes() {
  const b = {};
  for (const fid in L.join) {
    const j = L.join[fid], f = F()[fid]; if (!j || !f) continue;
    let x0 = j.x, y0 = j.y, x1 = j.x, y1 = j.y;
    const eat = id => { const q = L.pos[id]; if (!q) return; if (q.x - 88 < x0) x0 = q.x - 88; if (q.x + 88 > x1) x1 = q.x + 88; if (q.y < y0) y0 = q.y; if (q.y + Tree.H > y1) y1 = q.y + Tree.H; };
    eat(f.a); eat(f.b); for (const k of (L.kids[fid] || [])) eat(k);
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
let follow = false, onlyLine = false, upOnly = false;
function lineage(id, upOnly) {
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
  const key = [layoutSig, detail, sel, follow, hits.size, ...r.map(v => Math.round(v / grid))].join('|');
  if (!force && key === painted) return;
  painted = key;

  const tracking = follow && sel && P()[sel];
  const line = tracking ? lineage(sel) : null;
  const path = !tracking && sel && sel !== focus && P()[sel] ? rel(sel).path : [];
  const lit = tracking ? line.who : new Set(path);
  const litFam = tracking ? line.fam : litFamilies(path);
  const dim = tracking ? true : path.length > 0;
  let s = Array.from({ length: L.rows }, (_, i) => i % 2 ? `<rect x="0" y="${ROWY(i) - Tree.RG / 2}" width="${L.w}" height="${ROW()}" fill="#ffffff0d"/>` : '').join('');
  let labels = '';

  for (const fid in famBox) {
    if (!overlaps(famBox[fid], r)) continue;
    const f = F()[fid], j = L.join[fid], a = VP[f.a], b = VP[f.b];
    const on = !dim || litFam.has(fid);
    if (a && b) {
      const [l, rt] = [L.pos[f.a], L.pos[f.b]].sort((m, n) => m.x - n.x), y = l.y + Tree.H / 2, o = on ? 1 : .3;
      // Husband and wife are not always the same number of generations from the starting
      // person, so 95 marriages joined two people standing in different rows. The line was
      // drawn flat at the left one's height and simply stopped in mid-air beside the other --
      // Janet Rachel Reich's marriage ran 7,799 pixels across the chart to nothing. A marriage
      // between rows is now drawn as an elbow that lands on both cards.
      const y2 = rt.y + Tree.H / 2, step = Math.abs(y2 - y) > 1;
      if (step) {
        const mx = (l.x + rt.x) / 2, mid = (y + y2) / 2;
        const d = `M${l.x + 88} ${y}H${mx}V${y2}H${rt.x - 88}`;
        s += f.status === 'divorced'
          ? `<path opacity="${o}" d="${d}" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="13 9" stroke-linecap="round"/>`
          : `<path opacity="${o}" d="${d}" fill="none" stroke="#fff" stroke-width="3"/>`;
        if (detail && (f.status === 'divorced' || f.status === 'married')) labels += `<em style="left:${mx}px;top:${mid - 7}px">${f.status}</em>`;
      } else {
        s += f.status === 'divorced' ? `<g opacity="${o}" stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M${l.x + 88} ${y}H${j.x - 9}M${j.x + 9} ${y}H${rt.x - 88}"/></g>` : `<path opacity="${o}" d="M${l.x + 88} ${y}H${rt.x - 88}" stroke="#fff" stroke-width="3"/>`;
        if (detail && (f.status === 'divorced' || f.status === 'married')) labels += `<em style="left:${j.x}px;top:${y - 7}px">${f.status}</em>`;
      }
    }
    const noTop = !a && !b, kids = L.kids[fid] || [];
    for (const k of kids) {
      const c = L.pos[k]; if (!c) continue;
      const alight = !dim || (lit.has(k) && litFam.has(fid)), t = c.y, x0 = j.x, y0 = j.y;
      const m = (t + (a || b ? L.pos[a ? f.a : f.b].y + Tree.H : y0)) / 2;
      const strand = (dx, col) => `<path d="M${x0 + dx} ${y0}V${m - 40}C${x0 + dx} ${m + 14} ${c.x + dx} ${m - 14} ${c.x + dx} ${t - 14}V${t}" fill="none" stroke="${col}" stroke-width="${noTop ? 7 : 5}" opacity="${alight ? 1 : .25}"/>`;
      s += noTop ? strand(-3, NOTOP) + strand(3, NOTOP) : strand(-3, dye((a || b)?.birthSurname)) + strand(3, dye((b || a)?.birthSurname));
    }
    if (noTop && kids.length > 1) {
      const on2 = !dim || kids.some(k => lit.has(k) && litFam.has(fid));
      s += `<circle cx="${j.x}" cy="${j.y}" r="9" fill="${NOTOP}" opacity="${on2 ? 1 : .25}"/>`;
      if (detail) labels += `<em class="joined" style="left:${j.x}px;top:${j.y - 19}px">parents not known yet</em>`;
    }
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
      const mark = np || p.notes ? `<u class="have"${p.notes ? ' data-story="1"' : ''}>${np ? `<s></s>${np}` : '<s class="only"></s>'}</u>` : '';
      // Nicholas asked for the famous ones to be starred. A hollow star means the record is
      // only a user-entered tree, so the claim is not proven.
      const star = p.fame ? `<u class="fame${/NOT PROVEN/.test(p.fame) ? ' iffy' : ''}" title="${esc(p.fame.slice(0, 120))}">\u2605</u>` : '';
      // a card that says a woman bore a child at nine should not read as plain fact
      const flag = p.doubt ? `<u class="flag" title="${esc(p.doubt.slice(0, 140))}">!</u>`
        : p.maybesame ? `<u class="flag" title="${esc(p.maybesame.slice(0, 140))}">?</u>` : '';
      cards += `<button class="card${okPic(im) ? ' pic' : ''}${id === sel ? ' on' : ''}${hits.has(id) ? ' hit' : ''}${dim && !lit.has(id) ? ' dim' : ''}" data-id="${esc(id)}" style="left:${q.x - 88}px;top:${q.y}px"><i style='background-image:${swatch(Tree.weave(P(), F(), id))}'></i>${okPic(im) ? `<img src="${im.src}" alt="">` : ''}${mark}${star}${flag}<b>${esc(p.name)}</b><span>${esc(relText(id))}</span><span>${esc(dates(p))}</span><span>${p.birthplace ? esc(town(p.birthplace)) : ''}</span></button>`;
    }
  } else {
    // Too small to read. One cheap mark per person inside the SVG that is already being parsed,
    // instead of 8,600 buttons the browser would have to lay out.
    for (const id in L.pos) {
      const q = L.pos[id]; if (q.x + 88 < r[0] || q.x - 88 > r[2] || q.y + Tree.H < r[1] || q.y > r[3]) continue;
      const p = P()[id]; if (!p) continue; shown++;
      const o = hits.has(id) ? 1 : dim && !lit.has(id) ? .3 : .92;
      s += `<rect class="mark" data-id="${esc(id)}" x="${q.x - 88}" y="${q.y}" width="176" height="${Tree.H}" rx="5" fill="${hits.has(id) ? '#ffc93c' : dye(p.birthSurname)}" opacity="${o}"/>`;
    }
    if (sel && L.pos[sel]) s += `<rect x="${L.pos[sel].x - 92}" y="${L.pos[sel].y - 4}" width="184" height="${Tree.H + 8}" rx="7" fill="none" stroke="#ffc93c" stroke-width="5"/>`;
  }

  const had = document.activeElement?.closest?.('.card')?.dataset.id;
  $('world').innerHTML = `<svg width="${L.w}" height="${L.h}" aria-hidden="${detail}">${s}</svg>${labels}${cards}`;
  $('world').classList.toggle('mapmode', !detail);
  const far = $('far');
  far.hidden = detail;
  if (!detail) far.innerHTML = `<b>${shown.toLocaleString()}</b> people, too small to read \u2014 pinch or press <b>+</b> to see names`;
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
  if (!P()[focus]) focus = [store.get('focus'), D.meta.tree?.home, ids[0]].find(x => P()[x]);
  if (sel && !P()[sel]) sel = null;
  if (view !== 'all' && sel && !(sel in visible())) { view = 'all'; $('view').value = view; }
  if (!linkRead) linkRead = readLink();

  // the records themselves are replaced wholesale whenever the store sends an update, so a kept
  // layout is only good while the very same people and families are in hand
  if (LAYOUTS.p !== P() || LAYOUTS.f !== F()) { LAYOUTS.clear(); LAYOUTS.p = P(); LAYOUTS.f = F(); }
  const sig = structSig();
  if (sig !== layoutSig || !L) {
    layoutSig = sig;
    // Working out where everyone stands is the one slow thing the page does, and switching the
    // view back to one already seen used to do all of it again. Hold the last few by their
    // signature, so going from this line to everyone and back is instant.
    const hit = LAYOUTS.get(sig);
    if (hit) { ({ L, VP, famBox } = hit); }
    else {
      VP = visible();
      if (onlyLine && sel && VP[sel]) {
        // narrow the chart to this one line, so it can be read without scrolling past everyone else
        const keep = lineage(sel, upOnly).who; const cut = {};
        for (const i of keep) if (VP[i]) cut[i] = VP[i];
        if (Object.keys(cut).length > 1) VP = cut;
      }
      L = Tree.layout(VP, F(), focus); famBox = boxes();
      LAYOUTS.set(sig, { L, VP, famBox });
      // three is enough to cover this line, those nearby and everyone, and keeps the phone's
      // memory in hand: each one holds a place for every person on the chart
      for (const k of LAYOUTS.keys()) { if (LAYOUTS.size <= 3) break; LAYOUTS.delete(k); }
    }
  }
  if (sel && !VP[sel]) sel = null;

  setZoom(zoom);
  if (!opened) { opened = true; if (!sel && matchMedia('(min-width:1000px)').matches) sel = focus; fit(); }
  paint(true);
  writeLink(); gens(); miniPaint(); tightRail(); headline(); sideBtns();
  $('genbtn').setAttribute('aria-pressed', String(store.get('gens') !== 'off'));
  panel(); lists();
}
const card = id => [...document.querySelectorAll('.card')].find(c => c.dataset.id === id);
function setZoom(z, cx, cy) {
  const st = $('stage'), old = zoom; z = Math.min(1.6, Math.max(.02, z)); cx ??= st.clientWidth / 2; cy ??= st.clientHeight / 2;
  const wx = (st.scrollLeft + cx - $('size').offsetLeft) / old, wy = (st.scrollTop + cy - $('size').offsetTop) / old; zoom = z;
  $('size').style.width = L.w * z + 'px'; $('size').style.height = L.h * z + 'px'; $('size').style.marginTop = Math.max(0, (st.clientHeight - L.h * z) / 2) + 'px'; $('world').style.transform = `scale(${z})`;
  if (old !== z) { st.scrollLeft = wx * z - cx + $('size').offsetLeft; st.scrollTop = wy * z - cy + $('size').offsetTop; }
  placeGens(); tightRail(); if (old !== z) repaint();
}
function fit(all) {
  if (!L) return; const st = $('stage'), whole = Math.min(st.clientWidth / L.w, st.clientHeight / L.h, 1.15);
  // A .72 floor keeps cards readable on a desktop, but on a phone the stage is ~300px wide,
  // so .72 shows barely two cards and the chart reads as fragments. Drop the floor on narrow screens.
  const floor = st.clientWidth < 560 ? .52 : .72;
  lastFit = true; fitAll = !!all; setZoom(all ? whole : Math.max(whole, floor)); if (!all) center(sel || focus);
}
function center(id, again) { const q = L?.pos[id], st = $('stage'); if (!q) return;
  const sheet = sel && getComputedStyle($('panel')).position === 'fixed';
  // The page used to be scrolled until the chart met the top of the screen, which pushed the
  // header off and, on a phone, left it sitting under the clock. The header stays put now, so
  // go back to the top of the page instead.
  if (sheet) scrollTo(0, 0);
  const box = st.getBoundingClientRect();
  // the strip of chart actually in view: under whatever of the header is pinned there, and above
  // the card if one is open. Measuring it properly is what stops a person being centred behind
  // the header or behind their own card.
  const top = Math.max(box.top, $('top').getBoundingClientRect().bottom);
  // Measuring the open card's box gives the wrong answer while the browser is still laying its
  // contents out, which put the chosen person behind their own card. The height the card is
  // allowed is known from the stylesheet, and a card is nearly always longer than that, so take
  // the smaller of the two instead of whatever the box happens to say this instant.
  let bot = box.bottom;
  if (sheet) { const pn = $('panel'), mh = parseFloat(getComputedStyle(pn).maxHeight) || 0;
    bot = Math.min(box.bottom, innerHeight - Math.min(pn.scrollHeight || mh, mh)); }
  const h = Math.max(140, bot - top);
  st.scrollTo({ left: q.x * zoom - st.clientWidth / 2 + $('size').offsetLeft,
    top: (q.y + Tree.H / 2) * zoom - h * (sheet ? .5 : .62) - (top - box.top) + $('size').offsetTop, behavior: 'auto' });
  // the card's height is only final once the browser has laid it out, and until then the strip
  // of chart above it measures wrong, so take the measurement again on the next frame
  if (sheet && !again) requestAnimationFrame(() => center(id, true)); }
function pick(id, move) {
  sel = id;
  if (!VP[id]) { view = 'all'; $('view').value = view; }
  // Choosing someone changes which cards are lit, not where anyone stands. Rebuild the layout
  // only when the structure itself changed; otherwise move to the person and repaint what is
  // on screen, which is a few hundred cards rather than every one of them.
  const rebuilt = structSig() !== layoutSig;
  if (rebuilt) draw();
  $('panel').scrollTop = 0;
  if (move) { if (zoom < .6) setZoom(.8); center(id); }
  if (!rebuilt) { paint(true); panel(); writeLink(); }
}

// ---------- how two people next to each other on a path are related
function stepName(a, b) {
  const pa = P()[a], pb = P()[b];
  if (Tree.parentsOf(P(), F(), a).includes(b)) return pb.sex === 'f' ? 'mother' : pb.sex === 'm' ? 'father' : 'parent';
  if (Tree.parentsOf(P(), F(), b).includes(a)) return pb.sex === 'f' ? 'daughter' : pb.sex === 'm' ? 'son' : 'child';
  const mate = Tree.partnersOf(P(), F(), a).find(x => x.id === b);
  if (mate) return mate.f.status === 'divorced' ? 'former spouse' : pb.sex === 'f' ? 'wife' : pb.sex === 'm' ? 'husband' : 'partner';
  if (pa.parents && pa.parents === pb.parents) return pb.sex === 'f' ? 'sister' : pb.sex === 'm' ? 'brother' : 'sibling';
  return 'relative';
}
function pathHtml(path) {
  if (path.length < 3) return '';
  const steps = path.slice(1).map((id, i) => `<li><small>${esc(stepName(path[i], id))}</small><button data-go="${esc(id)}">${esc(P()[id].name)}</button></li>`).join('');
  return `<div class="path"><small>How you are connected, step by step</small><ol><li><button data-go="${esc(path[0])}">${esc(P()[path[0]].name)}</button></li>${steps}</ol></div>`;
}

// ---------- panel
function panel() {
  const el = $('panel'), p = P()[sel]; el.hidden = !p; $('main').classList.toggle('solo', !p); if (!p) return;
  const link = id => `<button data-go="${esc(id)}">${esc(P()[id].name)}</button>`;
  const ps = Tree.parentsOf(P(), F(), sel), pr = Tree.partnersOf(P(), F(), sel), sib = p.parents ? Tree.kidsOf(P(), p.parents).filter(x => x !== sel) : [];
  const row = (k, v) => `<dt>${k}</dt><dd>${v ? esc(v) : '<span class="blank">not known yet</span>'}</dd>`;
  const src = esc(p.sources).replace(/https:\/\/[^\s<&]+/g, u => `<a href="${u}">${u}</a>`);
  const path = sel !== focus ? rel(sel).path : [], pics = (p.pics || []).filter(okPic).sort((a, b) => (PICRANK[a.kind] ?? 1) - (PICRANK[b.kind] ?? 1) || !!b.face - !!a.face), top = pics.find(x => x.face || x.kind === 'face'); if (top) pics.shift();
  const nk = pr.reduce((n, x) => n + Tree.kidsOf(P(), x.fid).length, 0), pos = p.parents ? Tree.kidsOf(P(), p.parents) : [], born = pos.every(x => Tree.year(P()[x].born));
  const facts = [pos.length > 1 && (born ? `Child ${pos.indexOf(sel) + 1} of ${pos.length} in this tree` : `One of ${pos.length} children in this tree`), nk && `${nk} ${nk === 1 ? 'child' : 'children'}`].filter(Boolean).join(' · ');
  const mix = Object.entries(Tree.weave(P(), F(), sel)).sort((a, b) => b[1] - a[1]);
  const UNTRACED = 'Not traced yet';
  const land = Object.entries(Tree.heritage(P(), F(), sel)).sort((a, b) => (a[0] === UNTRACED) - (b[0] === UNTRACED) || b[1] - a[1]).filter(([, v]) => v >= .0005);
  if (lastCard !== sel) { el.classList.remove('tall'); lastCard = sel; }
  el.innerHTML = `<div class="grab" aria-hidden="true"></div><div class="sw" style='background-image:${swatch(Tree.weave(P(), F(), sel), 5)}'></div><button id="shut" aria-label="Close">×</button>
  ${top ? `<img class="face" src="${top.src}" alt="${esc(p.name)}">` : ''}<h2>${esc(p.name)}</h2><p class="rel">${sel === focus ? 'Relations are shown from here' : esc(relPhrase(sel))}</p>
  <div class="mix">${mix.map(([n, v]) => `<span style="--c:${dye(n)}">${n ? esc(n) : 'Unknown surname'} ${frac(v)}</span>`).join('')}</div>
  <div class="lands"><small>Where the lines go back to</small><p>${land.map(([n, v]) => `<span>${esc(n)} <b>${pc(v)}</b></span>`).join('')}</p>${land.some(([n]) => n === 'Alsace (France)') ? '<small class="aside">The Alsace villages are on the German border and their families were German-speaking.</small>' : ''}</div>
  <dl>${row('Birth surname', p.birthSurname)}${row('Born', [p.born, p.birthplace].filter(Boolean).join('\n'))}${p.died || p.deathplace ? row('Died', [p.died + (age(p.born, p.died) !== null ? ` (aged ${age(p.born, p.died)})` : ''), p.deathplace].filter(Boolean).join('\n')) : ''}${p.buried ? row('Buried', p.buried) : ''}${p.work ? row('Work', p.work) : ''}</dl>${p.doubt ? `<div class="doubtline"><b>These dates do not add up</b>${esc(p.doubt)}</div>` : ''}
${p.maybesame ? `<div class="doubtline"><b>This may be the same person as another on the tree</b>${esc(p.maybesame)}</div>` : ''}
${p.fame ? `<div class="fameline${/NOT PROVEN/.test(p.fame) ? ' iffy' : ''}"><b>\u2605 ${/NOT PROVEN/.test(p.fame) ? 'A name from history, not proven' : 'A name from history'}</b>${esc(p.fame.replace(' NOT PROVEN: this person is reached only through a user-entered tree.', ''))}${/NOT PROVEN/.test(p.fame) ? '<em>Reached only through a user-entered tree, so treat it as a lead.</em>' : ''}</div>` : ''}${p.notes ? `<div class="story">${esc(p.notes)}</div>` : ''}${pics.map(x => `<figure class="k-${esc(x.kind || '')}"><img src="${x.src}" alt="${esc(x.cap || p.name)}" loading="lazy"><figcaption>${esc(x.cap || '')}</figcaption></figure>`).join('')}
  ${pedigreeHtml(sel)}
  ${pathHtml(path)}
  <div style="margin-top:12px">${facts ? `<p class="facts">${facts}</p>` : ''}${ps.length ? `<div class="kin"><small>Parents</small>${ps.map(link).join('')}</div>` : ''}
  ${pr.map(x => { const k = Tree.kidsOf(P(), x.fid), other = P()[x.id]; return `<div class="kin"><small>${other ? (x.f.status === 'divorced' ? 'Divorced from' : x.f.status === 'married' ? 'Married to' : 'Partner') : 'Children'}${x.f.date || x.f.place ? ` (married ${esc([x.f.date, x.f.place].filter(Boolean).join(', '))})` : ''}</small>${other ? link(x.id) : ''}${k.length ? `${other ? '<small>Children</small>' : ''}${k.map(link).join('')}` : ''}</div>`; }).join('')}
  ${sib.length ? `<div class="kin"><small>Siblings</small>${sib.map(link).join('')}</div>` : ''}${p.sources ? `<div class="kin src"><small>Sources (${p.sources.split('\n').filter(x => x.trim()).length})</small>${/public tree|anyone may edit|treated as a lead/i.test(p.sources) ? '<p class="warn">Part of this rests on a public tree that anyone can edit, not on a record.</p>' : ''}${src}</div>` : ''}</div>
  <div class="acts"><button class="go${follow ? ' on' : ''}" data-do="follow">${follow ? 'Stop following this line' : 'Follow this line'}</button>${follow ? `<button class="go${onlyLine && !upOnly ? ' on' : ''}" data-do="only">${onlyLine && !upOnly ? 'Put everyone back' : 'Show only this line'}</button><button class="go${onlyLine && upOnly ? ' on' : ''}" data-do="up">${onlyLine && upOnly ? 'Put everyone back' : 'Only who they came from'}</button>` : ''}${sel !== focus ? '<button data-do="focus">Show relations from here</button>' : ''}<button data-do="copy">Copy link to this person</button></div>`;
}
const pc = v => v >= .9995 ? '100%' : (Math.round(v * 1000) / 10) + '%';
const frac = v => ({ 1: 'only', .5: '½', .25: '¼', .75: '¾', .125: '⅛', .375: '⅜', .625: '⅝', .875: '⅞' })[v] || Math.round(v * 1000) / 10 + '%';

// ---------- lists under the tree
function missing(p) { return [!p.born && 'birth year', !p.birthplace && 'birthplace', !p.birthSurname && 'birth surname', !Tree.parentsOf(P(), F(), Object.keys(P()).find(k => P()[k] === p)).length && 'parents'].filter(Boolean); }
let listSig = '';
function lists() {
  const ids = Object.keys(P()), n = ids.length;
  const old = Math.min(...ids.map(i => Tree.year(P()[i].born) || 9999)), on = Object.keys(VP).length;
  $('count').textContent = `${n.toLocaleString()} ${n === 1 ? 'person' : 'people'}${on < n ? `, ${on.toLocaleString()} shown` : ` across ${L.rows} generation${L.rows === 1 ? '' : 's'}`}${old < 9999 ? `, back to ${old}` : ''}`;

  wirePickers();
  if (document.activeElement !== $('focusq')) $('focusq').value = P()[focus] ? P()[focus].name : '';

  // The counts beside each view are the only whole-tree sums left here, and they are worth
  // keeping: they tell you what you are about to ask the browser to draw.
  const sig = `${n}|${focus}|${hiddenSide().size}`;
  if (listSig !== sig) {
    listSig = sig;
    for (const o of $('view').options) { const k = Object.keys(visible(o.value)).length; o.textContent = `${o.dataset.t ??= o.textContent} (${k.toLocaleString()})`; }
  }
  $('view').value = view;
  if (!$('names').firstChild) $('names').innerHTML = Object.values(D.names).sort((a, b) => a.order - b.order).map(x => `<div><i style='background-image:${swatch({ [x.name]: 1 }, 10)}'></i><h3>${esc(x.name)}</h3><strong>${esc(x.means)}</strong><p>${esc(x.text)}${/^https:\/\//.test(x.link) ? ` <a href="${esc(x.link)}">Source</a>` : ''}</p></div>`).join('');
}
function side() {}

// ---------- shareable links
// The address carries who is selected, whose relations are shown, the view and which sides are open,
// so a link opens the page exactly as the sender left it.
let linkRead = false;
// Records arrive in several documents, so a person named in the link may not be loaded on the first draw.
// Returns true once there is nothing left to wait for.
function readLink() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (![...h].length) return true;
  const f = h.get('f'), p = h.get('p'), v = h.get('v');
  if (P()[f]) focus = f;
  if (P()[p]) sel = p;
  if (['all', 'wide', 'near', 'line'].includes(v)) view = v;
  if (h.has('off')) {
    const off = new Set(h.get('off').split(',').filter(Boolean));
    for (const sd of sideSets()) store.set('side:' + sd.id, off.has(sd.id) ? 'off' : 'on');
  }
  return (!p || !!P()[p]) && (!f || !!P()[f]);
}
function linkFor(id) {
  const h = new URLSearchParams();
  if (id) h.set('p', id);
  if (focus) h.set('f', focus);
  if (view !== 'all') h.set('v', view);
  const off = sideSets().filter(sd => sideOff(sd.id)).map(sd => sd.id);
  if (sideSets().length === 2) h.set('off', off.join(''));
  return location.origin + location.pathname + '#' + h;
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
  const h = new URLSearchParams(location.hash.slice(1)), p = h.get('p'), f = h.get('f'), v = h.get('v');
  lastHref = location.href;
  if (f && P()[f]) focus = f;
  if (['all', 'wide', 'near', 'line'].includes(v)) view = v;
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
  const ev = (t, d, p) => { if (d || p) { o.push('1 ' + t); d && o.push('2 DATE ' + flat(d)); p && o.push('2 PLAC ' + flat(p)); } };
  for (const [k, p] of Object.entries(P())) {
    const s = p.birthSurname || '', last = p.name.split(' ').at(-1), given = p.name.endsWith(' ' + s) && s ? p.name.slice(0, -s.length - 1) : p.name.split(' ').slice(0, -1).join(' ') || p.name;
    o.push(`0 ${pid[k]} INDI`, `1 NAME ${flat(given)} /${flat(s)}/`); if (last !== s && last !== given) o.push(`1 NAME ${flat(given)} /${flat(last)}/`, '2 TYPE married');
    o.push('1 SEX ' + (p.sex ? p.sex.toUpperCase() : 'U')); ev('BIRT', p.born, p.birthplace); ev('DEAT', p.died, p.deathplace); ev('BURI', '', p.buried); if (p.work) o.push('1 OCCU ' + flat(p.work)); long('NOTE', p.notes); if (p.sources) long('NOTE', 'Sources: ' + p.sources);
    if (fid[p.parents]) o.push('1 FAMC ' + fid[p.parents]); Tree.partnersOf(P(), F(), k).forEach(x => o.push('1 FAMS ' + fid[x.fid]));
  }
  for (const [k, f] of Object.entries(F())) {
    let [h, w] = [f.a, f.b]; if (P()[h]?.sex === 'f' || P()[w]?.sex === 'm') [h, w] = [w, h];
    o.push(`0 ${fid[k]} FAM`); pid[h] && o.push('1 HUSB ' + pid[h]); pid[w] && o.push('1 WIFE ' + pid[w]); Tree.kidsOf(P(), k).forEach(c => o.push('1 CHIL ' + pid[c]));
    if (f.date || f.place) ev('MARR', f.date, f.place); else if (f.status === 'married' || f.status === 'divorced') o.push('1 MARR Y'); if (f.status === 'divorced') o.push('1 DIV Y');
  }
  return o.concat('0 TRLR').join('\n') + '\n';
}
$('copyged').onclick = async () => { if (!P()) return; try { await navigator.clipboard.writeText(gedcom()); toast('GEDCOM copied'); } catch { toast('Copying was blocked here.'); } };

// ---------- events
document.addEventListener('click', e => {
  const mk = e.target.closest?.('rect.mark');
  if (mk && !moved) { pick(mk.dataset.id, true); return; }
  const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
  if (d.id && !moved) pick(d.id, matchMedia('(max-width:999px)').matches); else if (d.go) pick(d.go, true);
  else if (d.do === 'follow') {
    follow = !follow;
    if (!follow && onlyLine) { onlyLine = false; lastFit = true; draw(); fit(true); }
    if (follow) { const n = lineage(sel).who.size; toast(`Following ${P()[sel].name.split(' ')[0]}'s line \u2014 ${n.toLocaleString()} ${n === 1 ? 'person' : 'people'}. Everyone else is faded.`); }
    paint(true); panel();
  }
  else if (d.do === 'only' || d.do === 'up') {
    const wantUpOnly = d.do === 'up';
    // pressing the other of the two swaps straight to it rather than putting everyone back first
    onlyLine = !(onlyLine && upOnly === wantUpOnly);
    upOnly = onlyLine && wantUpOnly;
    lastFit = true; draw(); fit(true);
    if (onlyLine && zoom < .5) { setZoom(.62); center(sel); }
    if (onlyLine) { const n = Object.keys(VP).length; toast(`${n.toLocaleString()} ${n === 1 ? 'person' : 'people'} on the chart \u2014 ${upOnly ? 'who ' + P()[sel].name.split(' ')[0] + ' came from' : P()[sel].name.split(' ')[0] + "'s line"}. Press \u201cPut everyone back\u201d to return.`); }
  }
  else if (d.do === 'focus') { focus = sel; store.set('focus', focus); draw(); }
  else if (d.do === 'copy') copyLink();
  // closing the card keeps the line lit, so the chart can be read without the panel over it
  else if (t.id === 'shut') { if (follow) { $('panel').hidden = true; $('main').classList.add('solo'); } else { sel = null; draw(); } }
});
document.addEventListener('change', e => { const k = e.target.dataset?.q; if (k) save([['questions', k, { ...D.questions[k], done: e.target.checked }]], e.target.checked ? 'Marked as answered' : 'Marked as open'); });
// ---------- the strip across the top: the whole chart at a glance
// Everyone cannot be made to fit; the widest generation holds 2,447 people and 2,447 cards is
// most of the chart's width on its own. What can be done is to show the whole of it at once --
// where people stand, where the empty stretches are, which part you are looking at, and where
// the person you picked is -- and let you go straight there.
let miniShot = null, miniFor = '';
function miniBuild() {
  const cv = $('mini'); if (!L || !cv.clientWidth) return;
  const w = cv.clientWidth | 0, dpr = Math.min(2, devicePixelRatio || 1), h = cv.clientHeight | 0;
  const key = `${layoutSig}|${w}|${h}`; if (key === miniFor && miniShot) return;
  miniFor = key;
  cv.width = w * dpr; cv.height = h * dpr;
  const bins = new Float64Array(w);
  for (const id in L.pos) { const k = L.pos[id].x / L.w * w | 0; if (k >= 0 && k < w) bins[k]++; }
  let top = 0; for (let i = 0; i < w; i++) if (bins[i] > top) top = bins[i];
  const off = document.createElement('canvas'); off.width = w * dpr; off.height = h * dpr;
  const g = off.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#1d0b19'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < w; i++) {
    if (!bins[i]) continue;
    // a column with one person in it still has to be visible, so the scale is a square root
    const v = Math.sqrt(bins[i] / top), bh = Math.max(2, v * (h - 4));
    g.fillStyle = `rgba(255,201,60,${(.35 + v * .65).toFixed(3)})`;
    g.fillRect(i, h - 2 - bh, 1, bh);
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
  if (follow && sel) { g.fillStyle = '#4ad6a8';
    for (const id of lineage(sel, upOnly).who) if (L.pos[id]) g.fillRect(at(L.pos[id].x) - .5, 0, 1.5, h); }
  if (sel && L.pos[sel]) { g.fillStyle = '#ff5d8f'; g.fillRect(at(L.pos[sel].x) - 1.5, 0, 3, h); }
  const x0 = at((st.scrollLeft - sz.offsetLeft) / zoom), x1 = at((st.scrollLeft - sz.offsetLeft + st.clientWidth) / zoom);
  g.fillStyle = '#ffffff26'; g.fillRect(x0, 0, Math.max(2, x1 - x0), h);
  g.strokeStyle = '#fff'; g.lineWidth = 1.5;
  g.strokeRect(x0 + .75, .75, Math.max(2, x1 - x0) - 1.5, h - 1.5);
}
{ const cv = $('mini'); let dragging = false;
  const go = e => { if (!L) return; const b = cv.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width));
    const st = $('stage');
    st.scrollLeft = f * L.w * zoom - st.clientWidth / 2 + $('size').offsetLeft; miniPaint(); };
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
  el.addEventListener('pointerdown', e => { if (!e.target.closest('.grab')) return; sy = e.clientY; moved = false; });
  addEventListener('pointermove', e => { if (sy != null && Math.abs(e.clientY - sy) > 8) moved = true; });
  addEventListener('pointerup', e => { if (sy == null) return; const d = e.clientY - sy; sy = null;
    if (d > 60) { el.classList.remove('tall'); sel = null; draw(); }
    else if (d < -40) el.classList.add('tall');
    else if (!moved) el.classList.toggle('tall');
    if (sel) requestAnimationFrame(() => center(sel)); });
})();
$('view').onchange = e => { view = e.target.value; store.set('view', view); if (!(sel in visible())) sel = null; e.target.blur(); draw(); fit(view !== 'all'); shutTools(); };
// Searching only names wasted most of what is in here. A person carries places, years, work and
// often a long research note, so the box now looks at all of it. Name matches still rank first,
// so typing a name behaves exactly as before; typing "Wayne County" or "1869" now works too.
function hay(i) { const p = P()[i]; return (p._h ??= [p.name, p.birthSurname, p.born, p.birthplace, p.died, p.deathplace, p.buried, p.work, p.notes].filter(Boolean).join(' ').toLowerCase()); }
function nameOf(i) { const p = P()[i]; return (p._n ??= `${p.name} ${p.birthSurname || ''}`.toLowerCase()); }

// One pass, not three. The old search scanned every person to collect matches, scanned them all
// again to count the ones matched by name, and then asked, for each of 8,600 cards, whether an
// array of matches contained it. On a phone three letters took nearly fifteen seconds.
function search(q, cap = 400) {
  const named = [], other = [];
  if (!q) return { named, other, total: 0, capped: false };
  let total = 0;
  for (const i in P()) {
    if (nameOf(i).includes(q)) { total++; if (named.length < cap) named.push(i); }
    else if (hay(i).includes(q)) { total++; if (other.length < cap) other.push(i); }
  }
  return { named, other, total, capped: total > cap };
}

const whoLine = i => { const p = P()[i]; return [dates(p), p.birthplace ? town(p.birthplace) : '', relText(i)].filter(Boolean).join(' · '); };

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
      ? cur.map((i, n) => `<li role="none"><button type="button" role="option" id="${list.id}-${n}" aria-selected="false" data-pickid="${esc(i)}">${esc(P()[i].name)}<small>${esc(whoLine(i))}</small></button></li>`).join('')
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

let findTimer = 0, findPick = null, focusPick = null;
function wirePickers() {
  if (findPick) return;
  findPick = picker($('find'), $('findlist'), id => { $('find').value = P()[id].name; hits = new Set([id]); paint(true); pick(id, true); shutTools(); });
  focusPick = picker($('focusq'), $('focuslist'), id => {
    focus = id; store.set('focus', focus); $('focusq').value = P()[id].name;
    hits = new Set(); draw(); center(focus); shutTools();
  });

  $('find').addEventListener('input', e => {
    clearTimeout(findTimer);
    const q = e.target.value.trim().toLowerCase();
    findTimer = setTimeout(() => {
      if (!P()) return;
      if (!q) { hits = new Set(); $('found').textContent = ''; findPick.close(); paint(true); return; }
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
  $('focusq').addEventListener('focus', () => { if (P() && !$('focusq').value.trim()) focusPick.open(nearby()); });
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
  if (e.key === 'Escape' && sel) { const had = onlyLine; follow = onlyLine = upOnly = false; sel = null; draw(); if (had) fit(true); return; }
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
$('sides').onclick = e => { const b = e.target.closest('[data-side]'); if (!b) return;
  const k = 'side:' + b.dataset.side; store.set(k, store.get(k) === 'off' ? 'on' : 'off'); lastFit = true; draw(); fit(true); };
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

$('genbtn').onclick = e => { const off = store.get('gens') !== 'off'; store.set('gens', off ? 'off' : 'on'); e.currentTarget.setAttribute('aria-pressed', String(!off)); placeGens(); };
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
let seenW = 0; const ro = new ResizeObserver(() => { const w = st.clientWidth; if (L && lastFit && Math.abs(w - seenW) > 40) fit(fitAll); seenW = w; }); ro.observe(st);

// ---------- data
function fail(t) { if (P() && F()) toast(t); else { $('note').hidden = false; $('note').textContent = t; } }
async function start() {
  const slow = setTimeout(() => fail('The tree is taking a while to open. Check your connection, and that you are signed in to Claude.'), 10000);
  db = await window.claude?.use?.('db') ?? null;
  if (!db) { clearTimeout(slow); fail('The tree could not be opened here. Sign in to Claude to see it.'); return; }
  let q = 0; const redraw = () => { cancelAnimationFrame(q); q = requestAnimationFrame(draw); };
  // Researched records come in a few large 'archive' documents. Edits made here are saved one per record and win over them.
  const ready = new Set(), listen = (c, take) => db.collection(c).limit(1000).onSnapshot(s => {
    if (s.metadata.fromCache && s.empty && !ready.has(c)) return;
    ready.add(c); take(s.docs.map(d => [d.id, d.data()]));
    if (!ready.has('archive')) return;
    for (const k of c === 'archive' ? Object.keys(D) : [c]) if (ready.has(k)) D[k] = Object.fromEntries(Object.entries({ ...A[k], ...O[k] }).filter(([, v]) => !v.gone));
    if (P() && F()) clearTimeout(slow);
    if (c === 'questions' || c === 'log') side(); else redraw();
  }, () => { clearTimeout(slow); fail('The connection to the tree was lost. Reopen the page to carry on.'); });
  listen('archive', docs => { for (const k in D) A[k] = Object.assign({}, ...docs.map(([, v]) => v[k] || {})); });
  for (const c of Object.keys(D)) listen(c, docs => { O[c] = Object.fromEntries(docs); });
}
start();
(async () => { const dl = await window.claude?.use?.('downloads'); if (!dl) return; $('saveged').hidden = false; $('saveged').onclick = async () => { if (P()) try { await dl.save({ filename: 'family-tree-gedcom.txt', data: gedcom() }); } catch (e) { if (e?.code !== 'declined') toast('The file could not be saved here. Use Copy GEDCOM instead.'); } }; })();
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ sel }));
hot?.ready?.(d => { if (d?.sel) { const t = setInterval(() => { if (P() && F()) { clearInterval(t); sel = d.sel; draw(); } }, 200); } });
}
