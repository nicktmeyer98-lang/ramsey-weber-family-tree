{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const D = { people: null, families: null, names: {}, questions: {}, log: {}, meta: {} }, A = {}, O = {}; const dyed = {};
let view = 'all', VP = {}; let db = null, sel = null, zoom = 1, L = null, focus = null, opened = false, lastFit = true;
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const DYES = ['#f2b705', '#ff5d5d', '#2fae8f', '#4a9be8', '#b07be0', '#f08a3c', '#d94f9b', '#7fb53a', '#3fc1c9', '#a86b4c', '#8d99ff', '#ffa0b4', '#c7d63e', '#5f7f9f', '#c25a2e', '#79d6a4', '#9c3f6d', '#e3c08a', '#4c6bd1', '#6e8f3c', '#d98bd9', '#b8433c', '#5bb0a0', '#91723b'], UNDYED = '#cfc3bb';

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
const face = p => (p.pics || []).find(x => x.face);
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
function sideOff(id) { return store.get('side:' + id) === 'off'; }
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
function visible() {
  const off = hiddenSide(), cut = o => off.size ? Object.fromEntries(Object.entries(o).filter(([i]) => !off.has(i))) : o;
  if (view === 'all') return cut(P());
  const keep = new Set([focus]), up = new Map([[focus, 0]]), q = [focus], add = i => P()[i] && keep.add(i);
  while (q.length) { const x = q.shift(); for (const y of Tree.parentsOf(P(), F(), x)) if (!up.has(y)) { up.set(y, up.get(x) + 1); q.push(y); } }
  if (view === 'line') { up.forEach((_, i) => add(i)); if (P()[focus].parents) Tree.kidsOf(P(), P()[focus].parents).forEach(add); }
  else { const down = i => { add(i); Tree.partnersOf(P(), F(), i).forEach(x => { add(x.id); Tree.kidsOf(P(), x.fid).forEach(down); }); }; up.forEach((g, i) => { if (g <= (view === 'wide' ? 5 : 3)) down(i); }); }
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
    return `<b data-y="${ROWY(i) + Tree.H / 2}">${esc(genName(here - i, first))}${mid ? `<i>born about ${Math.floor(mid / 10) * 10}s</i>` : ''}</b>`;
  }).join('');
  placeGens();
}
function placeGens() {
  const el = $('gens'), st = $('stage'); if (!el.firstChild) return;
  el.classList.toggle('tight', ROW() * zoom < 34);
  el.classList.toggle('off', store.get('gens') === 'off');
  el.style.transform = `translateX(${st.scrollLeft}px)`;
  for (const b of el.children) b.style.top = (+b.dataset.y * zoom + $('size').offsetTop) + 'px';
}
function draw() {
  if (!P() || !F()) return;
  const ids = Object.keys(P());
  if (!ids.length) { $('note').hidden = false; $('note').innerHTML = '<span>This tree is empty. Add the first person to begin.</span>'; $('world').innerHTML = ''; $('count').textContent = ''; return; }
  $('note').hidden = true;
  if (!P()[focus]) focus = [store.get('focus'), D.meta.tree?.home, ids[0]].find(x => P()[x]);
  if (sel && !P()[sel]) sel = null;
  if (view !== 'all' && sel && !(sel in visible())) { view = 'all'; $('view').value = view; }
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
    for (const k of L.kids[fid]) {
      const c = L.pos[k], on = !path.length || (lit.has(k) && litFam.has(fid)), t = c.y, x0 = j.x, y0 = j.y, m = (t + (a || b ? L.pos[a ? f.a : f.b].y + Tree.H : y0)) / 2;
      const strand = (dx, col) => `<path d="M${x0 + dx} ${y0}V${m - 40}C${x0 + dx} ${m + 14} ${c.x + dx} ${m - 14} ${c.x + dx} ${t - 14}V${t}" fill="none" stroke="${col}" stroke-width="5" opacity="${on ? 1 : .25}"/>`;
      s += strand(-3, dye((a || b)?.birthSurname)) + strand(3, dye((b || a)?.birthSurname));
    }
  }
  const cards = shown.map(id => { const p = P()[id], q = L.pos[id], im = face(p); return `<button class="card${okPic(im) ? ' pic' : ''}${id === sel ? ' on' : ''}${path.length && !lit.has(id) ? ' dim' : ''}" data-id="${esc(id)}" style="left:${q.x - 88}px;top:${q.y}px"><i style='background-image:${swatch(Tree.weave(P(), F(), id))}'></i>${okPic(im) ? `<img src="${im.src}" alt="">` : ''}<b>${esc(p.name)}</b><span>${esc(relText(id))}</span><span>${esc(dates(p))}</span><span>${p.birthplace ? esc(town(p.birthplace)) : ''}</span></button>`; }).join('');
  const had = document.activeElement?.closest?.('.card')?.dataset.id;
  $('world').innerHTML = `<svg width="${L.w}" height="${L.h}" aria-hidden="true">${s}</svg>${labels}${cards}`;
  if (had) card(had)?.focus({ preventScroll: true });
  setZoom(zoom);
  if (!opened) { opened = true; if (matchMedia('(min-width:1000px)').matches) sel = focus; fit(); if (sel) { draw(); return; } }
  gens(); sideBtns(); $('genbtn').setAttribute('aria-pressed', String(store.get('gens') !== 'off')); panel(); lists();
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
  lastFit = true; setZoom(all ? whole : Math.max(whole, .72)); if (!all) center(sel || focus);
}
function center(id) { const q = L?.pos[id], st = $('stage'); if (!q) return;
  const sheet = sel && getComputedStyle($('panel')).position === 'fixed'; if (sheet) scrollTo(0, st.getBoundingClientRect().top + scrollY);
  const h = sheet ? Math.min(st.clientHeight, innerHeight - $('panel').offsetHeight) : st.clientHeight;
  st.scrollTo({ left: q.x * zoom - st.clientWidth / 2 + $('size').offsetLeft, top: (q.y + Tree.H / 2) * zoom - h * (sheet ? .5 : .62) + $('size').offsetTop, behavior: 'auto' }); }
function pick(id, move) { sel = id; if (!(id in visible())) { view = 'all'; $('view').value = view; } draw(); $('panel').scrollTop = 0; if (move) { if (zoom < .6) setZoom(.8); center(id); } }

// ---------- panel
function panel() {
  const el = $('panel'), p = P()[sel]; el.hidden = !p; $('main').classList.toggle('solo', !p); if (!p) return;
  const link = id => `<button data-go="${esc(id)}">${esc(P()[id].name)}</button>`;
  const ps = Tree.parentsOf(P(), F(), sel), pr = Tree.partnersOf(P(), F(), sel), sib = p.parents ? Tree.kidsOf(P(), p.parents).filter(x => x !== sel) : [];
  const row = (k, v) => `<dt>${k}</dt><dd>${v ? esc(v) : '<span class="blank">not known yet</span>'}</dd>`;
  const src = esc(p.sources).replace(/https:\/\/[^\s<&]+/g, u => `<a href="${u}">${u}</a>`);
  const path = sel !== focus ? rel(sel).path : [], pics = (p.pics || []).filter(okPic).sort((a, b) => !!b.face - !!a.face), top = pics.find(x => x.face); if (top) pics.shift();
  const nk = pr.reduce((n, x) => n + Tree.kidsOf(P(), x.fid).length, 0), pos = p.parents ? Tree.kidsOf(P(), p.parents) : [], born = pos.every(x => Tree.year(P()[x].born));
  const facts = [pos.length > 1 && (born ? `Child ${pos.indexOf(sel) + 1} of ${pos.length} in this tree` : `One of ${pos.length} children in this tree`), nk && `${nk} ${nk === 1 ? 'child' : 'children'}`].filter(Boolean).join(' · ');
  const mix = Object.entries(Tree.weave(P(), F(), sel)).sort((a, b) => b[1] - a[1]);
  const UNTRACED = 'Not traced yet';
  const land = Object.entries(Tree.heritage(P(), F(), sel)).sort((a, b) => (a[0] === UNTRACED) - (b[0] === UNTRACED) || b[1] - a[1]).filter(([, v]) => v >= .0005);
  el.innerHTML = `<div class="sw" style='background-image:${swatch(Tree.weave(P(), F(), sel), 5)}'></div><button id="shut" aria-label="Close">×</button>
  ${top ? `<img class="face" src="${top.src}" alt="${esc(p.name)}">` : ''}<h2>${esc(p.name)}</h2><p class="rel">${sel === focus ? 'Relations are shown from here' : esc(rel(sel).t) + ' of ' + esc(P()[focus].name)}</p>
  <div class="mix">${mix.map(([n, v]) => `<span style="--c:${dye(n)}">${n ? esc(n) : 'Unknown surname'} ${frac(v)}</span>`).join('')}</div>
  <div class="lands"><small>Where the lines go back to</small><p>${land.map(([n, v]) => `<span>${esc(n)} <b>${pc(v)}</b></span>`).join('')}</p>${land.some(([n]) => n === 'Alsace (France)') ? '<small class="aside">The Alsace villages are on the German border and their families were German-speaking.</small>' : ''}</div>
  <dl>${row('Birth surname', p.birthSurname)}${row('Born', [p.born, p.birthplace].filter(Boolean).join('\n'))}${p.died || p.deathplace ? row('Died', [p.died + (age(p.born, p.died) !== null ? ` (aged ${age(p.born, p.died)})` : ''), p.deathplace].filter(Boolean).join('\n')) : ''}${p.buried ? row('Buried', p.buried) : ''}${p.work ? row('Work', p.work) : ''}</dl>${p.notes ? `<div class="story">${esc(p.notes)}</div>` : ''}${pics.map(x => `<figure><img src="${x.src}" alt="${esc(x.cap || p.name)}" loading="lazy"><figcaption>${esc(x.cap || '')}</figcaption></figure>`).join('')}
  ${path.length > 2 ? `<p class="path">${path.map(x => esc(P()[x].name)).join(' → ')}</p>` : ''}
  <div style="margin-top:12px">${facts ? `<p class="facts">${facts}</p>` : ''}${ps.length ? `<div class="kin"><small>Parents</small>${ps.map(link).join('')}</div>` : ''}
  ${pr.map(x => { const k = Tree.kidsOf(P(), x.fid), other = P()[x.id]; return `<div class="kin"><small>${other ? (x.f.status === 'divorced' ? 'Divorced from' : x.f.status === 'married' ? 'Married to' : 'Partner') : 'Children'}${x.f.date || x.f.place ? ` (married ${esc([x.f.date, x.f.place].filter(Boolean).join(', '))})` : ''}</small>${other ? link(x.id) + `<button data-fam="${esc(x.fid)}">Edit marriage</button>` : ''}${k.length ? `${other ? '<small>Children</small>' : ''}${k.map(link).join('')}` : ''}</div>`; }).join('')}
  ${sib.length ? `<div class="kin"><small>Siblings</small>${sib.map(link).join('')}</div>` : ''}${p.sources ? `<div class="kin src"><small>Sources</small>${src}</div>` : ''}</div>
  <div class="acts"><button class="go" data-do="edit">Edit details</button>${ps.length < 2 ? '<button data-do="parent">Add parent</button>' : ''}<button data-do="partner">Add partner</button><button data-do="child">Add child</button><button data-do="sibling">Add sibling</button>${sel !== focus ? '<button data-do="focus">Show relations from here</button>' : ''}</div>`;
}
const pc = v => v >= .9995 ? '100%' : (Math.round(v * 1000) / 10) + '%';
const frac = v => ({ 1: 'only', .5: '½', .25: '¼', .75: '¾', .125: '⅛', .375: '⅜', .625: '⅝', .875: '⅞' })[v] || Math.round(v * 1000) / 10 + '%';

// ---------- lists under the tree
function missing(p) { return [!p.born && 'birth year', !p.birthplace && 'birthplace', !p.birthSurname && 'birth surname', !Tree.parentsOf(P(), F(), Object.keys(P()).find(k => P()[k] === p)).length && 'parents'].filter(Boolean); }
function lists() {
  const ids = Object.keys(P()), n = ids.length, order = [...ids].sort((a, b) => (Tree.year(P()[b].born) || 0) - (Tree.year(P()[a].born) || 0) || P()[a].name.localeCompare(P()[b].name));
  const names = new Set(ids.map(i => P()[i].birthSurname).filter(Boolean));
  const old = Math.min(...ids.map(i => Tree.year(P()[i].born) || 9999)), on = Object.keys(VP).length;
  $('count').textContent = `${n} ${n === 1 ? 'person' : 'people'}${on < n ? `, ${on} shown` : ` across ${L.rows} generation${L.rows === 1 ? '' : 's'}`}${old < 9999 ? `, back to ${old}` : ''}`;
  $('rowsn').textContent = `Dates and places for all ${n}`;
  const have = [['Birth surname', p => p.birthSurname], ['Birth year', p => Tree.year(p.born)], ['Birthplace', p => p.birthplace], ['Parents', p => !missing(p).includes('parents')], ['Source record', p => /https:/.test(p.sources || '')]];
  $('bars').innerHTML = have.map(([t, f]) => { const k = ids.filter(i => f(P()[i])).length; return `<div><span>${t}</span><u style="--w:${k / n * 100}%"></u><b>${k} of ${n}</b></div>`; }).join('');
  $('rows').innerHTML = order.map(i => { const m = missing(P()[i]); const p = P()[i], at = (d, w) => [d, w].filter(Boolean).map(esc).join('<br>'); return `<tr><td><button class="nm" data-go="${esc(i)}">${esc(p.name)}</button>${esc(relText(i))}</td><td data-l="Born">${at(p.born, p.birthplace)}</td><td data-l="Died">${at(p.died, p.deathplace)}</td><td data-l="Missing">${m.length ? esc(m.join(', ')) : 'Nothing'}</td></tr>`; }).join('');
  const f = $('focus'); if (document.activeElement !== f) { f.innerHTML = [...ids].sort((a, b) => P()[a].name.localeCompare(P()[b].name)).map(i => `<option value="${esc(i)}">${esc(P()[i].name)}${ids.some(k => k !== i && P()[k].name === P()[i].name) ? ` (${esc(relText(i).toLowerCase())})` : ''}</option>`).join(''); f.value = focus; }
  $('everyone').innerHTML = ids.map(i => `<option value="${esc(P()[i].name)}">`).join('');
  $('names').innerHTML = Object.values(D.names).sort((a, b) => a.order - b.order).map(x => `<div><i style='background-image:${swatch({ [x.name]: 1 }, 10)}'></i><h3>${esc(x.name)}</h3><strong>${esc(x.means)}</strong><p>${esc(x.text)}${/^https:\/\//.test(x.link) ? ` <a href="${esc(x.link)}">Source</a>` : ''}</p></div>`).join('');
}
function side() {
  $('qs').innerHTML = Object.entries(D.questions).sort((a, b) => a[1].order - b[1].order).map(([k, q]) => `<li><label class="${q.done ? 'did' : ''}"><input type="checkbox" id="q-${esc(k)}" data-q="${esc(k)}"${q.done ? ' checked' : ''}><span><b>${esc(q.ask)}</b>${esc(q.why)}</span></label></li>`).join('') || '<li>No open questions.</li>';
  $('log').innerHTML = Object.values(D.log).sort((a, b) => a.order - b.order).map(x => `<div><b>${esc(x.title)}</b>${esc(x.detail)}${/^https:\/\//.test(x.link) ? ` <a href="${esc(x.link)}">Record</a>` : ''}</div>`).join('');
}

// ---------- saving, with undo
let undoOps = null, timer;
function toast(t, ops) { undoOps = ops || null; $('toast').firstElementChild.textContent = t; $('undo').hidden = !ops; $('toast').hidden = false; clearTimeout(timer); timer = setTimeout(() => $('toast').hidden = true, 7000); }
async function save(ops, msg) { // ops: [collection, id, body | null]
  if (!db) { toast('Saving is not available in this view.'); return false; }
  const back = ops.map(([c, id]) => [c, id, D[c][id] ? { ...D[c][id] } : null]).reverse();
  try { for (const [c, id, body] of ops) await (body ? db.doc(`${c}/${id}`).set(body) : A[c]?.[id] ? db.doc(`${c}/${id}`).set({ gone: true }) : db.doc(`${c}/${id}`).delete()); toast(msg, back); return true; }
  catch (e) { toast(e?.code === 'invalid_argument' ? 'You can view this tree but not change it. Ask its owner for Contributor access.' : e?.code === 'quota_exceeded' ? 'The tree is full, so this was not saved.' : 'That did not save. Try again in a moment.'); return false; }
}
$('undo').onclick = () => undoOps && save(undoOps, 'Undone');
const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- form
const STATUS = [['', 'Not known'], ['married', 'Married'], ['divorced', 'Divorced'], ['partners', 'Partners']];
const PERSON = [['name', 'Full name', 'w'], ['birthSurname', 'Surname at birth'], ['sex', 'Shown as', '', [['', 'Not set'], ['f', 'Woman'], ['m', 'Man']]], ['born', 'Born (year or date)'], ['birthplace', 'Birthplace'], ['died', 'Died (year or date)'], ['deathplace', 'Place of death'], ['buried', 'Buried at', 'w'], ['work', 'Work', 'w'], ['notes', 'Notes and stories', 'w', 'area'], ['sources', 'Sources (paste links here)', 'w', 'area']];
const FAMILY = [['status', 'Status', '', STATUS], ['date', 'Marriage date'], ['place', 'Marriage place', 'w']];
let job = null, sure = false;
function open(j, vals) { // j: {kind, id, fid}
  job = j; sure = false; const who = P()[j.id]?.name, T = { edit: `Edit ${who}`, add: 'Add a person', parent: `Add a parent of ${who}`, partner: `Add a partner of ${who}`, child: `Add a child of ${who}`, sibling: `Add a sibling of ${who}`, family: 'Edit marriage' };
  $('dt').textContent = T[j.kind]; let fs = j.kind === 'family' ? FAMILY : PERSON;
  if (j.kind === 'partner') fs = [PERSON[0], FAMILY[0], ...PERSON.slice(1)];
  if (j.kind === 'child') { const pr = Tree.partnersOf(P(), F(), j.id); if (pr.length) fs = [PERSON[0], ['fam', 'Other parent', 'w', [...pr.map(x => [x.fid, P()[x.id]?.name || 'Not known']), ['new', 'Someone else, not listed']]], ...PERSON.slice(1)]; }
  const v = vals || (j.kind === 'edit' ? P()[j.id] : j.kind === 'family' ? F()[j.fid] : j.kind === 'sibling' ? { birthSurname: P()[j.id].birthSurname } : j.kind === 'child' ? { fam: Tree.partnersOf(P(), F(), j.id)[0]?.fid } : {});
  $('fields').innerHTML = fs.map(([k, t, w, opt]) => `<label class="${w || ''}">${t}${opt === 'area' ? `<textarea id="f-${k}" name="${k}"></textarea>` : opt ? `<select id="f-${k}" name="${k}">${opt.map(([a, b]) => `<option value="${esc(a)}">${esc(b)}</option>`).join('')}</select>` : `<input id="f-${k}" name="${k}" autocomplete="off"${k === 'name' ? ' required' : ''}>`}</label>`).join('');
  for (const e of $('form').elements) if (e.name) e.value = v?.[e.name] ?? '';
  $('del').hidden = j.kind !== 'edit'; $('del').textContent = 'Remove'; if (!$('dlg').open) $('dlg').showModal();
}
const formVals = () => Object.fromEntries([...$('form').elements].filter(e => e.name).map(e => [e.name, e.value.trim()]));
$('form').onsubmit = async e => {
  e.preventDefault(); const v = formVals(), j = job, ops = []; if ('name' in v && !v.name) return;
  const { status, fam, ...person } = v; let id = j.id;
  if (j.kind === 'family') ops.push(['families', j.fid, { ...F()[j.fid], ...v }]);
  else if (j.kind === 'edit') ops.push(['people', id, { ...P()[id], ...person }]);
  else {
    id = newId(); const me = P()[j.id], fid = 'f' + id, np = { ...person, order: Object.keys(P()).length };
    if (j.kind === 'parent') { const f = F()[me.parents]; if (f) ops.push(['families', me.parents, { ...f, [P()[f.a] ? 'b' : 'a']: id }]); else ops.push(['families', fid, { a: id, b: '', status: '' }], ['people', j.id, { ...me, parents: fid }]); }
    if (j.kind === 'partner') { const half = Tree.partnersOf(P(), F(), j.id).find(x => !P()[x.id]); ops.push(half ? ['families', half.fid, { ...half.f, a: j.id, b: id, status }] : ['families', fid, { a: j.id, b: id, status }]); }
    if (j.kind === 'child') { if (fam && fam !== 'new') np.parents = fam; else { np.parents = fid; ops.push(['families', fid, { a: j.id, b: '', status: '' }]); } }
    if (j.kind === 'sibling') { if (F()[me.parents]) np.parents = me.parents; else { np.parents = fid; ops.push(['families', fid, { a: '', b: '', status: '' }], ['people', j.id, { ...me, parents: fid }]); } }
    ops.unshift(['people', id, np]);
  }
  if (await save(ops, 'Saved')) { $('dlg').close(); if (j.kind !== 'family') pick(id, j.kind !== 'edit'); }
};
$('cancel').onclick = () => $('dlg').close();
$('del').onclick = async () => {
  if (!sure) { sure = true; $('del').textContent = 'Tap again to remove'; return; }
  const id = job.id, ops = [['people', id, null]];
  for (const x of Tree.partnersOf(P(), F(), id)) { const f = { ...x.f }; if (f.a === id) f.a = ''; if (f.b === id) f.b = ''; ops.push(['families', x.fid, P()[x.id] || Tree.kidsOf(P(), x.fid).length > 1 ? f : null]); }
  if (await save(ops, `${P()[id]?.name || 'Person'} removed`)) { $('dlg').close(); sel = null; draw(); }
};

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
  if (d.id && !moved) pick(d.id, matchMedia('(max-width:999px)').matches); else if (d.go) pick(d.go, true); else if (d.edit) open({ kind: 'edit', id: d.edit }); else if (d.fam) open({ kind: 'family', fid: d.fam });
  else if (d.do === 'focus') { focus = sel; store.set('focus', focus); draw(); } else if (d.do) open({ kind: d.do, id: sel }); else if (t.id === 'shut') { sel = null; draw(); }
});
document.addEventListener('change', e => { const k = e.target.dataset?.q; if (k) save([['questions', k, { ...D.questions[k], done: e.target.checked }]], e.target.checked ? 'Marked as answered' : 'Marked as open'); });
$('view').onchange = e => { view = e.target.value; if (!(sel in visible())) sel = null; e.target.blur(); draw(); fit(view !== 'all'); };
$('focus').onchange = e => { focus = e.target.value; store.set('focus', focus); e.target.blur(); draw(); center(focus); };
$('find').oninput = e => { if (!P()) return; const q = e.target.value.trim().toLowerCase(), hits = q ? Object.keys(P()).filter(i => `${P()[i].name} ${P()[i].birthSurname || ''}`.toLowerCase().includes(q)) : []; if (hits.some(i => !(i in VP))) { view = 'all'; $('view').value = view; draw(); } document.querySelectorAll('.card').forEach(c => c.classList.toggle('hit', hits.includes(c.dataset.id))); if (hits.length) center(hits[0]); if (hits.length === 1 && P()[hits[0]].name.toLowerCase() === q) pick(hits[0], true); };
$('find').onkeydown = e => { if (e.key === 'Enter') { const c = document.querySelector('.card.hit'); c ? pick(c.dataset.id, true) : toast('No one by that name in the tree.'); } };
$('in').onclick = () => { if (L) { lastFit = false; setZoom(zoom * 1.2); } }; $('out').onclick = () => { if (L) { lastFit = false; setZoom(zoom / 1.2); } }; $('fit').onclick = () => fit(true);
$('sides').onclick = e => { const b = e.target.closest('[data-side]'); if (!b) return;
  const k = 'side:' + b.dataset.side; store.set(k, store.get(k) === 'off' ? 'on' : 'off'); lastFit = true; draw(); fit(true); };
$('genbtn').onclick = e => { const off = store.get('gens') !== 'off'; store.set('gens', off ? 'off' : 'on'); e.currentTarget.setAttribute('aria-pressed', String(!off)); placeGens(); };
$('add').onclick = () => P() ? open({ kind: 'add' }) : toast('The tree has not opened yet.');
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
hot?.snapshot?.(() => ({ sel, job: $('dlg').open ? job : null, vals: $('dlg').open ? formVals() : null }));
hot?.ready?.(d => { if (!d?.job) return; const t = setInterval(() => { if (P() && F()) { clearInterval(t); sel = d.sel; open(d.job, d.vals); } }, 200); });
}
