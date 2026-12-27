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
const yr = s => { const y = Tree.year(s); return y ? (/\b(bef|before)\b/i.test(s) ? 'before ' : /\b(aft|after)\b/i.test(s) ? 'after ' : /\b(abt|about|c|circa|probably|or)\b/i.test(s) ? 'c. ' : '') + y : ''; };
const dates = p => { const b = yr(p.born), d = yr(p.died); return b && d ? `${b} – ${d}` : b ? `Born ${b}` : d ? `Died ${d}` : p.died ? 'Died, date not known' : 'No dates yet'; };
const town = s => { const a = String(s || '').split(',').map(x => x.trim()).filter(Boolean), b = a.filter((x, i) => !i && a.length < 3 || !/county|township/i.test(x)); return b.slice(0, 2).join(', ') || String(s || ''); };
const PICRANK = { face: 0, photo: 1, grave: 2, doc: 3, shot: 4 };
const face = p => (p.pics || []).find(x => x.face || x.kind === 'face');
const okPic = x => /^photos\/[\w.-]+$/.test(x?.src || '');
// Whole days between two full dates, as a finished number of years, or null.
function age(b, d) { const f = s => { const t = Date.parse(s); return /\b[A-Z][a-z]+\.? \d{1,2}, \d{4}\b/.test(s || '') && !/\bor\b|about/i.test(s) && !isNaN(t) ? new Date(t) : null; }; const x = f(b), y = f(d); if (!x || !y) return null; let n = y.getFullYear() - x.getFullYear(); if (y.getMonth() < x.getMonth() || (y.getMonth() === x.getMonth() && y.getDate() < x.getDate())) n--; return n >= 0 ? n : null; }
// ---------- the two sides of the family, one for each parent of the person relations are shown from
let sideCache = null;
function sideSets() {
  const key = `${focus}|${Object.keys(P()).length}|${Object.keys(F()).length}`;
  if (sideCache?.k === key) return sideCache.v;
  const ps = Tree.parentsOf(P(), F(), focus), out = [];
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
  sideCache = { k: key, v: out }; return out;
}
// A side named as 'quiet' in meta/tree starts hidden, so each parent's relatives see their own branch first.
function sideOff(id) { const v = store.get('side:' + id); return v ? v === 'off' : id === D.meta.tree?.quiet; }
function hiddenSide() {
  const off = new Set();
  for (const sd of sideSets()) if (sideOff(sd.id)) sd.set.forEach(x => off.add(x));
  if (off.size) { // the focus person's own parents, partners and children always stay
    const keep = new Set([focus, ...Tree.parentsOf(P(), F(), focus)]);
    Tree.partnersOf(P(), F(), focus).forEach(x => { if (x.id) keep.add(x.id); Tree.kidsOf(P(), x.fid).forEach(k => keep.add(k)); });
    keep.forEach(k => off.delete(k));
  }
  return off;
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
  else { const down = i => { add(i); Tree.partnersOf(P(), F(), i).forEach(x => { add(x.id); Tree.kidsOf(P(), x.fid).forEach(down); }); }; up.forEach((g, i) => { if (g <= (v === 'wide' ? 5 : 3)) down(i); }); }
  Tree.partnersOf(P(), F(), focus).forEach(x => { add(x.id); Tree.kidsOf(P(), x.fid).forEach(add); });
  return cut(Object.fromEntries(Object.entries(P()).filter(([i]) => keep.has(i))));
}
// ---------- generations
const ROW = () => Tree.H + Tree.RG, ROWY = i => Tree.PAD + i * ROW();
function genName(d, who) {
  const g = n => n < 1 ? '' : n < 2 ? 'Great-' : `${n}× great-`;
  const up = x => x[0].toUpperCase() + x.slice(1);
  if (!d) return `${who}'s generation`;
  if (d > 0) return d === 1 ? 'Parents' : up(g(d - 2) + 'grandparents');
  return -d === 1 ? 'Children' : up(g(-d - 2) + 'grandchildren');
}
function gens() {
  const el = $('gens'); if (!L || !P()[focus]) { el.innerHTML = ''; return; }
  const rowOf = id => Math.round((L.pos[id].y - Tree.PAD) / ROW()), here = rowOf(focus);
  const born = Array.from({ length: L.rows }, () => []);
  for (const id in L.pos) { const y = Tree.year(P()[id].born); if (y) born[rowOf(id)].push(y); }
  const first = P()[focus].name.split(' ')[0];
  el.innerHTML = Array.from({ length: L.rows }, (_, i) => {
    const b = born[i].sort((m, n) => m - n), mid = b.length ? b[b.length >> 1] : 0;
    const k = Object.values(L.pos).filter(q => Math.round((q.y - Tree.PAD) / ROW()) === i).length;
    return `<b data-y="${ROWY(i) + Tree.H / 2}"><em>${esc(genName(here - i, first))}</em><i>${k.toLocaleString()} ${k === 1 ? 'person' : 'people'}</i>${mid ? `<u>born about ${Math.floor(mid / 10) * 10}s</u>` : ''}</b>`;
  }).join('');
  placeGens();
}
function placeGens() {
  const el = $('gens'), st = $('stage'); if (!el.firstChild) return;
  el.classList.toggle('tight', ROW() * zoom < 34);
  el.classList.toggle('off', store.get('gens') === 'off');
  // the rail is beside the chart, not over it, so rows are placed against the stage's own scroll
  const off = $('size').offsetTop - st.scrollTop;
  for (const b of el.children) b.style.top = (+b.dataset.y * zoom + off) + 'px';
}
function draw() {
  if (!P() || !F()) return;
  const ids = Object.keys(P());
  if (!ids.length) { $('note').hidden = false; $('note').innerHTML = '<span>This tree is empty. Add the first person to begin.</span>'; $('world').innerHTML = ''; $('count').textContent = ''; return; }
  $('note').hidden = true;
  if (!P()[focus]) focus = [store.get('focus'), D.meta.tree?.home, ids[0]].find(x => P()[x]);
  if (sel && !P()[sel]) sel = null;
  if (view !== 'all' && sel && !(sel in visible())) { view = 'all'; $('view').value = view; }
  if (!linkRead) linkRead = readLink();
  VP = visible(); if (sel && !VP[sel]) sel = null;
  const shown = Object.keys(VP);
  L = Tree.layout(VP, F(), focus);
  const path = sel && sel !== focus ? rel(sel).path : [], lit = new Set(path);
  const litFam = new Set(path.flatMap((x, i) => { const y = path[i + 1]; return y ? Object.entries(F()).filter(([fid, f]) => (P()[x].parents === fid && (f.a === y || f.b === y)) || (P()[y].parents === fid && (f.a === x || f.b === x)) || [f.a, f.b].includes(x) && [f.a, f.b].includes(y)).map(([fid]) => fid) : []; }));
  let s = Array.from({ length: L.rows }, (_, i) => i % 2 ? `<rect x="0" y="${ROWY(i) - Tree.RG / 2}" width="${L.w}" height="${ROW()}" fill="#ffffff0d"/>` : '').join(''), labels = '';
  for (const [fid, f] of Object.entries(F())) {
    const j = L.join[fid]; if (!j) continue;
    const a = VP[f.a], b = VP[f.b];
    if (a && b) {
      const [l, r] = [L.pos[f.a], L.pos[f.b]].sort((m, n) => m.x - n.x), y = l.y + Tree.H / 2, o = path.length && !litFam.has(fid) ? .3 : 1;
      s += f.status === 'divorced' ? `<g opacity="${o}" stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M${l.x + 88} ${y}H${j.x - 9}M${j.x + 9} ${y}H${r.x - 88}"/></g>` : `<path opacity="${o}" d="M${l.x + 88} ${y}H${r.x - 88}" stroke="#fff" stroke-width="3"/>`;
      if (f.status === 'divorced' || f.status === 'married') labels += `<em style="left:${j.x}px;top:${y - 7}px">${f.status}</em>`;
    }
    const noTop = !a && !b, kids = L.kids[fid];
    for (const k of kids) {
      const c = L.pos[k], on = !path.length || (lit.has(k) && litFam.has(fid)), t = c.y, x0 = j.x, y0 = j.y, m = (t + (a || b ? L.pos[a ? f.a : f.b].y + Tree.H : y0)) / 2;
      const strand = (dx, col) => `<path d="M${x0 + dx} ${y0}V${m - 40}C${x0 + dx} ${m + 14} ${c.x + dx} ${m - 14} ${c.x + dx} ${t - 14}V${t}" fill="none" stroke="${col}" stroke-width="${noTop ? 7 : 5}" opacity="${on ? 1 : .25}"/>`;
      s += noTop ? strand(-3, NOTOP) + strand(3, NOTOP)
                 : strand(-3, dye((a || b)?.birthSurname)) + strand(3, dye((b || a)?.birthSurname));
    }
    // mark the point the strands meet: these people are known to be siblings, but neither parent is recorded
    if (noTop && kids.length > 1) {
      const on = !path.length || kids.some(k => lit.has(k) && litFam.has(fid));
      s += `<circle cx="${j.x}" cy="${j.y}" r="9" fill="${NOTOP}" opacity="${on ? 1 : .25}"/>`;
      labels += `<em class="joined" style="left:${j.x}px;top:${j.y - 19}px">parents not known yet</em>`;
    }
  }
  const cards = shown.map(id => { const p = P()[id], q = L.pos[id], im = face(p); return `<button class="card${okPic(im) ? ' pic' : ''}${id === sel ? ' on' : ''}${path.length && !lit.has(id) ? ' dim' : ''}" data-id="${esc(id)}" style="left:${q.x - 88}px;top:${q.y}px"><i style='background-image:${swatch(Tree.weave(P(), F(), id))}'></i>${okPic(im) ? `<img src="${im.src}" alt="">` : ''}<b>${esc(p.name)}</b><span>${esc(relText(id))}</span><span>${esc(dates(p))}</span><span>${p.birthplace ? esc(town(p.birthplace)) : ''}</span></button>`; }).join('');
  const had = document.activeElement?.closest?.('.card')?.dataset.id;
  $('world').innerHTML = `<svg width="${L.w}" height="${L.h}" aria-hidden="true">${s}</svg>${labels}${cards}`;
  if (had) card(had)?.focus({ preventScroll: true });
  setZoom(zoom);
  if (!opened) { opened = true; if (!sel && matchMedia('(min-width:1000px)').matches) sel = focus; fit(); if (sel) { draw(); return; } }
  writeLink(); gens(); sideBtns(); $('genbtn').setAttribute('aria-pressed', String(store.get('gens') !== 'off')); panel(); lists();
}
const card = id => [...document.querySelectorAll('.card')].find(c => c.dataset.id === id);
function setZoom(z, cx, cy) {
  const st = $('stage'), old = zoom; z = Math.min(1.6, Math.max(.02, z)); cx ??= st.clientWidth / 2; cy ??= st.clientHeight / 2;
  const wx = (st.scrollLeft + cx - $('size').offsetLeft) / old, wy = (st.scrollTop + cy - $('size').offsetTop) / old; zoom = z;
  $('size').style.width = L.w * z + 'px'; $('size').style.height = L.h * z + 'px'; $('size').style.marginTop = Math.max(0, (st.clientHeight - L.h * z) / 2) + 'px'; $('world').style.transform = `scale(${z})`;
  if (old !== z) { st.scrollLeft = wx * z - cx + $('size').offsetLeft; st.scrollTop = wy * z - cy + $('size').offsetTop; }
  placeGens();
}
function fit(all) {
  if (!L) return; const st = $('stage'), whole = Math.min(st.clientWidth / L.w, st.clientHeight / L.h, 1.15);
  // A .72 floor keeps cards readable on a desktop, but on a phone the stage is ~300px wide,
  // so .72 shows barely two cards and the chart reads as fragments. Drop the floor on narrow screens.
  const floor = st.clientWidth < 560 ? .52 : .72;
  lastFit = true; setZoom(all ? whole : Math.max(whole, floor)); if (!all) center(sel || focus);
}
function center(id) { const q = L?.pos[id], st = $('stage'); if (!q) return;
  const sheet = sel && getComputedStyle($('panel')).position === 'fixed'; if (sheet) scrollTo(0, st.getBoundingClientRect().top + scrollY);
  const h = sheet ? Math.min(st.clientHeight, innerHeight - $('panel').offsetHeight) : st.clientHeight;
  st.scrollTo({ left: q.x * zoom - st.clientWidth / 2 + $('size').offsetLeft, top: (q.y + Tree.H / 2) * zoom - h * (sheet ? .5 : .62) + $('size').offsetTop, behavior: 'auto' }); }
function pick(id, move) { sel = id; if (!(id in visible())) { view = 'all'; $('view').value = view; } draw(); $('panel').scrollTop = 0; if (move) { if (zoom < .6) setZoom(.8); center(id); } }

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
  el.innerHTML = `<div class="sw" style='background-image:${swatch(Tree.weave(P(), F(), sel), 5)}'></div><button id="shut" aria-label="Close">×</button>
  ${top ? `<img class="face" src="${top.src}" alt="${esc(p.name)}">` : ''}<h2>${esc(p.name)}</h2><p class="rel">${sel === focus ? 'Relations are shown from here' : esc(rel(sel).t) + ' of ' + esc(P()[focus].name)}</p>
  <div class="mix">${mix.map(([n, v]) => `<span style="--c:${dye(n)}">${n ? esc(n) : 'Unknown surname'} ${frac(v)}</span>`).join('')}</div>
  <div class="lands"><small>Where the lines go back to</small><p>${land.map(([n, v]) => `<span>${esc(n)} <b>${pc(v)}</b></span>`).join('')}</p>${land.some(([n]) => n === 'Alsace (France)') ? '<small class="aside">The Alsace villages are on the German border and their families were German-speaking.</small>' : ''}</div>
  <dl>${row('Birth surname', p.birthSurname)}${row('Born', [p.born, p.birthplace].filter(Boolean).join('\n'))}${p.died || p.deathplace ? row('Died', [p.died + (age(p.born, p.died) !== null ? ` (aged ${age(p.born, p.died)})` : ''), p.deathplace].filter(Boolean).join('\n')) : ''}${p.buried ? row('Buried', p.buried) : ''}${p.work ? row('Work', p.work) : ''}</dl>${p.notes ? `<div class="story">${esc(p.notes)}</div>` : ''}${pics.map(x => `<figure class="k-${esc(x.kind || '')}"><img src="${x.src}" alt="${esc(x.cap || p.name)}" loading="lazy"><figcaption>${esc(x.cap || '')}</figcaption></figure>`).join('')}
  ${pathHtml(path)}
  <div style="margin-top:12px">${facts ? `<p class="facts">${facts}</p>` : ''}${ps.length ? `<div class="kin"><small>Parents</small>${ps.map(link).join('')}</div>` : ''}
  ${pr.map(x => { const k = Tree.kidsOf(P(), x.fid), other = P()[x.id]; return `<div class="kin"><small>${other ? (x.f.status === 'divorced' ? 'Divorced from' : x.f.status === 'married' ? 'Married to' : 'Partner') : 'Children'}${x.f.date || x.f.place ? ` (married ${esc([x.f.date, x.f.place].filter(Boolean).join(', '))})` : ''}</small>${other ? link(x.id) : ''}${k.length ? `${other ? '<small>Children</small>' : ''}${k.map(link).join('')}` : ''}</div>`; }).join('')}
  ${sib.length ? `<div class="kin"><small>Siblings</small>${sib.map(link).join('')}</div>` : ''}${p.sources ? `<div class="kin src"><small>Sources (${p.sources.split('\n').filter(x => x.trim()).length})</small>${/public tree|anyone may edit|treated as a lead/i.test(p.sources) ? '<p class="warn">Part of this rests on a public tree that anyone can edit, not on a record.</p>' : ''}${src}</div>` : ''}</div>
  <div class="acts">${sel !== focus ? '<button class="go" data-do="focus">Show relations from here</button>' : ''}<button data-do="copy">Copy link to this person</button></div>`;
}
const pc = v => v >= .9995 ? '100%' : (Math.round(v * 1000) / 10) + '%';
const frac = v => ({ 1: 'only', .5: '½', .25: '¼', .75: '¾', .125: '⅛', .375: '⅜', .625: '⅝', .875: '⅞' })[v] || Math.round(v * 1000) / 10 + '%';

// ---------- lists under the tree
function missing(p) { return [!p.born && 'birth year', !p.birthplace && 'birthplace', !p.birthSurname && 'birth surname', !Tree.parentsOf(P(), F(), Object.keys(P()).find(k => P()[k] === p)).length && 'parents'].filter(Boolean); }
let listSig = '';
function lists() {
  const ids = Object.keys(P()), n = ids.length;
  const names = new Set(ids.map(i => P()[i].birthSurname).filter(Boolean));
  const old = Math.min(...ids.map(i => Tree.year(P()[i].born) || 9999)), on = Object.keys(VP).length;
  $('count').textContent = `${n} ${n === 1 ? 'person' : 'people'}${on < n ? `, ${on} shown` : ` across ${L.rows} generation${L.rows === 1 ? '' : 's'}`}${old < 9999 ? `, back to ${old}` : ''}`;

  // These three rebuild a list the length of the whole tree, so they run only when that list
  // could have changed, not on every draw. The old code also asked, for each person, whether any
  // OTHER person shared their name -- that is n-squared, and at 8,800 people it was 77 million
  // comparisons and about 2.7 seconds a draw. The duplicate names are counted once instead.
  const f = $('focus'), sig = `${n}|${focus}|${hiddenSide().size}`;
  if (listSig !== sig && document.activeElement !== f) {
    listSig = sig;
    const seen = new Map();
    for (const i of ids) { const nm = P()[i].name; seen.set(nm, (seen.get(nm) || 0) + 1); }
    f.innerHTML = [...ids].sort((a, b) => P()[a].name.localeCompare(P()[b].name)).map(i => `<option value="${esc(i)}">${esc(P()[i].name)}${seen.get(P()[i].name) > 1 ? ` (${esc(relText(i).toLowerCase())})` : ''}</option>`).join('');
    $('everyone').innerHTML = [...new Set(ids.map(i => P()[i].name))].map(nm => `<option value="${esc(nm)}">`).join('');
    for (const o of $('view').options) { const k = Object.keys(visible(o.value)).length; o.textContent = `${o.dataset.t ??= o.textContent} (${k.toLocaleString()})`; }
  }
  f.value = focus;
  $('view').value = view;
  $('names').innerHTML = Object.values(D.names).sort((a, b) => a.order - b.order).map(x => `<div><i style='background-image:${swatch({ [x.name]: 1 }, 10)}'></i><h3>${esc(x.name)}</h3><strong>${esc(x.means)}</strong><p>${esc(x.text)}${/^https:\/\//.test(x.link) ? ` <a href="${esc(x.link)}">Source</a>` : ''}</p></div>`).join('');
}
// The questions and the research log now live in the repository as QUESTIONS.md and RESEARCH-LOG.md.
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
function writeLink() { if (!linkRead) return; try { history.replaceState(null, '', linkFor(sel)); } catch {} }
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
  const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
  if (d.id && !moved) pick(d.id, matchMedia('(max-width:999px)').matches); else if (d.go) pick(d.go, true);
  else if (d.do === 'focus') { focus = sel; store.set('focus', focus); draw(); } else if (d.do === 'copy') copyLink(); else if (t.id === 'shut') { sel = null; draw(); }
});
document.addEventListener('change', e => { const k = e.target.dataset?.q; if (k) save([['questions', k, { ...D.questions[k], done: e.target.checked }]], e.target.checked ? 'Marked as answered' : 'Marked as open'); });
$('view').onchange = e => { view = e.target.value; store.set('view', view); if (!(sel in visible())) sel = null; e.target.blur(); draw(); fit(view !== 'all'); };
$('focus').onchange = e => { focus = e.target.value; store.set('focus', focus); e.target.blur(); draw(); center(focus); };
// Searching only names wasted most of what is in here. A person carries places, years, work and
// often a long research note, so the box now looks at all of it. Name matches still rank first,
// so typing a name behaves exactly as before; typing "Wayne County" or "1869" now works too.
function hay(i) { const p = P()[i]; return (p._h ??= [p.name, p.birthSurname, p.born, p.birthplace, p.died, p.deathplace, p.buried, p.work, p.notes].filter(Boolean).join(' ').toLowerCase()); }
function nameOf(i) { const p = P()[i]; return `${p.name} ${p.birthSurname || ''}`.toLowerCase(); }
function search(q) {
  if (!q) return [];
  const named = [], other = [];
  for (const i of Object.keys(P())) { if (nameOf(i).includes(q)) named.push(i); else if (hay(i).includes(q)) other.push(i); }
  return named.concat(other);
}
$('find').oninput = e => {
  if (!P()) return;
  const q = e.target.value.trim().toLowerCase(), hits = search(q);
  const named = hits.filter(i => nameOf(i).includes(q)).length;
  $('found').textContent = !q ? '' : !hits.length ? 'no matches' :
    `${hits.length} match${hits.length === 1 ? '' : 'es'}${named && named < hits.length ? ` (${named} by name)` : ''}`;
  if (hits.some(i => !(i in VP))) { view = 'all'; $('view').value = view; draw(); }
  document.querySelectorAll('.card').forEach(c => c.classList.toggle('hit', hits.includes(c.dataset.id)));
  if (hits.length) center(hits[0]);
  if (named === 1 && P()[hits[0]].name.toLowerCase() === q) pick(hits[0], true);
};
// Walking the tree with the keyboard: up to a parent, down to a child, left and right along the
// row of brothers and sisters. Only when the focus is not in a field, so typing is never hijacked.
addEventListener('keydown', e => {
  if (e.key === 'Escape' && sel) { sel = null; draw(); return; }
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
$('find').onkeydown = e => { if (e.key === 'Enter') { const c = document.querySelector('.card.hit'); c ? pick(c.dataset.id, true) : toast('No one by that name in the tree.'); } };
$('in').onclick = () => { if (L) { lastFit = false; setZoom(zoom * 1.2); } }; $('out').onclick = () => { if (L) { lastFit = false; setZoom(zoom / 1.2); } }; $('fit').onclick = () => fit(true);
$('sides').onclick = e => { const b = e.target.closest('[data-side]'); if (!b) return;
  const k = 'side:' + b.dataset.side; store.set(k, store.get(k) === 'off' ? 'on' : 'off'); lastFit = true; draw(); fit(true); };
$('opts').onclick = e => { const b = e.currentTarget, open = b.getAttribute('aria-expanded') === 'true'; b.setAttribute('aria-expanded', String(!open)); document.body.classList.toggle('showtools', !open); if (L && lastFit) setTimeout(fit, 0); };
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
st.addEventListener('scroll', () => placeGens(), { passive: true });
let seenW = 0; const ro = new ResizeObserver(() => { const w = st.clientWidth; if (L && lastFit && Math.abs(w - seenW) > 40) fit(); seenW = w; }); ro.observe(st);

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
