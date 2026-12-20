'use strict';
const $ = id => document.getElementById(id);
const BANDS = [
  [50, 'very', 'Very dense, under 50 m'], [200, 'dense', 'Dense, under 200 m'], [500, 'moderate', 'Moderate, under 500 m'],
  [1000, 'shallow', 'Shallow, under 1 km'], [2000, 'mist', 'Mist, under 2 km'], [Infinity, 'clear', 'Clear']];
const band = v => BANDS.find(b => v < b[0]);
const css = n => getComputedStyle(document.documentElement).getPropertyValue('--' + n).trim();
const dist = v => v >= 1000 ? (v / 1000).toFixed(1) + ' km' : Math.round(v / 10) * 10 + ' m';
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const pad = n => String(n).padStart(2, '0');
const START = { from: { name: 'Delhi', lat: 28.6139, lon: 77.209 }, to: { name: 'Jalandhar', lat: 31.3256, lon: 75.5792 } };
const picked = { from: START.from, to: START.to };
const options = { from: [START.from], to: [START.to] };
let plan = null, sel = 0, pos = 0, map = null, mapReady = false, marker = null, timer = null, tripId = null, isRecorded = false, mode = 'fog', cfg = {}, shots = {}, heading = 0, run = 0;

async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Something went wrong. Try again.');
  return d;
}
const say = t => { $('msg').textContent = t || ''; };
const nameOf = p => p.state ? p.name + ', ' + p.state : p.name;

for (const side of ['from', 'to']) {
  const input = $(side); let wait;
  input.value = picked[side].name;
  input.addEventListener('input', () => {
    picked[side] = options[side].find(p => nameOf(p) === input.value) || null;
    clearTimeout(wait);
    if (picked[side] || input.value.trim().length < 2) return;
    wait = setTimeout(async () => {
      try {
        const found = await api('/api/places?q=' + encodeURIComponent(input.value.split(',')[0]));
        options[side] = found;
        $(side + 'List').replaceChildren(...found.map(p => { const o = el('option'); o.value = nameOf(p); return o; }));
      } catch (e) { say(e.message); }
    }, 250);
  });
}
async function resolve(side) {
  if (picked[side]) return picked[side];
  const found = await api('/api/places?q=' + encodeURIComponent($(side).value.split(',')[0].trim()));
  if (!found.length) throw new Error('We could not find "' + $(side).value + '". Try the nearest large town.');
  picked[side] = found[0]; $(side).value = nameOf(found[0]);
  return found[0];
}
async function request() {
  const [from, to] = [await resolve('from'), await resolve('to')];
  return { from, to, planned: $('when').value, flex: +$('flex').value, night: $('night').checked };
}
function tomorrow() {
  const d = new Date(Date.now() + 330 * 60000); d.setUTCDate(d.getUTCDate() + 1);
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + 'T04:00';
}

$('form').addEventListener('submit', async e => {
  e.preventDefault(); const mine = ++run; $('go').disabled = true; say('Checking the road, hour by hour...');
  try { const d = await api('/api/plan', await request()); if (mine === run) { tripId = null; isRecorded = false; show(d); say(''); } }
  catch (err) { if (mine === run) say(err.message); }
  $('go').disabled = false;
});
$('askGo').addEventListener('click', async () => {
  $('askGo').disabled = true; say('Reading your sentence...');
  try {
    const a = await api('/api/ask', { text: $('ask').value });
    for (const s of ['from', 'to']) if (a[s]) { picked[s] = a[s]; options[s] = [a[s]]; $(s).value = nameOf(a[s]); }
    if (a.planned) $('when').value = a.planned;
    const missing = [!a.from && 'the start', !a.to && 'the destination', !a.planned && 'the time'].filter(Boolean);
    say(missing.length ? 'Please fill in ' + missing.join(' and ') + '.' : 'Form filled. Check it, then find the clearest hour.');
  } catch (err) { say(err.message); }
  $('askGo').disabled = false;
});
$('recorded').addEventListener('click', async () => {
  const mine = ++run;
  try { const d = await api('/recorded.json'); if (mine !== run) return; tripId = null; isRecorded = true; show(d); say('Recorded forecast from ' + d.made_label + '. This is real data, not live.'); }
  catch { say('The recorded morning is not available.'); }
});

function show(p, history) {
  plan = p; $('result').hidden = false; stop();
  const b = p.best, m = p.planned;
  $('sKicker').textContent = p.from.name + ' to ' + p.to.name + ', ' + p.km + ' km. ' + (p.verdict === 'shift' ? 'Clearest time to leave' : 'Your time is the clearest choice');
  $('sTime').textContent = b.label;
  const hrs = Math.abs(p.shift_min) / 60;
  $('sSub').textContent = p.verdict === 'shift'
    ? b.day + ', ' + hrs + (hrs === 1 ? ' hour ' : ' hours ') + (p.shift_min > 0 ? 'later' : 'earlier') + ' than you planned'
    : b.day + (b.fog_min ? '. Some fog either way, so go slowly' : '. No fog forecast on the way');
  const fog = o => o.fog_min ? o.fog_min + ' min in fog' : 'No fog forecast';
  const arr = o => 'Arrive ' + o.arr_label + '. Lowest ' + dist(o.worst) + ' near ' + o.worst_place;
  $('aHead').textContent = 'Leave ' + m.label + ', as planned'; $('aFog').textContent = fog(m); $('aArr').textContent = arr(m);
  $('bHead').textContent = 'Leave ' + b.label; $('bFog').textContent = fog(b); $('bArr').textContent = arr(b);
  $('bHead').parentElement.hidden = p.verdict !== 'shift';
  drawAirports(p); drawRoads(p, history);
  $('audio').hidden = true; $('voiceText').textContent = ''; $('link').textContent = ''; $('wa').hidden = true;
  $('share').hidden = isRecorded || !!tripId;
  document.querySelectorAll('.voice').forEach(x => { x.hidden = isRecorded; });
  $('history').replaceChildren(...(history || []).map(h => el('li', h.at + ': leave ' + h.best + ', ' + (h.fog_min ? h.fog_min + ' min in fog' : 'no fog forecast'))));
  $('pos').max = p.points.length - 1;
  sel = p.options.findIndex(o => o.dep === (p.verdict === 'shift' ? m.dep : b.dep));
  drawGrid(); select(sel); drawMap(); loadPhotos();
}

/* The deck's action title and the obvious choice against ours, drawn as two copies of the same road. */
function drawRoads(p, history) {
  const b = p.best, m = p.planned, total = p.points[p.points.length - 1].km, shift = p.verdict === 'shift';
  const mins = o => o.fog_min ? o.fog_min + ' minutes' : 'none';
  $('tag').textContent = (isRecorded ? 'Recorded forecast, ' : history ? 'Forecast last checked ' : 'Live forecast, ') + p.made_label + ' IST';
  $('roadsTitle').textContent = shift ? 'Leaving at ' + b.label + ' instead of ' + m.label + ' takes forecast fog from ' + mins(m) + ' to ' + mins(b)
    : m.fog_min ? 'Your ' + m.label + ' start is the clearest choice, with about ' + m.fog_min + ' minutes of fog' : 'No fog is forecast on this road for a ' + m.label + ' start';
  const lane = (o, name, kind) => {
    const btn = el('button', null, 'lane ' + kind); btn.type = 'button';
    const when = el('span', o.label, 'when'); when.append(el('small', name));
    const track = el('span', null, 'track'), bar = el('span', null, 'bar');
    for (let i = 0; i + 1 < p.points.length; i++) {
      const s = el('i'); s.style.flex = (p.points[i + 1].km - p.points[i].km) + ' 1 0';
      s.style.background = 'var(--' + band(Math.min(o.v[i], o.v[i + 1]))[1] + ')'; bar.append(s);
    }
    track.append(bar);
    if (o.worst < 1000) {
      const k = o.v.indexOf(o.worst), f = el('span', dist(o.worst) + ' near ' + o.worst_place, 'flag');
      f.style.left = Math.max(12, Math.min(88, 100 * p.points[k].km / total)) + '%'; track.append(f);
    }
    const sum = el('span', o.fog_min ? o.fog_min + ' min fog' : 'No fog', 'sum'); sum.append(el('small', 'Arrive ' + o.arr_label));
    btn.append(when, track, sum);
    btn.addEventListener('click', () => { stop(); select(p.options.findIndex(x => x.dep === o.dep)); $('road').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    return btn;
  };
  const towns = el('div', null, 'towns'); let last = -99;
  p.points.forEach((pt, i) => {
    const x = 100 * pt.km / total, end = i === p.points.length - 1;
    if (pt.place.startsWith('km ') || (!end && (x - last < 11 || x > 88))) return;
    const s = el('span', pt.place); s.style.left = x + '%'; towns.append(s); last = x;
  });
  $('roads').replaceChildren(...(shift ? [lane(m, 'As you planned', m.fog_min ? 'bad' : ''), lane(b, 'Clearest hour', 'good')] : [lane(m, 'As you planned', m.fog_min ? 'bad' : 'good')]), towns);
}

function drawGrid() {
  const p = plan, head = el('tr'); head.append(el('th', ''));
  p.options.forEach((o, i) => {
    const th = el('th', null, o.dep === p.best.dep ? 'best' : o.dep === p.planned.dep ? 'mine' : '');
    const b = el('button', o.label.replace(':00', '').replace(' AM', 'a').replace(' PM', 'p')); b.type = 'button'; b.dataset.col = i;
    b.setAttribute('aria-label', 'Leave ' + o.label + ', ' + o.fog_min + ' minutes in fog'); th.append(b); th.dataset.col = i; head.append(th);
  });
  const thead = el('thead'); thead.append(head); const body = el('tbody');
  p.points.forEach((pt, r) => {
    const tr = el('tr'); const th = el('th', pt.place); th.scope = 'row'; tr.append(th);
    p.options.forEach((o, i) => {
      const v = o.v[r], td = el('td', v < 1000 ? Math.round(v / 10) * 10 : ''); td.dataset.col = i; td.dataset.row = r;
      td.style.background = 'var(--' + band(v)[1] + ')'; if (v < 50) td.style.color = '#fff';
      td.title = 'Leave ' + o.label + ', reach ' + pt.place + ' ' + o.mins[r] + ' min later, see ' + dist(v); tr.append(td);
    });
    body.append(tr);
  });
  $('grid').replaceChildren(thead, body);
  // On narrow screens, open the grid at the planned departure.
  const mine = $('grid').querySelector('th.mine, th.best');
  if (mine) $('grid').parentElement.scrollLeft = mine.offsetLeft - 180;
  $('legend').replaceChildren(...BANDS.map(b => { const li = el('li'), i = el('i'); i.style.background = 'var(--' + b[1] + ')'; li.append(i, b[2]); return li; }));
}
$('grid').addEventListener('click', e => {
  const c = e.target.closest('[data-col]'); if (!c) return;
  stop(); select(+c.dataset.col, c.dataset.row ? +c.dataset.row : undefined);
});
function select(i, row) {
  sel = i; const o = plan.options[i];
  document.querySelectorAll('#grid [data-col]').forEach(c => c.classList.toggle('on', c.tagName !== 'BUTTON' && +c.dataset.col === i));
  $('mapCap').textContent = 'Colour shows what you meet if you leave at ' + o.label + '.';
  setPos(row === undefined ? o.v.indexOf(Math.min(...o.v)) : row); paintMap(); if (mapReady) fit();
}
function setPos(x) {
  pos = Math.max(0, Math.min(plan.points.length - 1, x)); $('pos').value = pos;
  const o = plan.options[sel], i = Math.round(pos), a = Math.floor(pos), b = Math.min(a + 1, o.v.length - 1), f = pos - a;
  const v = Math.exp(Math.log(Math.max(o.v[a], 10)) * (1 - f) + Math.log(Math.max(o.v[b], 10)) * f);
  const t = new Date(new Date(o.dep).getTime() + (o.mins[a] * (1 - f) + o.mins[b] * f) * 60000);
  const clock = t.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).toUpperCase();
  $('roadCap').textContent = 'Leave ' + o.label + '. Near ' + (plan.points[i].near || plan.points[i].place) + ' by ' + clock + ', you can see about ' + dist(v) + '.';
  drawRoad(v, plan.points[i].near || plan.points[i].place, clock);
  const here = pathAt(pos);
  if (marker) marker.setLngLat(here);
  if (timer && mapReady) {
    const turn = ((bearing(here, pathAt(Math.min(pos + .35, plan.points.length - 1))) - heading + 540) % 360) - 180;
    if (pos < plan.points.length - 1.1) heading += turn * .06;
    map.jumpTo({ center: here, zoom: 10.45, pitch: 58, bearing: heading });
  }
}
/* Position along the real road line, not the straight line between samples. */
function pathAt(x) {
  const i = Math.max(0, Math.min(Math.floor(x), plan.points.length - 2)), line = plan.points[i + 1].line, f = x - i;
  const len = line.slice(1).map((q, k) => Math.hypot(q[0] - line[k][0], q[1] - line[k][1]));
  let left = f * len.reduce((s, l) => s + l, 0);
  for (let k = 0; k < len.length; k++) {
    if (left <= len[k] && len[k]) return [0, 1].map(j => line[k][j] + (line[k + 1][j] - line[k][j]) * left / len[k]);
    left -= len[k];
  }
  return line[line.length - 1];
}
function bearing(p, q) {
  const r = Math.PI / 180, dl = (q[0] - p[0]) * r;
  return (Math.atan2(Math.sin(dl) * Math.cos(q[1] * r), Math.cos(p[1] * r) * Math.sin(q[1] * r) - Math.sin(p[1] * r) * Math.cos(q[1] * r) * Math.cos(dl)) / r + 360) % 360;
}
async function loadPhotos() {
  const p = plan, todo = p.points.map((_, i) => i); shots = {};
  await ready;
  if (!cfg.photos) return;
  const work = async () => {
    while (todo.length && plan === p) {
      const i = todo.shift(), from = pathAt(i);
      const b = i === p.points.length - 1 ? bearing(pathAt(i - .2), from) : bearing(from, pathAt(i + .2));
      try {
        const s = await api('/api/photo?lat=' + from[1].toFixed(3) + '&lon=' + from[0].toFixed(3) + '&bearing=' + Math.round(b));
        if (!s) continue;
        const img = new Image(); img.src = s.url; await img.decode();
        if (plan === p) { shots[i] = s; if (Math.round(pos) === i && !timer) setPos(pos); }
      } catch { /* the drawn road stays */ }
    }
  };
  await Promise.all([work(), work(), work(), work()]);
}
$('pos').step = 0.05;
$('pos').addEventListener('input', e => { stop(); setPos(+e.target.value); });
function stop() { cancelAnimationFrame(timer); timer = null; $('play').textContent = 'Play the drive'; }
$('play').addEventListener('click', async () => {
  if (timer) return stop();
  if (window.maplibregl && map) {
    $('play').disabled = true; $('play').textContent = 'Loading the road';
    if (mapReady && !tiles.size) warm = warmRoad();
    await Promise.race([warm, new Promise(ok => setTimeout(ok, 6000))]); $('play').disabled = false;
  }
  $('play').textContent = 'Pause'; let last = performance.now(), x = pos >= plan.points.length - 1.05 ? 0 : pos;
  heading = bearing(pathAt(x), pathAt(Math.min(x + .35, plan.points.length - 1))); setMode('sat');
  const tick = now => { x += (now - last) / 1000 * plan.points.length / 18; last = now; setPos(x); if (x >= plan.points.length - 1) return stop(); timer = requestAnimationFrame(tick); };
  timer = requestAnimationFrame(tick);
});

/* Contrast of an object at distance d when visibility is v falls as exp(-3.912 d / v). */
function drawRoad(v, place, clock) {
  const shot = shots[Math.round(pos)];
  const see = d => Math.exp(-3.912 * d / v), H = 130, y = d => H + 230 * 12 / d, fogged = Math.min(1, 600 / v);
  let s = '<defs><linearGradient id="sky" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#b8cbd6"/><stop offset="1" stop-color="#dfe5e3"/></linearGradient>'
    + '<linearGradient id="fog" x1="0" x2="0" y1="0" y2="1">';
  for (let i = 0; i <= 12; i++) { const yy = H + 230 * i / 12, d = i ? 230 * 12 / (yy - H) : 5000; s += '<stop offset="' + i / 12 + '" stop-color="#d9dfdf" stop-opacity="' + (1 - see(d)).toFixed(3) + '"/>'; }
  s += '</linearGradient></defs><rect width="640" height="360" fill="url(#sky)"/>';
  const start = s;
  s += '<path d="M0 132 L70 104 L150 126 L240 98 L330 127 L430 101 L520 124 L640 100 V140 H0Z" fill="#7d9484" opacity="' + see(900).toFixed(3) + '"/>';
  s += '<rect y="130" width="640" height="230" fill="#8ba07f"/><path d="M314 130 H326 L620 360 H20Z" fill="#4a5052"/>';
  for (const d of [14, 19, 28, 45, 90]) { const y1 = y(d), y2 = y(d * 1.22), w = 60 / d; s += '<path d="M' + (320 - w) + ' ' + y1 + 'H' + (320 + w) + 'L' + (320 + w * .8) + ' ' + y2 + 'H' + (320 - w * .8) + 'Z" fill="#f4f4ee"/>'; }
  s += '<rect y="130" width="640" height="230" fill="url(#fog)"/><rect width="640" height="131" fill="#d9dfdf" opacity="' + (fogged * .92).toFixed(3) + '"/>';
  for (const d of [500, 200, 100, 50, 25]) {
    const k = 12 / d, yy = y(d), x = 320 + 360 * k + 26 + 14 * Math.log2(500 / d), h = 26 + 900 * k * .38, o = see(d).toFixed(3);
    s += '<g opacity="' + o + '"><rect x="' + x + '" y="' + (yy - h) + '" width="' + Math.max(2, 90 * k * .25) + '" height="' + h + '" fill="#2e3a36"/><rect x="' + (x - 17) + '" y="' + (yy - h - 8) + '" width="40" height="17" rx="2" fill="#f5c93b"/><text x="' + (x + 3) + '" y="' + (yy - h + 5) + '" font-size="12" text-anchor="middle" font-family="Barlow,sans-serif" font-weight="600" fill="#17231e">' + d + ' m</text></g>';
  }
  const lamp = Math.min(1, see(100) * 2.2).toFixed(3);
  s += '<g opacity="' + see(100).toFixed(3) + '"><rect x="280" y="104" width="46" height="50" fill="#a24b35"/><rect x="284" y="109" width="38" height="28" fill="#c8674c"/><rect x="280" y="152" width="46" height="5" fill="#20272a"/></g>'
    + '<g opacity="' + lamp + '"><circle cx="285" cy="147" r="3.4" fill="#e3202b"/><circle cx="321" cy="147" r="3.4" fill="#e3202b"/></g>';
  if (shot) s = start + '<image id="shot" width="640" height="360" preserveAspectRatio="xMidYMid slice"/><rect y="130" width="640" height="230" fill="url(#fog)"/><rect width="640" height="131" fill="#d9dfdf" opacity="' + (1 - see(350)).toFixed(3) + '"/>';
  s += '<rect x="14" y="14" width="236" height="62" rx="6" fill="#0b6b45"/><text x="28" y="40" font-size="21" font-weight="700" font-family="Barlow Condensed,sans-serif" fill="#fff" id="rp"></text><text x="28" y="64" font-size="17" font-family="Barlow,sans-serif" fill="#fff" id="rv"></text>';
  $('road').innerHTML = s; $('road').querySelector('#rp').textContent = place + '  ' + clock; $('road').querySelector('#rv').textContent = 'You can see ' + dist(v);
  if (shot) {
    $('road').querySelector('#shot').setAttribute('href', shot.url);
    const a = el('a', 'Mapillary'); a.href = shot.link; a.target = '_blank'; a.rel = 'noopener';
    $('roadNote').replaceChildren('A real photo taken ' + shot.date + ', ' + shot.km + ' km from this point. We added the fog to match the forecast. ', a);
  } else $('roadNote').textContent = 'Objects fade with distance as they do in real fog. The truck is drawn larger than life.';
}

function lines() {
  const o = plan.options[sel];
  return { type: 'FeatureCollection', features: plan.points.slice(1).map((p, i) => ({ type: 'Feature', properties: { c: css(band(Math.min(o.v[i], o.v[i + 1]))[1] === 'clear' ? 'sign' : band(Math.min(o.v[i], o.v[i + 1]))[1]) }, geometry: { type: 'LineString', coordinates: p.line } })) };
}
function fit() { const b = new maplibregl.LngLatBounds(); plan.points.forEach(p => b.extend([p.lon, p.lat])); map.resize(); map.fitBounds(b, { padding: 50, duration: 0, pitch: 0, bearing: 0 }); }
/* NASA publishes the early afternoon pass by evening, so before 6 PM we show yesterday. */
function spaceDay() { const d = new Date(new Date(plan.made_at).getTime() + 330 * 60000 - 18 * 3600000); return d.toISOString().slice(0, 10); }
const nasa = () => ['https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA21_CorrectedReflectance_TrueColor/default/' + spaceDay() + '/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg'];
/* Satellite tiles are kept in memory so the flyover never outruns them. Amazon Location first, Sentinel-2 if it fails. */
const tiles = new Map(); let warm = Promise.resolve();
async function satTile(z, x, y) {
  const get = async url => { const q = await fetch(url); if (!q.ok) throw new Error('tile ' + q.status); return q.arrayBuffer(); };
  if (cfg.map) {
    try { return await get('https://maps.geo.' + cfg.region + '.amazonaws.com/v2/tiles/raster.satellite/' + z + '/' + x + '/' + y + '?key=' + encodeURIComponent(cfg.map)); }
    catch { cfg.map = ''; }
  }
  return get('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/' + z + '/' + y + '/' + x + '.jpg');
}
function tile(id) {
  if (!tiles.has(id)) {
    if (tiles.size > 700) tiles.clear();
    const job = satTile(...id.split('/')); tiles.set(id, job); job.catch(() => tiles.delete(id));
  }
  return tiles.get(id);
}
function warmRoad() {
  const want = new Set(), n = 2 ** 10;
  for (const p of plan.points) for (const [lon, lat] of p.line) {
    const x = Math.floor((lon + 180) / 360 * n), y = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) want.add('10/' + (x + i) + '/' + (y + j));
  }
  const todo = [...want];
  const work = async () => { while (todo.length) await tile(todo.shift()).catch(() => {}); };
  return Promise.all(Array.from({ length: 8 }, work));
}
function setMode(m) {
  mode = m;
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m));
  if (!plan) return;
  const day = new Date(spaceDay() + 'T12:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  $('mapNote').textContent = { fog: 'NASA satellite, early afternoon of ' + day + '. White is fog, low cloud or snow. Grey is haze.', sat: 'Cloud-free satellite image of the same road. Press play to fly along it.', map: 'Road map.' }[m];
  if (!mapReady) return;
  map.setLayoutProperty('fog', 'visibility', m === 'fog' ? 'visible' : 'none');
  map.setLayoutProperty('sat', 'visibility', m === 'sat' ? 'visible' : 'none');
  for (const id of ['label_village', 'label_other', 'highway-name-minor', 'highway-name-path']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', m === 'map' ? 'visible' : 'none');
}
$('modes').addEventListener('click', e => { if (e.target.dataset.mode) { stop(); setMode(e.target.dataset.mode); if (mapReady) fit(); } });
function drawMap() {
  if (!window.maplibregl) { $('map').textContent = 'The map could not load. The grid above has the same information.'; return; }
  setMode(mode);
  if (map) { if (mapReady) { map.getSource('fog').setTiles(nasa()); paintMap(); fit(); setPos(pos); warm = warmRoad(); } return; }
  try {
    maplibregl.addProtocol('sat', async q => ({ data: (await tile(q.url.slice(6))).slice(0) }));
    map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/positron', center: [77, 29.5], zoom: 6, cooperativeGestures: true, attributionControl: { compact: true } });
  } catch { $('map').textContent = 'This browser cannot draw the map. The grid above has the same information.'; return; }
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
  map.on('style.load', async () => {
    await ready;
    const label = (map.getStyle().layers.find(l => l.type === 'symbol') || {}).id;
    map.addSource('fog', { type: 'raster', tiles: nasa(), tileSize: 256, maxzoom: 9, attribution: 'NASA GIBS' });
    map.addSource('sat', { type: 'raster', tileSize: 512, maxzoom: 14, tiles: ['sat://{z}/{x}/{y}'], attribution: 'Amazon Location Service or Sentinel-2 cloudless by EOX' });
    for (const id of ['fog', 'sat']) map.addLayer({ id, type: 'raster', source: id, layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 150 } }, label);
    map.addSource('r', { type: 'geojson', data: lines() });
    map.addLayer({ id: 'rb', type: 'line', source: 'r', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 10 } });
    map.addLayer({ id: 'r', type: 'line', source: 'r', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': 6 } });
    marker = new maplibregl.Marker({ color: '#f5c93b' }).setLngLat([plan.points[0].lon, plan.points[0].lat]).addTo(map);
    mapReady = true; setMode(mode); fit(); setPos(pos);
    map.once('idle', () => { warm = warmRoad(); });
  });
}
function paintMap() { if (mapReady) map.getSource('r').setData(lines()); }

function drawAirports(p) {
  const rows = p.airports.map(a => { const tr = el('tr'); const low = a.observed < a.forecast * .9; tr.append(el('td', a.airport + ', ' + a.at), el('td', dist(a.observed)), el('td', dist(a.forecast)), el('td', low ? 'Lowered near ' + a.near : 'No change')); return tr; });
  const h = el('tr'); ['Airport', 'Measured', 'Forecast', 'What we did'].forEach(t => h.append(el('th', t)));
  const none = el('tr'); none.append(el('td', 'No airport report within 60 km of this road right now.'));
  $('airports').replaceChildren(h, ...(rows.length ? rows : [none]));
  $('made').textContent = 'Worked out on ' + p.made_label + ' IST. The correction fades over 12 hours.';
}

document.querySelectorAll('.voice').forEach(b => b.addEventListener('click', async () => {
  b.disabled = true; $('voiceText').textContent = 'Making the voice note...';
  try {
    const body = tripId ? { trip: tripId } : { from: plan.from, to: plan.to, planned: plan.planned.dep, flex: plan.flex, night: plan.night };
    const r = await api('/api/voice', { ...body, lang: b.dataset.lang });
    $('voiceText').textContent = r.text; $('voiceText').lang = b.dataset.lang;
    if (r.url) { $('audio').src = r.url; $('audio').hidden = false; $('audio').play().catch(() => {}); }
  } catch (e) { $('voiceText').textContent = e.message; }
  b.disabled = false;
}));
$('share').addEventListener('click', async () => {
  $('share').disabled = true;
  try {
    const t = await api('/api/trips', { from: plan.from, to: plan.to, planned: plan.planned.dep, flex: plan.flex, night: plan.night });
    const url = location.origin + '/t/' + t.id; const a = el('a', url); a.href = url; $('link').replaceChildren(a);
    $('wa').href = 'https://wa.me/?text=' + encodeURIComponent(plan.from.name + ' to ' + plan.to.name + ': the clearest forecast time to leave is ' + t.plan.best.label + '. Live page: ' + url); $('wa').hidden = false;
  } catch (e) { $('link').textContent = e.message; }
  $('share').disabled = false;
});

/* Voice agent: record until the speaker pauses, send 16 kHz audio, play the answer, keep the trip for follow-ups. */
let talking = null, said = {}, player = new Audio();
const bars = Array.from({ length: 22 }, () => el('i')); $('wave').append(...bars);
const meter = level => { $('talk').style.setProperty('--level', level.toFixed(2)); bars.forEach((b, i) => { b.style.height = 6 + level * 54 * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + performance.now() / 140))) + 'px'; }); };
async function record() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const ctx = new AudioContext(), an = ctx.createAnalyser(), rec = new MediaRecorder(stream), parts = [];
  an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Float32Array(an.fftSize);
  return new Promise(done => {
    let heardAt = 0, start = performance.now(), frame;
    rec.ondataavailable = e => parts.push(e.data);
    rec.onstop = async () => {
      cancelAnimationFrame(frame); meter(0); stream.getTracks().forEach(t => t.stop());
      const audio = await ctx.decodeAudioData(await new Blob(parts).arrayBuffer()); ctx.close();
      const off = new OfflineAudioContext(1, Math.ceil(Math.min(audio.duration, 15) * 16000), 16000), src = off.createBufferSource();
      src.buffer = audio; src.connect(off.destination); src.start();
      done(wav((await off.startRendering()).getChannelData(0)));
    };
    const watch = () => {
      an.getFloatTimeDomainData(buf);
      const loud = Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length), now = performance.now();
      meter(Math.min(1, loud * 9));
      if (loud > 0.025) heardAt = now;
      if ((heardAt && now - heardAt > 1300) || now - start > (heardAt ? 14000 : 7000)) return rec.stop();
      frame = requestAnimationFrame(watch);
    };
    talking = () => rec.state === 'recording' && rec.stop();
    rec.start(); frame = requestAnimationFrame(watch);
  });
}
function wav(samples) {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2)), put = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  put(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put(36, 'data'); v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  let bin = ''; const bytes = new Uint8Array(v.buffer);
  for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(bin);
}
$('talk').addEventListener('click', async () => {
  if (talking) return talking();
  if (!player.paused) player.pause();
  const lang = $('talkLang').value; let audio;
  try { $('talk').classList.add('live'); $('talkState').textContent = 'Listening. Pause when you are done.'; audio = await record(); }
  catch { $('talkState').textContent = 'The microphone is blocked. Allow it, or type in the form below.'; return; }
  finally { talking = null; $('talk').classList.remove('live'); }
  $('talk').disabled = true; $('talkState').textContent = 'Checking the road, hour by hour...'; const mine = ++run;
  try {
    const r = await api('/api/agent', { audio, lang, trip: said, flex: +$('flex').value });
    said = r.trip || said; window.lastAgent = r;
    $('talkHeard').textContent = r.heard; $('talkHeard').hidden = !r.heard;
    $('talkReply').textContent = r.reply; $('talkReply').hidden = false; $('talkReply').lang = r.lang;
    if (r.plan && mine === run) {
      tripId = null; isRecorded = false;
      for (const s of ['from', 'to']) { picked[s] = r.plan[s]; options[s] = [r.plan[s]]; $(s).value = nameOf(r.plan[s]); }
      $('when').value = r.trip.planned; show(r.plan);
    }
    if (r.audio) { player.src = 'data:' + r.mime + ';base64,' + r.audio; player.play().catch(() => {}); }
    $('talkState').textContent = 'Tap again to ask more, such as क्यों? or 6 बजे निकलूँ तो?';
  } catch (e) { $('talkState').textContent = e.message; }
  $('talk').disabled = false;
});

const ready = api('/api/health').then(h => { cfg = h; $('askBox').hidden = !h.ask; $('talkBox').hidden = !(h.mic && navigator.mediaDevices); }).catch(() => {});
(async () => {
  $('when').value = tomorrow();
  const m = location.pathname.match(/^\/t\/([\w-]+)$/);
  if (m) { try { const t = await api('/api/trips/' + m[1]); tripId = t.id; $('form').hidden = true; show(t.plan, t.history); } catch (e) { say(e.message); } }
  else $('form').requestSubmit();
})();
