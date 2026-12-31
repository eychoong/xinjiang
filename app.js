'use strict';
VAULT.sfx ??= ''; VAULT.root ??= ''; // an older saved lock.js does not set these
{
/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const pad = n => String(n).padStart(2, '0');
const hm = m => { m = Math.round(m); return pad(Math.floor(((m % 1440) + 1440) % 1440 / 60)) + ':' + pad(((m % 60) + 60) % 60); };
const toMin = t => { const [h, m] = String(t || '9:00').split(':'); return +h * 60 + +m; };
const dur = m => { m = Math.round(m / 5) * 5; const h = Math.floor(m / 60), r = m % 60; return h ? `${h} h${r ? ' ' + pad(r) : ''}` : `${r} min`; };
const km = v => v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString('en');
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fmtD = (d, o = {weekday:'short', day:'numeric', month:'short'}) => d.toLocaleDateString('en-GB', o);
const rad = Math.PI / 180;
const dist = (a, b) => { const x = (b[1] - a[1]) * rad * Math.cos((a[0] + b[0]) / 2 * rad), y = (b[0] - a[0]) * rad; return Math.hypot(x, y) * 6371; };
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
let toastT; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200); };
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const ROAD = {
  duku:{k:1, on:'Duku open', off:'Closed', t:'Duku Highway (G217)', d:['Over the Tianshan by the mountain road.', 'Detour on the G0711, Tianshan Shengli Tunnel and G218.']},
  nalati:{on:'Self-drive', off:'Shuttle', t:'Nalati ticket', d:['Your own car inside the scenic area.', 'Shuttle or cable car. The operator refunds the difference.']},
  yizhao:{k:2, on:'Yizhao open', off:'Closed', t:'Yizhao Highway (S237)', d:['The mountain road over Baishi Peak.', 'Detour on the G577 valley road.']},
  ahe:{k:3, on:'Ahe open', off:'Closed', t:'Ahe Highway (G681)', d:['Through the Altai forest to Altay.', 'Detour back through Burqin.']}
};
const DAYROAD = d => Object.keys(ROAD).filter(k => d.stops.some(s => s.needs === k || s.busIf === k));

/* ---------- trip state: base file + edits ---------- */
// Wording that differs between plans. The defaults suit the operator-run 11-day trip.
const TX = {around:'around northern Xinjiang', askTitle:'Ask your operator', checked:'29 December 2026', package:'Your package may already include some of these. Prices are from 2026 guides, not official notices.',
  staysLede:'Choose one per night. If your operator has already set the hotel, add it here so the map and drive times start from the right door.',
  foreign:'Foreign passports: not every hotel or guesthouse is registered to take them. Ask before paying, above all in Hemu and on Liuxing Street.', cold:'Hemu and Zhaosu valleys often drop several degrees below this at night. ',
  papers:['Kanas, Hemu, Sayram Lake, Yining and Nalati are generally open without a border permit.', 'Zhaosu and Xiata sit near the border and guides disagree on whether a permit (边防证) is needed. Ask the operator to confirm in writing.', 'Baihaba is reported closed to foreign visitors, so it is not in the plan.'], ...GUIDE.txt};
if (TX.nalatiOff) ROAD.nalati.d[1] = TX.nalatiOff;
let base = clone(window.TRIP), S = clone(base), undo = [], editing = false, view = 'trip';
const KEY = 'xj-trip-v1' + VAULT.sfx;
// The plan is split into chunks so that two people editing different days do not overwrite each other.
const chunks = s => {
  const o = {meta:{title:s.title, zh:s.zh, start:s.start, month:s.month, order:s.days.map(d => d.id)}, packing:s.packing};
  for (const k of ['roads', 'custom', 'food', 'hotel', 'done', 'who']) o[k] = s[k];
  for (const d of s.days) o['day-' + d.id] = d;
  return o;
};
const diff = s => { const a = chunks(base), b = chunks(s), o = {}; for (const k in b) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) o[k] = b[k]; return o; };
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const okDay = d => isObj(d) && typeof d.id === 'string' && /^[\w-]+$/.test(d.id) && Array.isArray(d.stops) && d.stops.every(s => isObj(s) && typeof s.p === 'string') && (d.stay === null || Array.isArray(d.stay));
const merge = (s, ch) => {
  s = clone(s); const byId = Object.fromEntries(s.days.map(d => [d.id, d]));
  for (const k in ch) {
    const v = ch[k];
    if (k.startsWith('day-')) { if (okDay(v)) byId[v.id] = v; }
    else if (k === 'packing') { if (Array.isArray(v)) s.packing = v; }
    else if (k !== 'meta' && isObj(v) && k in s) s[k] = v;
  }
  const m = ch.meta; let order = s.days.map(d => d.id);
  if (isObj(m)) {
    if (typeof m.title === 'string') s.title = m.title; if (typeof m.zh === 'string') s.zh = m.zh;
    if (m.start === null || /^\d{4}-\d\d-\d\d$/.test(m.start)) s.start = m.start;
    if (m.month >= 1 && m.month <= 12) s.month = +m.month;
    if (Array.isArray(m.order) && m.order.length) order = m.order;
  }
  s.days = order.map(i => byId[i]).filter(Boolean);
  return s.days.length ? s : clone(base);
};
// Combines two people's edits made from the same starting point o. Only a change to the very same detail falls back to m.
const canon = v => JSON.stringify(v, (k, x) => isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x), same = (a, b) => canon(a) === canon(b);
const LISTS = {order:x => x, packing:x => x, stops:x => x.p};
const merge3 = (o, m, r, name) => {
  if (same(m, o)) return r; if (same(r, o) || same(m, r)) return m;
  if (isObj(m) && isObj(r)) { const out = {}, b = isObj(o) ? o : {}; for (const k of new Set([...Object.keys(r), ...Object.keys(m)])) { const v = merge3(b[k], m[k], r[k], k); if (v !== undefined) out[k] = v; } return out; }
  const id = LISTS[name];
  if (id && [m, r].every(Array.isArray)) {
    const O = Array.isArray(o) ? o : [], ks = [O, m, r].map(L => L.map(id)); if (ks.some(k => new Set(k).size !== k.length)) return m;
    const [ko, km, kr] = ks, mineMoved = !same(km.filter(k => ko.includes(k)), ko.filter(k => km.includes(k)));
    const [A, ka, B, kb] = mineMoved ? [m, km, r, kr] : [r, kr, m, km], out = A.filter((_, i) => kb.includes(ka[i]) || !ko.includes(ka[i]));
    B.forEach((x, i) => { if (ka.includes(kb[i]) || ko.includes(kb[i])) return; let j = i - 1, at = -1; for (; j >= 0 && at < 0; j--) at = out.findIndex(y => id(y) === kb[j]); out.splice(at + 1, 0, x); });
    return out.map(x => { const k = id(x), g = (L, K) => L[K.indexOf(k)]; return km.includes(k) && kr.includes(k) ? merge3(g(O, ko), g(m, km), g(r, kr)) : x; });
  }
  return m;
};
const full = d => chunks(merge(base, d));
const persist = () => { store.set(KEY, JSON.stringify(diff(S))); syncSoon(1200); };
const change = (fn, quiet) => {
  const before = JSON.stringify(S); fn(S);
  if (JSON.stringify(S) === before) return;
  if (!quiet) { undo.push([before, JSON.stringify(S)]); if (undo.length > 60) undo.shift(); }
  persist(); render();
};

/* ---------- places ---------- */
const place = id => {
  const p = S.custom[id] ? {...(PLACES[id] || TOWNS[id] || {}), ...S.custom[id]} : PLACES[id] || TOWNS[id];
  return p ? {id, t:'city', ...p} : {id, t:'sight', zh:'', en:'Missing place', lat:43.8, lon:87.6};
};
const at = p => p.lat != null ? p : (p.town && place(p.town)) || p;
const allIds = () => [...new Set([...Object.keys(PLACES), ...Object.keys(S.custom)])];
const amap = p => p.lat != null && !p.approx ? `https://uri.amap.com/marker?position=${p.lon},${p.lat}&name=${encodeURIComponent(p.zh || p.en)}&coordinate=wgs84&callnative=1` : `https://uri.amap.com/search?keyword=${encodeURIComponent(((p.town ? place(p.town).zh + ' ' : '') + (p.zh || p.en)))}&callnative=1`;
const gmap = p => p.lat != null && !p.approx ? `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((p.zh || p.en) + ' ' + (p.town ? place(p.town).zh : ''))}`;
const mapLinks = p => `<a href="${esc(amap(p))}" target="_blank" rel="noopener">Amap 高德</a><a href="${esc(gmap(p))}" target="_blank" rel="noopener">Google Maps</a>`;
const srcLink = k => SOURCES[k] ? `<a href="${esc(SOURCES[k][1])}" target="_blank" rel="noopener">Source</a>` : '';

/* ---------- offline routing on the simplified road network ---------- */
const N = [], ADJ = [], ED = [];
for (const [a, b, c, k, L, m, r, enc] of ROADS.e) {
  const g = []; let i = 0, la = 0, lo = 0, ze = 0;
  const nx = () => { let v = 0, s = 0, x; do { x = enc.charCodeAt(i++) - 63; v |= (x & 31) << s; s += 5; } while (x >= 32); return v & 1 ? ~(v >> 1) : v >> 1; };
  while (i < enc.length) { la += nx(); lo += nx(); ze += nx(); g.push([la / 1e4, lo / 1e4, ze * 10]); }
  const e = {a, b, c, k, km:L / 10, m:m / 10, r:ROADS.refs[r], g}; const n = ED.push(e) - 1;
  N[a] = g[0]; N[b] = g[g.length - 1]; (ADJ[a] ||= []).push([b, n]); (ADJ[b] ||= []).push([a, n]);
}
const nearest = p => { let b = 0, bd = 1e9; for (let i = 0; i < N.length; i++) if (N[i]) { const d = ((N[i][1] - p.lon) * .71) ** 2 + (N[i][0] - p.lat) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
const legCache = new Map();
const leg = (A, B, roads) => {
  const ban = [0, 'duku', 'yizhao', 'ahe'].map(k => k && !roads[k]);
  const key = [A.lat, A.lon, B.lat, B.lon, ban].join(); if (legCache.has(key)) return legCache.get(key);
  const s = nearest(A), t = nearest(B), pa = [A.lat, A.lon], pb = [B.lat, B.lon];
  const sa = dist(pa, N[s]) * 1.3, sb = dist(pb, N[t]) * 1.3, direct = dist(pa, pb) * 1.3;
  let res;
  const D = new Map([[s, 0]]), P = new Map(), heap = [[0, s]];
  const up = x => { let i = heap.push(x) - 1; while (i) { const j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
  const pop = () => { const top = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return top; };
  while (heap.length && direct > sa + sb) {
    const [d, u] = pop(); if (u === t) break; if (d > D.get(u)) continue;
    for (const [v, n] of ADJ[u]) { const e = ED[n]; if (ban[e.k]) continue; const nd = d + e.m; if (nd < (D.get(v) ?? 1e9)) { D.set(v, nd); P.set(v, [u, n]); up([nd, v]); } }
  }
  if (s === t || !P.has(t)) res = {km:direct, min:direct / (direct < 3 ? 25 : 40) * 60, g:[[...pa, null], [...pb, null]], refs:{}, k:[], rough:direct > 25};
  else {
    const seq = []; for (let u = t; u !== s;) { const [w, n] = P.get(u); seq.unshift([n, ED[n].b === u]); u = w; }
    const g = [], refs = {}, k = []; let q = 0, m = 0;
    for (const [n, f] of seq) { const e = ED[n], x = f ? e.g : [...e.g].reverse(); g.push(...(g.length ? x.slice(1) : x)); q += e.km; m += e.m; if (e.r) refs[e.r] = (refs[e.r] || 0) + e.km; if (e.k) k[e.k] = {in:k[e.k]?.in ?? m - e.m, out:m}; }
    if (sa > .3) g.unshift([...pa, null]); if (sb > .3) g.push([...pb, null]);
    res = {km:q + sa + sb, min:m + (sa + sb) / 30 * 60, g, refs, k};
  }
  legCache.set(key, res); return res;
};

/* ---------- a day, worked out ---------- */
const shown = s => !(s.needs && !S.roads[s.needs]) && !(s.unless && S.roads[s.unless]);
const stayPlace = i => { const d = S.days[i]; if (!d || !d.stay) return null; const h = S.hotel[d.id]?.pick, p = h && place(h); return p && p.lat != null ? p : place(d.stay[0]); };
const dateOf = i => S.start ? addD(parseD(S.start), i) : null;
let dayCache = new Map();
const day = i => {
  if (dayCache.has(i)) return dayCache.get(i);
  const d = S.days[i], stops = d.stops.map((s, n) => ({...s, n, pl:place(s.p)})).filter(shown), live = stops.filter(s => !s.off);
  let prev = i ? stayPlace(i - 1) : null, t = toMin(d.from), drive = 0, bus = 0, dk = 0, bk = 0; const refs = {}, g = [], legs = [], warn = [], on = {};
  const go = (to, kind) => {
    if (!prev) return null; const l = leg(at(prev), at(to), S.roads); const x = {...l, kind, dep:t};
    if (kind === 'walk') x.min = Math.max(l.km / 3.5 * 60, 5);
    legs.push(x);
    if (kind === 'drive') { drive += x.min; dk += x.km; for (const r in l.refs) refs[r] = (refs[r] || 0) + l.refs[r]; } else if (kind === 'bus') { bus += x.min; bk += x.km; }
    for (const q in x.k) { const w = x.k[q]; if (!w) continue; const enter = !on[q]; on[q] = 1;
      if (+q === 1 && t + w.out > 1140) warn[0] = (`You would leave the Duku Highway around ${hm(t + w.out)}. In 2026 the north section closed at 19:00.`);
      if (+q === 3 && enter && (t + w.in > 900 || t + w.in < 570)) warn.push(`You would join the Ahe Highway around ${hm(t + w.in)}. In summer 2026 cars could enter from 09:30 to 15:00.`); }
    g.push(x); t += x.min; return x;
  };
  for (const s of live) {
    const bus = s.bus || (s.busIf && !S.roads[s.busIf]);
    s.leg = go(s.pl, s.walk ? 'walk' : bus ? 'bus' : 'drive'); s.arr = t;
    if (s.pl.last && t > toMin(s.pl.last)) warn.push(`You reach ${s.pl.en} around ${hm(t)}. Plan to be there by ${s.pl.last}.`);
    t += +s.min || 0; s.dep = t; prev = s.pl;
  }
  const st = stayPlace(i); let end = null;
  if (st) { const l = go(st, d.stayBus ? 'bus' : 'drive'); end = {pl:st, leg:l, arr:t}; }
  const ref = st || (prev ? at(prev) : place('urumqi')), date = dateOf(i) || new Date(new Date().getFullYear(), S.month - 1, 15), sn = sun(ref.lat, ref.lon, date);
  if (end && end.leg?.kind === 'drive' && end.leg.km > 15 && t > sn.set + 30) warn.push(`You arrive around ${hm(t)}, after sunset at ${hm(sn.set)}. Leave earlier or drop a stop.`);
  if (drive > 420) warn.push(`${dur(drive)} of driving. Share the wheel and plan breaks.`);
  const zs = []; let top = null, acc = 0;
  for (const l of g) { const pts = l.g; for (let j = 0; j < pts.length; j++) { if (j) acc += dist(pts[j - 1], pts[j]); if (pts[j][2] != null) { zs.push([acc, pts[j][2]]); if (!top || pts[j][2] > top) top = pts[j][2]; } } }
  const r = {d, i, stops, live, end, legs, drive, bus, km:dk, bkm:bk, warn, refs, zs, len:acc, top, sun:sn, ref, start:i ? stayPlace(i - 1) : null, finish:t};
  dayCache.set(i, r); return r;
};

/* ---------- sun, climate, live weather ---------- */
const sun = (lat, lon, d) => {
  const n = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5), B = 2 * Math.PI / 365 * (n - 1 + .5);
  const eq = 229.18 * (.000075 + .001868 * Math.cos(B) - .032077 * Math.sin(B) - .014615 * Math.cos(2 * B) - .040849 * Math.sin(2 * B));
  const de = .006918 - .399912 * Math.cos(B) + .070257 * Math.sin(B) - .006758 * Math.cos(2 * B) + .000907 * Math.sin(2 * B);
  const h = Math.acos(Math.max(-1, Math.min(1, Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(de)) - Math.tan(lat * rad) * Math.tan(de)))) / rad;
  const noon = 720 - 4 * lon - eq + 480; return {rise:noon - 4 * h, set:noon + 4 * h};
};
const ELEV = p => N[nearest(p)][2];
const typical = (p, d) => {
  const st = CLIMATE.filter(s => p.lon < 82.2 && p.lat < 45 ? s.n === 'Yining' : s.n !== 'Yining').sort((a, b) => dist([a.la, a.lo], [p.lat, p.lon]) - dist([b.la, b.lo], [p.lat, p.lon]))[0];
  const k = d.getMonth() * 3 + Math.min(2, Math.floor((d.getDate() - 1) / 10)), z = ELEV(p), adj = -6.5 * (z - st.el) / 1000;
  return {hi:st.hi[k] + adj, lo:st.low[k] + adj, wet:st.wet[k], src:'typical', st:st.n, z, adj};
};
let WX = {}; try { WX = JSON.parse(store.get('xj-wx') || '{}'); } catch {}
const wkey = (p, d) => `${p.lat.toFixed(2)},${p.lon.toFixed(2)},${iso(d)}`;
const weather = i => {
  const x = day(i), d = dateOf(i), p = x.ref;
  if (d) { const w = WX[wkey(p, d)]; if (w && (w.src !== 'forecast' || Date.now() - w.t < 432e5)) return w; }
  return typical(p, d || new Date(2026, S.month - 1, 15));
};
let wxTok = 0;
const saveWx = tok => { store.set('xj-wx', JSON.stringify(WX)); if (tok !== wxTok) return; const el = document.activeElement; if (el?.matches?.('textarea,input:not([type=date]):not([type=checkbox]):not([type=radio])')) el.addEventListener('blur', render, {once:true}); else render(); };
const loadWx = async () => {
  if (!S.start || !navigator.onLine) return;
  const tok = ++wxTok, now = new Date(); now.setHours(0, 0, 0, 0);
  const rows = S.days.map((_, i) => ({p:day(i).ref, d:dateOf(i)}));
  const ask = async (list, url, src) => {
    const pts = [...new Map(list.map(r => [r.p.lat.toFixed(2) + r.p.lon.toFixed(2), r.p])).values()]; if (!pts.length) return [];
    const u = `${url}?latitude=${pts.map(p => p.lat.toFixed(3))}&longitude=${pts.map(p => p.lon.toFixed(3))}&elevation=${pts.map(ELEV)}&timezone=Asia%2FShanghai&daily=temperature_2m_max,temperature_2m_min,precipitation_sum`;
    let r = await fetch(u + src); if (r.status === 429 && /minut/i.test(await r.clone().text())) { await new Promise(f => setTimeout(f, 6e4)); if (tok !== wxTok) return []; r = await fetch(u + src); } if (!r.ok) throw 0; // free service: wait out its per-minute limit once
    const j = await r.json(); return (Array.isArray(j) ? j : [j]).map((v, n) => ({p:pts[n], v:v.daily}));
  };
  const soon = rows.filter(r => { const n = Math.round((r.d - now) / 864e5); return n >= 0 && n < 16; }), stale = soon.filter(r => { const w = WX[wkey(r.p, r.d)]; return !w || w.src !== 'forecast' || Date.now() - w.t > 108e5; });
  try {
    if (stale.length) for (const {p, v} of await ask(soon, 'https://api.open-meteo.com/v1/forecast', ',precipitation_probability_max,wind_speed_10m_max&forecast_days=16'))
      v.time.forEach((t, n) => { if (v.temperature_2m_max[n] != null) WX[wkey(p, parseD(t))] = {hi:v.temperature_2m_max[n], lo:v.temperature_2m_min[n], wet:v.precipitation_probability_max[n], mm:v.precipitation_sum[n], wind:v.wind_speed_10m_max[n], src:'forecast', t:Date.now()}; });
  } catch { /* typical or past values stay on screen */ }
  try {
    const far = rows.filter(r => (r.d - now) / 864e5 >= 15.5 && !WX[wkey(r.p, r.d)]);
    if (far.length) {
      const acc = {}, yrs = []; let y0 = now.getFullYear() - 1; const s = far[0].d, e = far[far.length - 1].d, off = n => new Date(n, s.getMonth(), s.getDate() - 3);
      while (yrs.length < 5) { if (addD(off(y0), 7 + (e - s) / 864e5) < addD(now, -7)) yrs.push(y0); y0--; }
      for (const y of yrs) { const a = off(y), b = addD(a, Math.round((e - s) / 864e5) + 6);
        for (const {p, v} of await ask(far, 'https://archive-api.open-meteo.com/v1/archive', `&start_date=${iso(a)}&end_date=${iso(b)}`)) for (const r of far) if (r.p.lat === p.lat && r.p.lon === p.lon) {
          const c = Math.round((r.d - s) / 864e5) + 3, o = acc[wkey(p, r.d)] ||= {h:[], l:[], w:[]};
          for (let n = c - 3; n <= c + 3; n++) if (v.temperature_2m_max[n] != null) { o.h.push(v.temperature_2m_max[n]); o.l.push(v.temperature_2m_min[n]); o.w.push(v.precipitation_sum[n] >= 1 ? 100 : 0); } } }
      const av = a => a.reduce((x, y) => x + y, 0) / a.length;
      for (const k in acc) if (acc[k].h.length) WX[k] = {hi:av(acc[k].h), lo:av(acc[k].l), wet:Math.round(av(acc[k].w)), src:'past', yrs:yrs.length};
    }
      } catch { /* offline or blocked */ }
  saveWx(tok);
};
const wxSrc = w => w.src === 'forecast' ? 'Live forecast, Open-Meteo' : w.src === 'past' ? `Average of these dates over the last ${w.yrs} years, Open-Meteo` : `Typical for ${S.start ? 'these dates' : MONTHS[S.month - 1]}, from the ${w.st} station${Math.abs(w.adj) > 1 ? ', adjusted for height' : ''}`;
const wear = w => w.lo < 3 ? 'Down jacket, hat and gloves early and late' : w.lo < 9 ? 'Warm jacket for morning and evening' : w.hi > 31 ? 'Hot: hat, water, shade at midday' : w.hi < 20 ? 'Fleece and a windproof shell' : 'T-shirt by day, light jacket after dark';
const deg = v => Math.round(v) + '°';

/* ---------- shared bits of markup ---------- */
const shields = (refs, min = 12) => Object.entries(refs).filter(([r, k]) => k >= min && /^[GS]\d+$/.test(r)).slice(0, 7).map(([r]) => `<span class="sh ${r[0] === 'S' && r !== 'S21' && r !== 'S12' && r !== 'S11' && r !== 'S20' ? 'S' : /^G\d{1,2}$|^G\d{4}$/.test(r) || r[0] === 'S' ? 'E' : ''}">${r}</span>`).join('');
const dl = i => { const d = dateOf(i); return d ? fmtD(d) : ''; };
const nav = () => {
  const L = [['trip', 'Whole trip'], ['food', 'Food'], ['stays', 'Stays'], ['weather', 'Weather'], ['prepare', 'Prepare']];
  $('#nav').innerHTML = L.map(([k, t]) => `<a href="#${k}"${view === k ? ' aria-current="page"' : ''}>${t}</a>`).join('');
  $('#t-zh').textContent = S.zh; $('#t-en').textContent = S.title; document.title = S.title;
  $('#undo').hidden = !undo.length; showSync(); $('#edit').textContent = editing ? 'Done' : 'Edit'; $('#edit').setAttribute('aria-pressed', editing);
};
const strip = () => {
  const el = $('#strip'), x = el.scrollLeft, Z0 = 200, Z1 = 3600, H = 100;
  el.innerHTML = S.days.map((d, i) => {
    const c = day(i), W = 200, z = v => H - 6 - (Math.max(v, Z0) - Z0) / (Z1 - Z0) * (H - 12); let pts = c.zs;
    if (pts.length < 2) { const e = ELEV(c.ref); pts = [[0, e], [1, e]]; }
    const L = pts[pts.length - 1][0] - pts[0][0] || 1, o = pts[0][0], every = Math.max(1, Math.floor(pts.length / 220));
    const path = pts.filter((_, n) => n % every === 0 || n === pts.length - 1).map(p => `${((p[0] - o) / L * W).toFixed(1)} ${z(p[1]).toFixed(1)}`).join('L');
    return `<a href="#day-${i + 1}" style="--g:${Math.max(Math.round(c.km + c.bkm), 40)}"${view === 'day' && cur === i ? ' aria-current="true"' : ''} aria-label="Day ${i + 1}, ${esc(d.en)}, ${km(c.km + c.bkm)} km">
      ${c.top > 2500 ? `<span class="pk">${(Math.round(c.top / 50) * 50).toLocaleString('en')} m</span>` : ''}<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="M0 ${H}L${path}L${W} ${H}Z"/></svg><span class="cap"><b>D${i + 1}</b> ${km(c.km + c.bkm)} km<br><span lang="zh">${esc(d.stay ? place(d.stay[0]).zh : '返程')}</span></span></a>`;
  }).join('');
  el.scrollLeft = x;
};
const roadSwitch = k => { const r = ROAD[k], on = S.roads[k]; return `<div class="sw"><div><b>${r.t}</b><span class="small">${r.d[on ? 0 : 1]}</span></div><div class="seg" role="group" aria-label="${r.t}"><button data-a="road" data-k="${k}" data-v="1" aria-pressed="${on}">${r.on}</button><button data-a="road" data-k="${k}" data-v="0" aria-pressed="${!on}">${r.off}</button></div></div>`; };
const dateForm = () => `<div class="fields"><label>Day 1 date<input type="date" id="f-start" data-c="start" value="${esc(S.start || '')}"></label>${S.start ? '' : `<label>Or just the month<select id="f-month" data-c="month">${MONTHS.map((m, i) => `<option value="${i + 1}"${S.month === i + 1 ? ' selected' : ''}>${m}</option>`).join('')}</select></label>`}
  ${editing ? `<label>Trip name<input id="f-title" data-c="title" value="${esc(S.title)}"></label><label>Chinese name<input id="f-zh" data-c="zh" value="${esc(S.zh)}"></label>` : ''}</div>`;

/* ---------- views ---------- */
let cur = 0, foodTown = 'all';
const vTrip = () => {
  const T = S.days.map((_, i) => day(i)), tk = T.reduce((a, c) => a + c.km, 0), td = T.reduce((a, c) => a + c.drive, 0), top = Math.max(...T.map(c => c.top || 0));
  const W = S.days.map((_, i) => weather(i));
  return `<h1>${esc(S.days.length)} days, ${km(tk)} km ${TX.around}</h1>
  <p class="lede">${S.start ? `${fmtD(dateOf(0), {day:'numeric', month:'long'})} to ${fmtD(dateOf(S.days.length - 1), {day:'numeric', month:'long', year:'numeric'})}. ` : ''}Pick a day for its stops, drive times, weather, meals and beds.</p>
  <dl class="figs"><div><dt>Driving</dt><dd>${Math.round(td / 60)} h</dd></div><div><dt>Longest drive</dt><dd>${dur(Math.max(...T.map(c => c.drive)))}<small>Day ${1 + T.findIndex(c => c.drive === Math.max(...T.map(c => c.drive)))}</small></dd></div><div><dt>Highest point</dt><dd>${(Math.round(top / 50) * 50).toLocaleString('en')} m</dd></div><div><dt>Days and nights</dt><dd>${deg(Math.max(...W.map(w => w.hi)))} to ${deg(Math.min(...W.map(w => w.lo)))}<small>warmest and coldest</small></dd></div></dl>
  ${S.start && !editing ? '' : dateForm()}
  ${S.start ? '' : `<p class="small" style="margin-top:8px">Set the arrival date to switch on day dates, the live forecast and booking deadlines. Until then the weather shown is typical for ${MONTHS[S.month - 1]}.</p>`}
  <h2>Day by day</h2>
  <ul class="days">${T.map((c, i) => { const w = W[i], p = S.days[i].stay; return `<li><a class="d" href="#day-${i + 1}"><span class="no">D${i + 1}${S.start ? `<small>${fmtD(dateOf(i), {day:'numeric', month:'short'})}</small>` : ''}</span><span class="ti">${esc(c.d.en)}<span class="sb"><span lang="zh">${esc(c.d.zh)}</span>${p ? `, night in ${esc(place(p[0]).en)}` : ''}</span></span><span class="rt">${km(c.km + c.bkm)} km, ${dur(c.drive + c.bus)}<span>${deg(w.lo)} to ${deg(w.hi)}</span></span></a>${editing ? `<div class="ed"><button class="sm" data-a="dayup" data-i="${i}" ${i ? '' : 'disabled'}>Move up</button><button class="sm" data-a="daydn" data-i="${i}" ${i < T.length - 1 ? '' : 'disabled'}>Move down</button><button class="sm" data-a="dayadd" data-i="${i}">Add a day after</button><button class="sm x" data-a="daydel" data-i="${i}">Delete day</button></div>` : ''}</li>`; }).join('')}</ul>
  <h2>Roads and tickets that can change the plan</h2><p class="small">Flip a switch and the route, distance and times update everywhere.</p>${Object.keys(ROAD).filter(k => S.days.some(d => DAYROAD(d).includes(k))).map(roadSwitch).join('')}`;
};
const pinKind = p => ['gate', 'transport', 'road', 'food', 'stay'].includes(p.t) ? p.t : p.t === 'city' ? 'stay' : '';
const legTxt = l => l ? `<li class="leg ${l.kind}">${l.kind === 'walk' ? 'Walk' : l.kind === 'bus' ? 'Park shuttle' : 'Drive'} ${km(l.km)} km, ${dur(Math.max(l.min, 5))}${l.rough ? ' (estimate, no mapped road)' : ''}</li>` : '';
const foodFor = i => {
  const c = day(i), pts = c.legs.flatMap(l => l.g.filter((_, n) => n % 3 === 0)), near = Object.keys(TOWNS).filter(t => { const p = TOWNS[t]; return c.d.stay?.[0] === t || (c.start && dist([c.start.lat, c.start.lon], [p.lat, p.lon]) < 12) || pts.some(q => dist(q, [p.lat, p.lon]) < 9); });
  const order = t => c.d.stay?.[0] === t ? 1 : 0;
  return allIds().map(place).filter(p => p.t === 'food' && (near.includes(p.town) || p.town === c.d.stay?.[0])).sort((a, b) => (order(a.town) - order(b.town)) || !!S.food[b.id] - !!S.food[a.id]);
};
const foodRow = p => `<li class="${S.food[p.id] ? 'on' : ''}"><input type="checkbox" id="fd-${esc(p.id)}" data-c="food" data-k="${esc(p.id)}"${S.food[p.id] ? ' checked' : ''} aria-label="Shortlist ${esc(p.en)}"><div><label for="fd-${esc(p.id)}" class="nm">${esc(p.en)} <span lang="zh">${esc(p.zh)}</span></label><p>${esc(p.dish || '')}${p.cost ? `, ${esc(p.cost)} a head` : ''}${p.note ? `. ${esc(p.note)}` : ''}</p><p class="links">${mapLinks(p)}${srcLink(p.src)}${editing ? `<button data-a="pedit" data-p="${esc(p.id)}">Edit</button>` : ''}</p></div><div class="r">${esc(place(p.town).en)}</div></li>`;
const stayRows = i => {
  const d = S.days[i], h = S.hotel[d.id] || {}; if (!d.stay) return '';
  const L = allIds().map(place).filter(p => p.t === 'stay' && p.town === d.stay[0]);
  return `<ul class="rows">${L.map(p => `<li class="${h.pick === p.id ? 'on' : ''}"><input type="radio" name="h-${esc(d.id)}" id="h-${esc(d.id + p.id)}" data-c="hotel" data-d="${esc(d.id)}" value="${esc(p.id)}"${h.pick === p.id ? ' checked' : ''}><div><label for="h-${esc(d.id + p.id)}" class="nm">${esc(p.en)} <span lang="zh">${esc(p.zh)}</span></label><p>${esc(p.note || '')}</p><p class="links">${mapLinks(p)}${srcLink(p.src)}${editing ? `<button data-a="pedit" data-p="${esc(p.id)}">Edit</button>` : ''}</p></div><div class="r">${h.pick === p.id && h.booked ? 'Booked' : ''}</div></li>`).join('') || '<li><span></span><p>No places listed for this town yet. Add the one you booked.</p></li>'}</ul>
  <div class="btns">${h.pick ? `<label class="chk" style="border:0"><input type="checkbox" id="bk-${esc(d.id)}" data-c="booked" data-d="${esc(d.id)}"${h.booked ? ' checked' : ''}><b>Booked</b></label><button class="sm" data-a="unpick" data-d="${esc(d.id)}">Clear choice</button>` : ''}<button class="sm" data-a="addstay" data-t="${esc(d.stay[0])}">Add a stay</button></div>`;
};
const vDay = () => {
  const i = cur, c = day(i), d = c.d, w = weather(i), fromN = c.start ? place(S.days[i - 1].stay[0]) : null, toN = d.stay ? place(d.stay[0]) : null;
  const pass = c.top && c.top - ELEV(c.ref) > 700 ? c.top : null;
  let n = 0;
  const li = s => {
    const p = s.pl, k = s.n, last = d.stops.length - 1;
    return `${s.off ? '' : legTxt(s.leg)}<li class="${s.off ? 'off' : ''}"><span class="pin ${pinKind(p)}">${s.off ? '' : ++n}</span><div class="st"><div class="nm">${esc(p.en)}<span lang="zh">${esc(p.zh)}</span></div>${s.off ? '<span class="tag">Not in plan</span>' : `<time>${hm(s.arr)}${s.min ? ` <small>stay ${dur(s.min)}</small>` : ''}</time>`}</div>
    ${p.note || p.price || s.note ? `<p class="more">${s.note ? `<b>${esc(s.note)}</b> ` : ''}${esc(p.note || '')}${p.price ? ` ${esc(p.price)}` : ''}</p>` : ''}
    <p class="links">${mapLinks(p)}<button data-a="show" data-p="${esc(p.id)}">Show on map</button>${srcLink(p.src)}${s.opt ? `<button data-a="toggle" data-n="${k}">${s.off ? 'Add to plan' : 'Skip this stop'}</button>` : ''}</p>
    ${p.approx ? '<p class="small">Pin position is approximate.</p>' : ''}
    ${editing ? `<div class="ed"><label>Minutes <input type="number" id="mn-${k}" min="0" step="5" data-c="min" data-n="${k}" value="${+s.min || 0}"></label><button class="sm" data-a="up" data-n="${k}" ${k ? '' : 'disabled'}>Up</button><button class="sm" data-a="down" data-n="${k}" ${k < last ? '' : 'disabled'}>Down</button><label>Move to <select id="mv-${k}" data-c="move" data-n="${k}">${S.days.map((_, q) => `<option value="${q}"${q === i ? ' selected' : ''}>Day ${q + 1}</option>`).join('')}</select></label><button class="sm" data-a="pedit" data-p="${esc(p.id)}">Edit details</button><button class="sm x" data-a="del" data-n="${k}">Remove</button></div>` : ''}</li>`;
  };
  const books = GUIDE.book.filter(b => b.day === d.id), foods = foodFor(i);
  return `<div class="sign"><div><div><p class="dt">Day ${i + 1}${S.start ? `, ${fmtD(dateOf(i), {weekday:'long', day:'numeric', month:'long'})}` : ''}</p><h1 lang="zh">${fromN && toN && fromN.id !== toN.id ? `${esc(fromN.zh)} 至 ${esc(toN.zh)}` : esc(d.zh)}</h1><p class="en">${esc(d.en)}</p></div>
    <svg class="arrow" viewBox="0 0 46 64" aria-hidden="true"><path d="M23 2 43 25H31v37H15V25H3z" fill="#fff"/></svg>${shields(c.refs) ? `<div class="shields">${shields(c.refs)}</div>` : ''}</div></div>
  <dl class="figs"><div><dt>Drive</dt><dd>${km(c.km)} km<small>${dur(c.drive)} at the wheel</small></dd></div><div><dt>${c.bus ? 'Park shuttle' : 'Leave'}</dt><dd>${c.bus ? dur(c.bus) : hm(toMin(d.from))}${c.bus ? `<small>leave at ${hm(toMin(d.from))}</small>` : ''}</dd></div><div><dt>${d.stay ? 'Reach your bed' : 'Arrive'}</dt><dd>${hm(d.stay ? c.end.arr : c.finish)}<small>sunset ${hm(c.sun.set)}</small></dd></div><div><dt>Highest point</dt><dd>${c.top ? (Math.round(c.top / 50) * 50).toLocaleString('en') + ' m' : 'n/a'}</dd></div></dl>
  ${[...new Set(c.warn)].map(x => `<p class="warn">${esc(x)}</p>`).join('')}
  ${DAYROAD(d).map(roadSwitch).join('')}
  ${editing ? `<div class="fields"><label>Leave at<input type="time" id="d-from" data-c="dfrom" value="${esc(d.from)}"></label><label>Title<input id="d-en" data-c="den" value="${esc(d.en)}"></label><label>Chinese title<input id="d-zh" data-c="dzh" value="${esc(d.zh)}"></label><label class="w">Notes<textarea id="d-note" data-c="dnote">${esc(d.note)}</textarea></label><div class="w btns" style="margin:0"><button class="sm" data-a="town">Change overnight town</button>${d.stay ? '<button class="sm" data-a="nostay">No overnight</button>' : ''}</div></div>` : d.note ? `<p class="note">${esc(d.note)}</p>` : ''}
  <h2>Plan</h2>
  <ol class="road">${c.start ? `<li><span class="pin home" aria-hidden="true"></span><div class="st"><div class="nm">Leave ${esc(c.start.en)}<span lang="zh">${esc(c.start.zh)}</span></div><time>${hm(toMin(d.from))}</time></div></li>` : ''}${c.stops.map(li).join('')}${c.end ? `${legTxt(c.end.leg)}<li><span class="pin stay" aria-hidden="true"></span><div class="st"><div class="nm">${esc(c.end.pl.en)}<span lang="zh">${esc(c.end.pl.zh)}</span></div><time>${hm(c.end.arr)}</time></div></li>` : ''}</ol>
  <div class="btns"><button data-a="addstop">Add a stop</button></div>
  <h2>Weather${toN ? ` in ${esc(toN.en)}` : ''}</h2>
  <p class="wxl"><b>${deg(w.lo)} to ${deg(w.hi)}</b><span>${w.src === 'forecast' ? `${Math.round(w.wet ?? 0)}% chance of rain${w.wind ? `, wind to ${Math.round(w.wind)} km/h` : ''}` : `Rain on about ${w.wet}% of days`}</span><span>Sunrise ${hm(c.sun.rise)}, sunset ${hm(c.sun.set)}</span></p>
  <p>${wear(w)}.${pass ? ` Up at ${(Math.round(pass / 50) * 50).toLocaleString('en')} m it will be roughly ${deg(w.hi - 6.5 * (pass - ELEV(c.ref)) / 1000)} at midday.` : ''}</p><p class="small">${wxSrc(w)}. Times are Beijing time.</p>
  ${books.length ? `<h2>Book for this day</h2><ul class="cols"><li>${books.map(bookRow).join('')}</li></ul>` : ''}
  ${d.stay ? `<h2>Where to sleep in ${esc(toN.en)}</h2>${stayRows(i)}` : ''}
  ${foods.length ? `<h2>Where to eat along the way</h2><p class="small">Tick a place to shortlist it.</p><ul class="rows">${foods.map(foodRow).join('')}</ul>` : '<h2>Where to eat along the way</h2><p>Nothing listed near this route.</p>'}
  <div class="btns"><button class="sm" data-a="addfood" data-t="${esc(d.stay?.[0] || 'urumqi')}">Add a place to eat</button></div>
  <div class="btns" style="margin-top:32px;justify-content:space-between">${i ? `<button data-a="goto" data-i="${i - 1}">Day ${i}</button>` : '<span></span>'}${i < S.days.length - 1 ? `<button class="go" data-a="goto" data-i="${i + 1}">Day ${i + 2}</button>` : ''}</div>`;
};
const bookRow = b => {
  const i = S.days.findIndex(d => d.id === b.day), due = i >= 0 && S.start ? addD(dateOf(i), -b.lead) : null;
  return `<div style="border-top:1px solid var(--line);padding:10px 0"><label class="chk" style="border:0;padding:0"><input type="checkbox" id="${b.id}" data-c="done" data-k="${b.id}"${S.done[b.id] ? ' checked' : ''}><span><b>${esc(b.t)}</b></span></label><p style="font-size:15px;margin:3px 0 0 32px">${due ? `<b>By ${fmtD(due)}.</b> ` : `<b>${b.lead === 1 ? 'The day before' : b.lead + ' days ahead'}.</b> `}${esc(b.d)}</p><p class="links" style="margin-left:32px">${srcLink(b.src)}<label style="display:flex;gap:8px;align-items:center;font-weight:600">Who <input id="w-${b.id}" data-c="who" data-k="${b.id}" value="${esc(S.who[b.id] || '')}" style="min-height:36px;padding:3px 8px;width:150px" placeholder="Name"></label></p></div>`;
};
const vFood = () => {
  const L = allIds().map(place).filter(p => p.t === 'food'), towns = Object.keys(TOWNS).filter(t => L.some(p => p.town === t)), tl = S.days.map(d => d.stay?.[0]);
  const f = L.filter(p => foodTown === 'all' || (foodTown === 'pick' ? S.food[p.id] : p.town === foodTown)), g = [...new Set(f.map(p => p.town))].sort((a, b) => TOWNS_ORDER.indexOf(a) - TOWNS_ORDER.indexOf(b));
  return `<h1>Places to eat, town by town</h1><p class="lede">Tick the ones you like and they rise to the top of that day. Names come from listing sites, so check they are open before you drive over.</p>
  <div class="chips" role="group" aria-label="Filter by town"><button data-a="ft" data-t="all" aria-pressed="${foodTown === 'all'}">All towns</button><button data-a="ft" data-t="pick" aria-pressed="${foodTown === 'pick'}">Shortlist (${L.filter(p => S.food[p.id]).length})</button>${towns.map(t => `<button data-a="ft" data-t="${t}" aria-pressed="${foodTown === t}">${esc(TOWNS[t].en)}</button>`).join('')}</div>
  ${g.map(t => { const ds = tl.map((x, i) => x === t ? i + 1 : 0).filter(Boolean); return `<h2>${esc(place(t).en)} <span lang="zh">${esc(place(t).zh)}</span>${ds.length ? ` <span class="small">night${ds.length > 1 ? 's' : ''} of Day ${ds.join(' and ')}</span>` : ''}</h2><ul class="rows">${f.filter(p => p.town === t).map(foodRow).join('')}</ul>`; }).join('') || '<p>Nothing on the shortlist yet. Tick a place in any town to add it.</p>'}
  <div class="btns"><button data-a="addfood" data-t="${esc(TOWNS[foodTown] ? foodTown : 'urumqi')}">Add a place to eat</button></div>
  <h2>What to order</h2><ul class="dish">${DISHES.map(d => `<li><b lang="zh">${esc(d[0])}</b><strong>${esc(d[1])}.</strong> ${esc(d[2])}</li>`).join('')}</ul>`;
};
const TOWNS_ORDER = ['urumqi', 'nalati', 'tekes', 'zhaosu', 'xiatav', 'yining', 'qingshuihe', 'sayram', 'jinghe', 'kuitun', 'urho', 'burqin', 'hemu', 'altay'];
const vStays = () => {
  const nights = S.days.map((d, i) => [d, i]).filter(([d]) => d.stay), b = nights.filter(([d]) => S.hotel[d.id]?.booked).length;
  return `<h1>${nights.length} nights, ${b ? `${b} booked` : 'none booked yet'}</h1><p class="lede">${TX.staysLede}</p>
  ${nights.map(([d, i]) => `<h2>Night ${i + 1}, ${esc(place(d.stay[0]).en)} <span lang="zh">${esc(place(d.stay[0]).zh)}</span>${S.start ? ` <span class="small">${dl(i)}</span>` : ''}</h2>${stayRows(i)}`).join('')}
  <p class="small" style="margin-top:28px">${TX.foreign}</p>`;
};
const tcol = t => t < 5 ? '#4a7fc9' : t < 12 ? '#3f9fb5' : t < 19 ? '#5aa469' : t < 26 ? '#e0b22c' : t < 32 ? '#e58326' : '#d3412c';
const vWx = () => {
  const W = S.days.map((_, i) => ({w:weather(i), c:day(i)})), a = Math.floor(Math.min(...W.map(x => x.w.lo)) / 5) * 5 - 6, b = Math.ceil(Math.max(...W.map(x => x.w.hi)) / 5) * 5 + 6, X = v => (v - a) / (b - a) * 100;
  const kinds = [...new Set(W.map(x => x.w.src))], cold = W.reduce((m, x) => x.w.lo < m.w.lo ? x : m), hot = W.reduce((m, x) => x.w.hi > m.w.hi ? x : m), nm = x => place(x.c.d.stay ? x.c.d.stay[0] : 'urumqi').en;
  return `<h1>Pack for ${deg(cold.w.lo)} nights in ${esc(nm(cold))} and ${deg(hot.w.hi)} days in ${esc(nm(hot))}</h1>
  <p class="lede">${S.start ? 'The live forecast appears 16 days before each date and refreshes whenever you open this page online.' : `Showing what is typical for ${MONTHS[S.month - 1]}. Set the arrival date for exact dates and the live forecast.`}</p>${dateForm()}
  <div class="wx" style="margin-top:26px"><span class="h">Day</span><span class="h c2">Overnight</span><span class="h">Night low to day high</span><span class="h">Rain</span><span class="h c5">Sun up, down</span>
  ${W.map(({w, c}, i) => `<a href="#day-${i + 1}" style="font-weight:700">Day ${i + 1}<span class="small">${dl(i)}</span></a><span class="c2">${esc(nm({c}))}</span><span style="padding:4px 0"><span class="bar"><i style="left:${X(w.lo)}%;width:${X(w.hi) - X(w.lo)}%;background:linear-gradient(90deg,${tcol(w.lo)},${tcol(w.hi)})"></i><b style="right:${100 - X(w.lo)}%;padding-right:7px">${deg(w.lo)}</b><b style="left:${X(w.hi)}%;padding-left:7px">${deg(w.hi)}</b></span></span><span>${Math.round(w.wet ?? 0)}%</span><span class="c5">${hm(c.sun.rise)}, ${hm(c.sun.set)}</span>`).join('')}</div>
  <p class="small" style="margin-top:14px;max-width:75ch">${kinds.includes('forecast') ? 'Days in range use the Open-Meteo forecast; rain is the chance on that day. ' : ''}${kinds.includes('past') ? 'Later days average the same week over the last five years from Open-Meteo; rain is the share of days with 1 mm or more. ' : ''}${kinds.includes('typical') ? 'Typical values come from NOAA weather stations since 2006, adjusted by 6.5° per 1,000 m of height. ' + TX.cold : ''}Sun times are Beijing time.</p>
  <h2>On the high passes</h2><ul class="cols">${W.filter(({c}) => c.top > 1900 && c.top - ELEV(c.ref) > 700).map(({w, c}) => `<li style="border-top:1px solid var(--line);padding:10px 0"><b>Day ${c.i + 1}, ${(Math.round(c.top / 50) * 50).toLocaleString('en')} m</b><br>About ${deg(w.hi - 6.5 * (c.top - ELEV(c.ref)) / 1000)} at midday. Wind makes it feel colder.</li>`).join('')}</ul>`;
};
const vPrep = () => `<h1>Before you go</h1><p class="lede">Bookings, papers, packing and the numbers to call. Ticks are saved${VAULT.on ? ' for everyone in the group' : ' on this phone'}.</p>
  <h2>Book ahead</h2><div class="cols">${GUIDE.book.filter(b => S.days.some(d => d.id === b.day)).map(bookRow).join('')}</div>
  <h2>${TX.askTitle}</h2><ul class="cols">${GUIDE.ask.map((q, i) => `<li><label class="chk"><input type="checkbox" id="q${i}" data-c="done" data-k="q${i}"${S.done['q' + i] ? ' checked' : ''}><span>${esc(q)}</span></label></li>`).join('')}</ul>
  <h2>Ticket prices per person, 2026</h2><table class="stack"><thead><tr><th>Place</th><th>Standard</th><th>Upgrade</th><th></th></tr></thead><tbody>${GUIDE.prices.map(p => `<tr><td><b>${esc(p[1])}</b></td><td>${esc(p[2])}</td><td>${esc(p[3])}</td><td>${srcLink(p[4])}</td></tr>`).join('')}</tbody></table><p class="small" style="margin-top:8px">${TX.package}</p>
  <h2>Papers for foreign visitors</h2><ul class="cols t">${TX.papers.map(x => `<li><p>${x}</p></li>`).join('')}<li><p class="links">${srcLink('permit')}</p></li></ul>
  <h2>Packing list</h2><div class="cols">${Object.entries(GUIDE.pack).map(([t, L]) => `<div><h3>${t}</h3>${L.map(([k, x]) => `<label class="chk"><input type="checkbox" id="${k}" data-c="done" data-k="${k}"${S.done[k] ? ' checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div>`).join('')}
  <div><h3>Your own items</h3>${S.packing.map((x, i) => `<div style="display:flex;gap:8px;align-items:center"><label class="chk" style="flex:1"><input type="checkbox" id="pk${i}" data-c="done" data-k="own:${esc(x)}"${S.done['own:' + x] ? ' checked' : ''}><span>${esc(x)}</span></label><button class="sm x" data-a="pkdel" data-i="${i}">Remove</button></div>`).join('')}<form data-f="pk" style="display:flex;gap:8px;margin-top:8px"><input id="pk-new" aria-label="New item" placeholder="Add an item"><button>Add</button></form></div></div>
  <h2>Good to know</h2><div class="cols">${GUIDE.know.map(([t, L]) => `<div><h3>${t}</h3><ul class="t">${L.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div>
  <h2>Useful phrases</h2><table class="stack"><thead><tr><th>English</th><th>Chinese</th><th>Uyghur</th><th>Kazakh</th></tr></thead><tbody>${GUIDE.phrases.map(p => `<tr><td>${esc(p[0])}</td><td><b lang="zh" style="font-size:18px">${esc(p[1])}</b> ${esc(p[2])}</td><td>${p[3] ? `${esc(p[3])}` : ''}</td><td>${esc(p[4])}</td></tr>`).join('')}</tbody></table>
  <h2>Emergency numbers</h2><div class="sos">${GUIDE.sos.map(([n, t]) => `<a href="tel:${n}"><b>${n}</b>${esc(t)}</a>`).join('')}</div>`;

/* ---------- map ---------- */
const B = window.RELIEF;
const map = L.map('map', {zoomControl:false, minZoom:5, maxZoom:17, maxBounds:L.latLngBounds(B).pad(.25), zoomSnap:.25, attributionControl:true, preferCanvas:false});
map.attributionControl.setPrefix(false).addAttribution('Roads © OpenStreetMap contributors. Terrain: Mapzen, AWS');
L.control.zoom({position:'bottomright'}).addTo(map);
const relief = L.imageOverlay(VAULT.root + 'assets/relief.webp', B).addTo(map), lay = L.layerGroup().addTo(map), roadsL = L.layerGroup();
{ const cv = L.canvas({padding:.3}); for (const e of ED) if (e.c < 5) L.polyline(e.g.map(p => [p[0], p[1]]), {renderer:cv, color:'#fff', weight:e.c < 2 ? 2.4 : 1.5, opacity:.85, interactive:false}).addTo(roadsL); }
map.on('zoomend', () => map.getZoom() >= 7.75 ? roadsL.addTo(map) : roadsL.remove());
const streets = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19});
const Ctl = L.Control.extend({options:{position:'topleft'}, onAdd() {
  const el = L.DomUtil.create('div', 'leaflet-bar ctl'); el.innerHTML = `<button data-a="fit">Fit route</button><button data-a="streets">Street map</button><button data-a="me">Where am I</button>`; L.DomEvent.disableClickPropagation(el); return el; }});
new Ctl().addTo(map);
let meL; map.on('locationfound', e => { meL?.remove(); meL = L.circleMarker(e.latlng, {radius:9, color:'#fff', weight:3, fillColor:'#1a7bff', fillOpacity:1}).addTo(map); map.setView(e.latlng, Math.max(map.getZoom(), 10)); }).on('locationerror', () => toast('Location is off. Allow it for this site in your browser settings.'));
let bounds = null, marks = {}, lastFit = '';
const icon = (cls, txt, s = 30) => L.divIcon({className:'', html:`<div class="mk ${cls}" style="min-width:${s}px;height:${s}px">${txt}</div>`, iconSize:[s, s], iconAnchor:[s / 2, s / 2], popupAnchor:[0, -s / 2]});
const pop = p => `<b>${esc(p.en)}</b><br><span lang="zh">${esc(p.zh)}</span>${p.dish ? `<br>${esc(p.dish)}` : ''}<br>${mapLinks(p).replace('</a><a', '</a>, <a')}`;
const label = p => { const z = (p.zh || '').split('（')[0], e = p.en.split(/,| \(/)[0]; return z ? `${esc(z)}<br><small>${esc(e)}</small>` : esc(e); };
const drawMap = () => {
  if (!$('#main').classList.contains('split')) return;
  map.invalidateSize(); lay.clearLayers(); marks = {}; bounds = L.latLngBounds([]);
  const line = (i, on) => day(i).legs.forEach(l => { const g = l.g.map(p => [p[0], p[1]]), bus = l.kind === 'bus';
    L.polyline(g, {color:'#fff', weight:on ? 8 : 6, opacity:on ? 1 : .8, interactive:false}).addTo(lay);
    L.polyline(g, {color:on ? '#d92f27' : '#0a56a8', weight:on ? 4.5 : 3, opacity:on ? 1 : .75, dashArray:bus ? '3 8' : null}).on('click', () => { location.hash = 'day-' + (i + 1); }).bindTooltip(`Day ${i + 1}: ${km(day(i).km + day(i).bkm)} km`, {sticky:true}).addTo(lay); if (on) g.forEach(p => bounds.extend(p)); });
  const mark = (p, cls, txt, s, z = 0, tip) => { const q = at(p); if (q.lat == null) return; const m = L.marker([q.lat, q.lon], {icon:icon(cls, txt, s), zIndexOffset:z, title:p.en, alt:p.en}).bindPopup(pop(p)).addTo(lay); if (tip) m.bindTooltip(label(p), {permanent:true, direction:tip, offset:tip === 'right' ? [s / 2, 0] : tip === 'left' ? [-s / 2, 0] : [0, s / 2 * (tip === 'top' ? -1 : 1)], className:'lb'}); marks[p.id] = m; bounds.extend([q.lat, q.lon]); };
  const foods = L2 => L2.filter(p => p.lat != null).forEach(p => mark(p, 'food', '食', 24, S.food[p.id] ? 300 : 0));
  if (view === 'day') {
    S.days.forEach((_, i) => i !== cur && line(i, false)); line(cur, true); const c = day(cur); let n = 0;
    foods(foodFor(cur)); allIds().map(place).filter(p => p.t === 'stay' && p.town === c.d.stay?.[0] && p.lat != null && p.id !== S.hotel[c.d.id]?.pick).forEach(p => mark(p, 'stay dim', '宿', 22));
    bounds = L.latLngBounds([]); c.legs.forEach(l => l.g.forEach(p => bounds.extend([p[0], p[1]])));
    if (c.start) mark(c.start, 'stay', '', 16, 400);
    if (c.end) mark(c.end.pl, 'stay', '宿', 30, 500, c.live.length ? 'bottom' : 'right');
    const placed = []; for (const s of c.live) { n++; const q = at(s.pl), close = placed.some(z => dist(z, [q.lat, q.lon]) < Math.max(c.km + c.bkm, 25) / 14) || (c.end && dist([c.end.pl.lat, c.end.pl.lon], [q.lat, q.lon]) < (c.km + c.bkm) / 20); mark(s.pl, pinKind(s.pl), n, 30, 900 - n, close ? null : placed.length % 2 ? 'left' : 'right'); placed.push([q.lat, q.lon]); }
  } else {
    S.days.forEach((_, i) => line(i, true));
    if (view === 'food') foods(allIds().map(place).filter(p => p.t === 'food' && (foodTown === 'all' || p.town === foodTown || (foodTown === 'pick' && S.food[p.id]))));
    if (view === 'stays') allIds().map(place).filter(p => p.t === 'stay' && p.lat != null).forEach(p => mark(p, Object.values(S.hotel).some(h => h.pick === p.id) ? 'stay' : 'stay dim', '宿', 24));
    const seen = {}; S.days.forEach((d, i) => { if (d.stay) (seen[d.stay[0]] ||= []).push(i + 1); });
    if (view === 'trip') S.days.forEach((_, i) => day(i).live.forEach(s => { if (!seen[s.p] && !s.pl.town) { const q = at(s.pl); marks[s.p] = L.marker([q.lat, q.lon], {icon:icon(pinKind(s.pl), '', 13), title:s.pl.en, alt:s.pl.en}).bindPopup(pop(s.pl)).addTo(lay); } }));
    const dir = {urumqi:'bottom', nalati:'right', zhaosu:'bottom', yining:'left', kuitun:'top', burqin:'left', hemu:'top', altay:'right', tekes:'right', xiatav:'left', sayram:'right', qingshuihe:'left', jinghe:'top'};
    for (const t in seen) mark(place(t), 'stay', seen[t].map((n, i, a) => i ? (n - a[i - 1] === 1 ? '-' : ', ') + n : n).join(''), 28, 800, dir[t] || 'right');
  }
  const f = [view, cur, foodTown, S.days.length, S.roads.duku, S.roads.yizhao, S.roads.ahe].join(); if (f !== lastFit) { lastFit = f; fit(); }
};
const fit = () => { let b = bounds; if (view === 'food' && TOWNS[foodTown]) { map.setView([TOWNS[foodTown].lat, TOWNS[foodTown].lon], 11); return; } if (b?.isValid()) map.fitBounds(b, {padding:[34, 44], maxZoom:12, animate:false});
  const v = map.getBounds(), y = la => map.project([la, 85]).y, gap = Math.min(y(v.getSouth()) - y(B[0][0]), y(v.getNorth()) - y(B[1][0])); if (gap > 0) map.panBy([0, -gap], {animate:false}); }; // do not show blank map below the relief image

/* ---------- dialogs ---------- */
const dlg = $('#dlg'); let form = null, pick = null;
const open = h => { dlg.innerHTML = h; if (!dlg.open) dlg.showModal(); };
const TYPES = [['sight', 'Sight'], ['gate', 'Gate or ticket office'], ['transport', 'Transport or fuel'], ['food', 'Food'], ['stay', 'Hotel or guesthouse'], ['city', 'Town']];
const finder = (title, q, on, extra = '') => {
  form = {finder:on, title, extra};
  open(`<h2>${title}</h2><label>Search by English or Chinese name<input id="q" value="${esc(q)}" autocomplete="off"></label><ul id="res"></ul>${extra}<div class="btns"><button data-a="newplace">Create a new place</button><button data-a="close">Cancel</button></div>`); results();
};
const results = () => {
  const q = $('#q').value.trim().toLowerCase(), town = form.finder === 'town', here = day(cur).ref;
  const ids = town ? [...Object.keys(TOWNS), ...Object.keys(S.custom).filter(i => S.custom[i].t === 'city')] : [...allIds().filter(i => place(i).t !== 'stay' && place(i).lat != null), ...Object.keys(TOWNS)];
  const L = [...new Set(ids)].map(place).filter(p => !q || (p.en + ' ' + p.zh).toLowerCase().includes(q)).map(p => ({p, d:dist([here.lat, here.lon], [p.lat, p.lon])})).sort((a, b) => a.d - b.d).slice(0, 30);
  $('#res').innerHTML = L.map(({p, d}) => `<li><button data-a="choose" data-p="${esc(p.id)}">${esc(p.en)} <span lang="zh">${esc(p.zh)}</span> <span>${km(d)} km away</span></button></li>`).join('') || '<li>No match. Create it as a new place below.</li>';
};
const pform = (p, then) => {
  form = {place:p.id || null, then};
  open(`<h2>${p.id ? 'Edit place' : 'New place'}</h2><form data-f="place" class="g"><label>English name<input id="p-en" value="${esc(p.en)}" required></label><label>Chinese name<input id="p-zh" value="${esc(p.zh)}"></label>
  <label>Type<select id="p-t">${TYPES.map(([k, t]) => `<option value="${k}"${p.t === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label>Near town<select id="p-town"><option value="">None</option>${[...Object.keys(TOWNS), ...Object.keys(S.custom).filter(i => S.custom[i].t === 'city')].map(t => `<option value="${esc(t)}"${p.town === t ? ' selected' : ''}>${esc(place(t).en)}</option>`).join('')}</select></label>
  <label class="w">Position as latitude, longitude<input id="p-ll" value="${p.lat != null ? `${(+p.lat).toFixed(5)}, ${(+p.lon).toFixed(5)}` : ''}" placeholder="43.3268, 84.0010" inputmode="text"></label><p class="w"><button type="button" class="sm" data-a="pickmap">Pick on the map</button> <span class="small">Leave it empty for food and hotels to use the town centre.</span></p>
  <label class="w">Notes<textarea id="p-note">${esc(p.note)}</textarea></label><label>Price<input id="p-price" value="${esc(p.price || p.cost)}"></label><label>What to order<input id="p-dish" value="${esc(p.dish)}"></label>
  <p class="w warn" id="p-err" hidden></p><div class="btns w" style="margin:0"><button class="go">Save place</button><button type="button" data-a="close">Cancel</button>${p.id && S.custom[p.id] && PLACES[p.id] ? '<button type="button" class="x" data-a="preset">Restore original</button>' : ''}</div></form>`);
};
const readForm = () => { const v = i => $('#p-' + i).value.trim(), m = v('ll').match(/^(-?\d+(?:\.\d+)?)\s*[,，\s]\s*(-?\d+(?:\.\d+)?)$/), t = v('t'); const o = {t, en:v('en'), zh:v('zh'), town:v('town') || undefined, note:v('note'), dish:v('dish') || undefined, [t === 'food' ? 'cost' : 'price']:v('price') || undefined, approx:undefined}; if (m) { o.lat = +m[1]; o.lon = +m[2]; } return {o, bad:v('ll') && (!m || Math.abs(+m[1]) > 90 || Math.abs(+m[2]) > 180)}; };
const stopFromNew = id => { const d = S.days[cur]; d.stops.push({p:id, min:60}); };
const code = async s => { const st = new Blob([s]).stream().pipeThrough(new CompressionStream('deflate-raw')), b = new Uint8Array(await new Response(st).arrayBuffer()); let x = ''; for (const c of b) x += String.fromCharCode(c); return btoa(x).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const decode = async s => { const b = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); };
const site = () => location.href.split('#')[0];
const shareDlg = async () => {
  const d = diff(S), on = VAULT.on, none = !Object.keys(d).length; form = {share:on || none ? site() : site() + '#t-' + await code(JSON.stringify(d))};
  open(`<h2>Share this plan</h2>${on ? '<p>Send friends this address and tell them the group password separately. Everyone’s edits sync to every phone.</p><p class="soft" id="sync2"></p>' : '<p>Edits stay on this phone until syncing is turned on. One person in the group does this once.</p><div class="btns"><button class="go" data-a="setup">Turn on syncing</button></div>'}
  <label style="margin-top:12px">${on || none ? 'Address' : 'Link with your edits'}<textarea id="sh" readonly>${esc(form.share)}</textarea></label><div class="btns"><button${on ? ' class="go"' : ''} data-a="copy">Copy</button><button data-a="download">Download a backup</button></div>
  <h3>Load a plan or backup</h3><p>${on ? 'This replaces the plan for the whole group.' : 'This replaces the plan on this phone.'}</p><label>Paste a link or backup text<textarea id="imp"></textarea></label><div class="btns"><button data-a="import">Load this plan</button><label class="sm" style="display:flex;align-items:center;gap:8px">Or a file <input type="file" id="impf" accept=".json,application/json"></label></div><p class="warn" id="imp-err" hidden></p>
  <h3>Password and access</h3><div class="btns" style="margin-top:4px">${on ? '<button data-a="setpass">Change password</button><button data-a="setup">Replace GitHub key</button>' : ''}<button data-a="forget">Lock this phone</button></div>
  <h3>Start again</h3><div class="btns" style="margin-top:4px"><button class="x" data-a="reset">Reset to the original plan</button><button data-a="close">Close</button></div>`); showSync();
};
const passField = opt => `<label>${opt ? 'New group password (leave empty to keep the current one)' : 'New group password'}<input id="s-pass" autocomplete="off" autocapitalize="off" spellcheck="false" ${opt ? '' : 'required'}></label><p class="soft">At least 12 characters. Several unrelated words work best: the locked files are public, so a short or guessable password could be cracked.</p>`;
const setupDlg = () => {
  const [owner, name] = VAULT.repo.split('/'), u = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({name:'Trip site sync', description:'Lets the trip website save our edits', target_name:owner, expires_in:'366', contents:'write'});
  open(`<h2>${VAULT.on ? 'Replace the GitHub key' : 'Turn on syncing'}</h2><p>The plan is saved, encrypted, in your GitHub repository. For that the site needs a key that opens only this repository.</p>
  <ol class="steps"><li><a href="${esc(u)}" target="_blank" rel="noopener">Open GitHub’s key page</a>, signed in as ${esc(owner)}.</li><li>Under Repository access, choose <b>Only select repositories</b>, then <b>${esc(name)}</b>.</li><li>Under Permissions, check that Contents says <b>Read and write</b>.</li><li>Press <b>Generate token</b>, copy it and paste it here.</li></ol>
  <form data-f="setup" class="stackf"><label>GitHub key<input id="s-key" type="password" autocomplete="off" required placeholder="github_pat_"></label>${passField(true)}<p class="soft">Everyone with the group password can use this key to change this repository, so share the password only with people you trust.</p><p class="warn" id="s-err" hidden></p><div class="btns"><button class="go">${VAULT.on ? 'Save key' : 'Turn on syncing'}</button><button type="button" data-a="close">Cancel</button></div></form>`);
};
const passDlg = () => open(`<h2>Change the group password</h2><p>New phones will need the new password. Phones that are already open stay open.</p><form data-f="setup" class="stackf">${passField(false)}<p class="warn" id="s-err" hidden></p><div class="btns"><button class="go">Change password</button><button type="button" data-a="close">Cancel</button></div></form>`);
const SETUP_ERR = {wrongkind:'That is not the right kind of key. It should start with github_pat_.', key:'GitHub does not accept that key. Copy it again, or make a new one.', denied:'That key cannot save to the repository. Under Permissions, set Contents to Read and write.', none:'That key cannot reach the repository. Under Repository access, select it by name.', offline:'GitHub could not be reached. Check your connection and try again.', busy:'GitHub is limiting requests. Wait a few minutes and try again.', clash:'Someone else changed the settings just now. Try again.', relocked:'The site was locked again with a new password. Reload the page and enter it.'};
const setupSave = async btn => {
  const t = $('#s-key')?.value.trim() || null, p = $('#s-pass').value.normalize('NFKC').trim(), x = $('#s-err'), fail = m => { x.hidden = false; x.textContent = m; }, was = btn.textContent;
  if (p && p.length < 12) return fail('Use at least 12 characters for the password.');
  x.hidden = true; btn.disabled = true; btn.textContent = 'Saving';
  try { await VAULT.setup(t, p || null, diff(S)); dlg.close(); etag = null; toast(t ? 'Syncing is on. Friends’ phones pick it up within a few minutes.' : 'Password changed. It works for new phones within a few minutes.'); render(); syncSoon(0); }
  catch (e) { fail(e.code === 'toowide' ? `That key also opens your private repository ${e.message}. Make one that can reach only ${VAULT.repo}.` : SETUP_ERR[e.code] || 'GitHub could not save this. Try again in a minute.'); btn.disabled = false; btn.textContent = was; }
};
const load = async txt => {
  txt = txt.trim(); let o; const m = txt.match(/#t-([\w-]+)/) || txt.match(/^([\w-]{8,})$/);
  o = JSON.parse(m ? await decode(m[1]) : txt); if (!isObj(o)) throw 0;
  const next = merge(base, o.days ? chunks({...clone(base), ...o}) : o); change(s => { for (const k in s) delete s[k]; Object.assign(s, next); }); cur = Math.min(cur, S.days.length - 1);
};
const DAY = () => S.days[cur];
const swap = (a, i, j) => { [a[i], a[j]] = [a[j], a[i]]; };

/* ---------- actions ---------- */
const act = {
  edit() { editing = !editing; render(); toast(editing ? 'Editing on. Changes save as you go.' : 'Saved.'); },
  undo() { if (undo.length) { const [b, a] = undo.pop().map(x => chunks(JSON.parse(x))); S = merge(base, merge3(a, b, chunks(S))); cur = Math.min(cur, S.days.length - 1); persist(); render(); toast('Undone.'); } },
  share() { shareDlg(); }, setup() { setupDlg(); }, setpass() { passDlg(); }, forget() { if (confirm('Lock this phone? The trip and any edits that have not synced are removed from it.')) VAULT.forget(); }, close() { dlg.close(); },
  goto(e) { location.hash = 'day-' + (+e.i + 1); },
  road(e) { change(s => { s.roads[e.k] = e.v === '1'; }); },
  up(e) { change(() => swap(DAY().stops, +e.n, +e.n - 1)); }, down(e) { change(() => swap(DAY().stops, +e.n, +e.n + 1)); },
  del(e) { change(() => DAY().stops.splice(+e.n, 1)); toast('Stop removed. Use Undo to bring it back.'); },
  toggle(e) { change(() => { const s = DAY().stops[+e.n]; if (s.off) delete s.off; else s.off = true; }); },
  dayup(e) { change(s => swap(s.days, +e.i, +e.i - 1)); }, daydn(e) { change(s => swap(s.days, +e.i, +e.i + 1)); },
  dayadd(e) { change(s => { const p = s.days[+e.i]; s.days.splice(+e.i + 1, 0, {id:uid('d'), zh:'新的一天', en:'New day', from:'09:00', stay:p.stay ? [...p.stay] : ['urumqi', null], stops:[], note:''}); }); toast('Day added. Open it to add stops.'); },
  daydel(e) { if (S.days.length < 2) return toast('The trip needs at least one day.'); change(s => s.days.splice(+e.i, 1)); toast('Day deleted. Use Undo to bring it back.'); },
  show(e) { const m = marks[e.p]; if (m?.getLatLng) { map.setView(m.getLatLng(), Math.max(map.getZoom(), 10)); m.openPopup(); if (innerWidth <= 900) $('#mapwrap').scrollIntoView({block:'start'}); } },
  fit() { fit(); }, streets(e, el) { const on = map.hasLayer(streets); if (on) { streets.remove(); relief.addTo(map); } else { streets.addTo(map); relief.remove(); } el.textContent = on ? 'Street map' : 'Relief map'; }, me() { map.locate({enableHighAccuracy:true}); },
  ft(e) { foodTown = e.t; render(); },
  unpick(e) { change(s => { delete s.hotel[e.d]; }); },
  addstop() { finder(`Add a stop to Day ${cur + 1}`, '', 'stop'); }, town() { finder('Overnight town', '', 'town'); },
  nostay() { change(() => { DAY().stay = null; }); },
  choose(e) { const f = form.finder; dlg.close(); if (f === 'town') change(() => { DAY().stay = [e.p, null]; delete S.hotel[DAY().id]; }); else { change(() => DAY().stops.push({p:e.p, min:60})); toast(`Added to Day ${cur + 1}.`); } },
  newplace() { const t = form.finder === 'town' ? 'city' : 'sight'; pform({en:$('#q').value, t, town:''}, form.finder); },
  addfood(e) { pform({t:'food', town:e.t}, 'list'); }, addstay(e) { pform({t:'stay', town:e.t}, 'list'); },
  pedit(e) { pform(place(e.p), 'edit'); },
  preset() { const id = form.place; dlg.close(); change(s => { delete s.custom[id]; }); },
  pickmap() { pick = {...form, o:readForm().o, ll:$('#p-ll').value}; dlg.close(); if (!$('#main').classList.contains('split')) location.hash = 'trip'; $('#mapwrap').classList.add('picking'); $('#pickbar').hidden = false; $('#mapwrap').scrollIntoView({block:'nearest'}); },
  pickcancel() { endPick(null); },
  pkdel(e) { change(s => { delete s.done['own:' + s.packing[+e.i]]; s.packing.splice(+e.i, 1); }); },
  async copy() { try { await navigator.clipboard.writeText(form.share); toast('Copied.'); } catch { $('#sh').select(); toast('Press and hold the text to copy it.'); } },
  download() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(diff(S), null, 1)], {type:'application/json'})); a.download = `trip-backup${VAULT.sfx}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5e3); },
  async import() { try { await load($('#imp').value); dlg.close(); toast('Plan loaded. Undo brings yours back.'); } catch { const e = $('#imp-err'); e.hidden = false; e.textContent = 'That text is not a trip plan. Copy the whole link or backup and paste it again.'; } },
  reset() { dlg.close(); change(s => { const b = clone(base); for (const k in s) delete s[k]; Object.assign(s, b); }); cur = Math.min(cur, S.days.length - 1); toast('Back to the original plan. Undo restores your edits.'); }
};
const endPick = ll => { const p = pick; pick = null; $('#mapwrap').classList.remove('picking'); $('#pickbar').hidden = true; pform({...p.o, id:p.place, price:p.o.price || p.o.cost, ...(ll ? {lat:ll.lat, lon:ll.lng} : {})}, p.then); if (!ll) $('#p-ll').value = p.ll; };
map.on('click', e => pick && endPick(e.latlng));
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) { e.preventDefault(); act[b.dataset.a](b.dataset, b); } });
document.addEventListener('input', e => { if (e.target.id === 'q') results(); });
document.addEventListener('change', async e => {
  const el = e.target, c = el.dataset.c, v = el.value, ds = el.dataset;
  if (el.id === 'impf') { try { await load(await el.files[0].text()); dlg.close(); toast('Plan loaded. Undo brings yours back.'); } catch { const x = $('#imp-err'); x.hidden = false; x.textContent = 'That file is not a trip plan. Choose a backup downloaded from this site.'; } return; }
  if (!c) return;
  const f = {
    start:() => change(s => { s.start = v || null; if (v) s.month = +v.slice(5, 7); }), month:() => change(s => { s.month = +v; }), title:() => change(s => { s.title = v || base.title; }), zh:() => change(s => { s.zh = v; }),
    dfrom:() => v && change(() => { DAY().from = v; }), den:() => change(() => { DAY().en = v; }), dzh:() => change(() => { DAY().zh = v; }), dnote:() => change(() => { DAY().note = v; }),
    min:() => change(() => { DAY().stops[+ds.n].min = Math.max(0, +v || 0); }),
    move:() => { change(s => { const [x] = DAY().stops.splice(+ds.n, 1); s.days[+v].stops.push(x); }); toast(`Moved to Day ${+v + 1}.`); },
    food:() => change(s => { if (el.checked) s.food[ds.k] = 1; else delete s.food[ds.k]; }), hotel:() => change(s => { s.hotel[ds.d] = {pick:v}; }), booked:() => change(s => { s.hotel[ds.d].booked = el.checked; }),
    done:() => change(s => { if (el.checked) s.done[ds.k] = 1; else delete s.done[ds.k]; }), who:() => change(s => { if (v) s.who[ds.k] = v; else delete s.who[ds.k]; })
  }[c]; f?.(); if (c === 'start' || c === 'hotel') loadWx();
});
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target.dataset.f;
  if (f === 'pk') { const v = $('#pk-new').value.trim(); if (v) { change(s => { if (!s.packing.includes(v)) s.packing.push(v); }); $('#pk-new').focus(); } }
  if (f === 'setup') setupSave(e.submitter || $('button.go', e.target));
  if (f === 'place') {
    const {o, bad} = readForm(), err = t => { const x = $('#p-err'); x.hidden = false; x.textContent = t; };
    if (bad) return err('Enter the position as two numbers, such as 43.3268, 84.0010.');
    if (o.lat == null && !(o.town && (o.t === 'food' || o.t === 'stay'))) return err(o.t === 'food' || o.t === 'stay' ? 'Choose the nearest town, or pick the spot on the map.' : 'Pick the spot on the map so the drive can be worked out.');
    const id = form.place || uid('u'), then = form.then; dlg.close();
    change(s => { s.custom[id] = clone(o); if (then === 'stop') stopFromNew(id); if (then === 'town') { DAY().stay = [id, null]; delete s.hotel[DAY().id]; } }); toast('Place saved.');
  }
});

/* ---------- render ---------- */
const footer = () => `<footer><details><summary>Where the information comes from</summary><p>Distances follow real roads. Driving times are estimates for a loaded car without long stops: add time for photos, checkpoints and queues. Rules and prices were gathered from 2026 reports on ${TX.checked} and will change before the 2027 season, so confirm with the operator or the official mini programs.</p><ul>${Object.values(SOURCES).map(([t, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join('')}</ul></details><p>Roads and places © OpenStreetMap contributors and Overture Maps Foundation. Terrain from Mapzen tiles on AWS. Climate from NOAA GHCN-Daily. Forecast by Open-Meteo.</p></footer>`;
let shownView = '';
const render = () => {
  dayCache = new Map(); cur = Math.max(0, Math.min(cur, S.days.length - 1));
  const act0 = document.activeElement?.id, v = $('#view'), op = [...v.querySelectorAll('details')].map(d => d.open);
  $('#main').classList.toggle('split', !['weather', 'prepare'].includes(view)); nav(); strip();
  v.innerHTML = {trip:vTrip, day:vDay, food:vFood, stays:vStays, weather:vWx, prepare:vPrep}[view]() + footer();
  v.querySelectorAll('details').forEach((d, i) => { d.open = op[i]; }); if (act0) document.getElementById(act0)?.focus({preventScroll:true}); drawMap();
};
const route = () => {
  const h = location.hash.slice(1), m = h.match(/^day-(\d+)$/); if (h.startsWith('t-')) return;
  if (m && S.days[+m[1] - 1]) { view = 'day'; cur = +m[1] - 1; } else view = ['food', 'stays', 'weather', 'prepare'].includes(h) ? h : 'trip';
  render(); const id = view + cur; if (shownView && id !== shownView) { $('#view').scrollTop = 0; scrollTo(0, 0); }; shownView = id;
  const a = $('#strip [aria-current]'); if (a) $('#strip').scrollLeft = a.offsetLeft - innerWidth / 3;
};
addEventListener('hashchange', route); new ResizeObserver(() => { map.invalidateSize(); }).observe($('#map'));

/* ---------- syncing between phones ---------- */
const SYNCED = 'xj-synced' + VAULT.sfx, old = new Set(); let etag = null, sha = null, syncT, running = false, again = false, wait = 15e3, state = '', lastOk = null;
const typing = () => { const e = document.activeElement; return dlg.open || pick || (e?.matches?.('textarea,input:not([type=checkbox]):not([type=radio])') && e.value !== e.defaultValue); };
const STATE = {offline:'Offline. Edits are saved on this phone and sync later.', key:'Syncing has stopped: the GitHub key has expired or was removed. Replace it under Share.', denied:'Syncing has stopped: the GitHub key cannot save. Replace it under Share.', none:'Syncing has stopped: the GitHub key cannot find the saved trip. Replace it under Share.', busy:'Syncing is paused for a few minutes.', server:'GitHub did not answer. Trying again soon.'};
function showSync() {
  const s = $('#sync'), pending = VAULT.on && !same(diff(S), JSON.parse(store.get(SYNCED) || 'null'));
  s.hidden = !VAULT.on; s.textContent = !VAULT.on ? '' : state === 'offline' ? 'Offline' : state ? 'Not syncing' : pending || !lastOk ? 'Syncing' : 'Synced'; s.classList.toggle('bad', !!state && state !== 'offline');
  const l = $('#sync2'); if (l) l.textContent = STATE[state] || (lastOk ? `Last synced at ${hm(lastOk.getHours() * 60 + lastOk.getMinutes())}.` : 'Syncing now.');
}
function syncSoon(ms) { clearTimeout(syncT); syncT = setTimeout(sync, ms); }
const adopt = next => {
  const id = S.days[cur]?.id; S = next; store.set(KEY, JSON.stringify(diff(S)));
  const i = S.days.findIndex(d => d.id === id); if (i >= 0 && i !== cur) { cur = i; if (view === 'day') history.replaceState(null, '', '#day-' + (i + 1)); }
  render(); loadWx();
};
const sync = async () => {
  if (running) { again = true; return; } running = true; clearTimeout(syncT); let next = wait;
  try {
    if (!VAULT.on) { await VAULT.refresh(); next = 6e4; }
    if (VAULT.on) for (let n = 0; ; n++) {
      const seen = JSON.parse(store.get(SYNCED) || 'null'), r = await VAULT.pull(etag, !seen || !Object.keys(seen).length); // a plan nobody has edited has no file yet
      const stale = !r.same && old.has(r.sha); // GitHub can briefly serve the version from before our own save
      const remote = r.same || stale ? seen || {} : isObj(r.data) ? r.data : {};
      if (typing()) { next = 3e3; break; }
      if (!r.same && !stale) { if (sha && sha !== r.sha) old.add(sha); etag = r.etag || null; sha = r.sha; }
      if (!seen && Object.keys(remote).length && Object.keys(diff(S)).length && !same(diff(S), remote)) { // first time on this phone: the group's plan wins
        store.set('xj-mine' + VAULT.sfx, JSON.stringify(diff(S))); const mine = JSON.stringify(S), now = merge(base, remote); undo = [[mine, JSON.stringify(now)]]; adopt(now); toast('Loaded the group’s plan. Undo brings your own edits back for everyone.');
      } else { const m = merge(base, merge3(full(seen || {}), chunks(S), full(remote))); if (!same(m, S)) adopt(m); }
      const d = diff(S); store.set(SYNCED, JSON.stringify(remote));
      if (!same(d, remote)) {
        try { const s = await VAULT.push(d, sha); old.add(sha); sha = s; etag = null; store.set(SYNCED, JSON.stringify(d)); }
        catch (e) { if (e.code === 'clash' && n < 6) { etag = null; await new Promise(f => setTimeout(f, 300 + Math.random() * 900 * (n + 1))); continue; } throw e; }
      }
      state = ''; lastOk = new Date(); break;
    }
  } catch (e) {
    const c = STATE[e.code] ? e.code : 'server', first = state !== c; state = c; next = {offline:15e3, busy:3e5}[c] || 6e4;
    if (first && c !== 'offline' && c !== 'server') toast(STATE[c]);
    if (c === 'key' || c === 'denied' || c === 'none') VAULT.refresh().catch(() => {}); // the key may have been replaced on another phone
  }
  running = false; showSync(); if (again) { again = false; next = 300; }
  if (!document.hidden) syncSoon(next);
};
document.addEventListener('visibilitychange', () => { if (!document.hidden || !same(diff(S), JSON.parse(store.get(SYNCED) || 'null'))) syncSoon(0); });
addEventListener('online', () => syncSoon(0)); addEventListener('offline', () => { if (VAULT.on) { state = 'offline'; showSync(); } });
const boot = async () => {
  S = clone(base); try { const j = store.get(KEY); if (j) S = merge(base, JSON.parse(j)); } catch {}
  const h = location.hash;
  if (h.startsWith('#t-') && VAULT.on) { toast('That is an old link. This is the group’s current plan.'); history.replaceState(null, '', location.pathname); }
  else if (h.startsWith('#t-')) { try { const mine = JSON.stringify(diff(S)); await load(h); if (mine === '{}') undo = []; toast(undo.length ? 'Loaded the shared plan. Undo brings yours back.' : 'Loaded the shared plan.'); } catch { toast('That shared link is incomplete. Ask for it again.'); } history.replaceState(null, '', location.pathname + location.search); }
  if (!location.hash && S.start) { const n = Math.round((new Date().setHours(0, 0, 0, 0) - parseD(S.start)) / 864e5); if (n >= 0 && n < S.days.length) { view = 'day'; cur = n; history.replaceState(null, '', '#day-' + (n + 1)); } }
  route(); loadWx(); syncSoon(0);
};
boot();
}
