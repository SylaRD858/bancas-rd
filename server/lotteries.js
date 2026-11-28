/* AuraSport - historial de loterias y logos (servidor).
   - Historial: articulos diarios publicos de resultados (revistamercado.do).
     Se respeta robots.txt, se identifica honestamente y va despacio
     (una pagina cada varios segundos). Se guarda en un archivo aparte,
     no en la base que sincronizan las bancas.
   - Logos: icono/logo publicado en el sitio oficial de cada loteria. */
'use strict';
const fs = require('fs'), path = require('path');
const { mapLottery } = require('./feeds');

const DELAY = Number(process.env.FEEDS_DELAY_MS || 6000); // pausa entre páginas (cortesía con la fuente)
const UA = 'AuraSport/3.2 (resultados para bancas; servidor)';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const RM = process.env.LOTTERY_ARCHIVE_BASE || 'https://revistamercado.do/actualidad/';
const OFFICIAL = {
  leidsa: ['https://www.leidsa.com/'], nacional: ['https://loterianacional.gob.do/'], loteka: ['https://loteka.com.do/', 'https://www.loteka.com.do/'],
  real: ['https://www.loteriareal.com.do/', 'https://loteriareal.com.do/'], primera: ['https://laprimera.com.do/', 'https://www.laprimera.com.do/'], suerte: ['https://lasuertedominicana.com/', 'https://www.lasuertedominicana.com/'],
  lotedom: ['https://lotedom.com/', 'https://www.lotedom.com/'], king: ['https://kinglottery.com/', 'https://www.kinglottery.com/'], anguila: ['https://www.anguillalottery.com/', 'https://anguilalottery.com/'],
  florida: ['https://floridalottery.com/', 'https://www.flalottery.com/'], newyork: ['https://nylottery.ny.gov/'],
};

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/* texto plano por lineas (celdas separadas por |) */
function htmlLines(html) {
  return html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(td|th)>/gi, ' | ').replace(/<(br|\/p|\/tr|\/li|\/h\d|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8211;|&ndash;/g, '-').replace(/[ \t]+/g, ' ')
    .split('\n').map(s => s.trim()).filter(Boolean);
}
/* extrae {id: nums} de un articulo diario; acepta prefijo "dd-mm" para sorteos de dias previos */
function parseArticle(html, date) {
  const out = {}; const y = date.slice(0, 4);
  for (const raw of htmlLines(html)) {
    const line = raw.replace(/\s*\|\s*/g, ' | ').replace(/\|\s*$/, '').trim();
    const m = line.match(/^(?:(\d{1,2})-(\d{1,2})\s+)?(.{3,60}?)\s*\|?\s*(?<![\d-])(\d{2})-(\d{2})-(\d{2})$/);
    if (!m) continue;
    const name = m[3].replace(/\|/g, ' ').trim(); if (/\d-$/.test(name)) continue;
    const t = ' ' + norm(name) + ' ';
    if (/ dia /.test(t) && /loteka/.test(t)) continue;                 // Quiniela Loteka Dia (no esta en el catalogo)
    const id = mapLottery(t); if (!id) continue;
    const d = m[1] ? `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : date;
    if (d > date) continue;
    (out[d] = out[d] || {})[id] = [m[4], m[5], m[6]];
  }
  return out;
}
function slugs(date) {
  const [y, mo, d] = date.split('-'); const mes = MESES[Number(mo) - 1]; const dn = String(Number(d));
  return [`resultados-de-las-loterias-del-${dn}-de-${mes}-de-${y}-en-republica-dominicana`, `resultados-loterias-${dn}-${mes}-${y}`, `resultados-de-las-loterias-del-${d}-de-${mes}-de-${y}-en-republica-dominicana`].filter((v, i, a) => a.indexOf(v) === i);
}

function create({ BRD, DB, dataDir, log }) {
  const { U } = BRD;
  const adir = path.join(dataDir, 'archive'); fs.mkdirSync(adir, { recursive: true });
  const ldir = path.join(dataDir, 'logos'); fs.mkdirSync(ldir, { recursive: true });
  const afile = path.join(adir, 'lottery.json');
  let A = { days: {}, tried: {} }; try { A = Object.assign(A, JSON.parse(fs.readFileSync(afile, 'utf8'))); } catch (e) { }
  let dirty = false; const save = () => { if (!dirty) return; dirty = false; try { fs.writeFileSync(afile + '.tmp', JSON.stringify(A)); fs.renameSync(afile + '.tmp', afile); } catch (e) { log('archivo loterias', e.message); } };
  setInterval(save, 30000).unref();
  const status = { history: { running: false, days: 0, oldest: '', lastAt: 0, error: '', robots: '' }, logos: {} };
  const robots = {};

  async function get(url, binary) {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 20000);
    try { const r = await fetch(url, { signal: ac.signal, redirect: 'follow', headers: { 'User-Agent': UA, 'Accept': binary ? 'image/*' : 'text/html' } }); if (!r.ok) { const e = new Error('HTTP ' + r.status); e.code = r.status; throw e; } return binary ? { buf: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') || '', url: r.url } : await r.text(); }
    finally { clearTimeout(t); }
  }
  /* robots.txt (reglas para "*") */
  async function allowed(url) {
    const u = new URL(url); if (!robots[u.host]) {
      robots[u.host] = { dis: [], al: [] };
      try { const txt = await get(u.origin + '/robots.txt'); let on = false;
        txt.split('\n').forEach(l => { const [k, ...v] = l.split(':'); const key = k.trim().toLowerCase(), val = v.join(':').trim();
          if (key === 'user-agent') on = val === '*' || /aurasport/i.test(val); else if (on && key === 'disallow' && val) robots[u.host].dis.push(val); else if (on && key === 'allow' && val) robots[u.host].al.push(val); });
      } catch (e) { }
    }
    const r = robots[u.host]; const p = u.pathname; const best = (list) => Math.max(-1, ...list.filter(x => p.startsWith(x.replace(/\*.*$/, ''))).map(x => x.length));
    return best(r.al) >= best(r.dis);
  }

  const histOf = (lot, from) => Object.keys(A.days).filter(d => d >= from && A.days[d][lot]).sort().reverse().map(d => { const n = A.days[d][lot]; return { date: d, n1: n[0], n2: n[1], n3: n[2], src: 'archivo' }; });
  const dayOf = date => A.days[date] || {};
  function store(found, src) {
    let n = 0; for (const d in found) for (const id in found[d]) { const cur = (A.days[d] = A.days[d] || {}); if (!cur[id]) { cur[id] = found[d][id]; n++; } }
    if (n) dirty = true; return n;
  }

  /* lee el articulo de una fecha; devuelve {fecha:{id:nums}} o null si no existe */
  async function readDate(date) {
    for (const s of slugs(date)) {
      const url = RM + s + '/';
      if (!(await allowed(url))) { status.history.robots = 'robots.txt no permite ' + new URL(url).pathname; return null; }
      try { const html = await get(url); const f = parseArticle(html, date); if (Object.keys(f).length) return f; }
      catch (e) { if (e.code === 403 || e.code === 429) throw e; }
      await new Promise(r => setTimeout(r, DELAY / 2));
    }
    return null;
  }

  /* relleno hacia atras "hasta donde encuentre": 1 fecha cada ~6 s, se detiene tras 21 fechas seguidas sin articulo o 3 años */
  async function backfill() {
    if (status.history.running || (DB.cfg() || {}).autoResults === false) return; status.history.running = true;
    try {
      let d = U.addDays(U.today(), -1), misses = 0; const stop = U.addDays(U.today(), -1100);
      while (d > stop && misses < 21) {
        if (A.days[d] && Object.keys(A.days[d]).length >= 10) { d = U.addDays(d, -1); misses = 0; continue; }
        if (A.tried[d] && Date.now() - A.tried[d] < (d > U.addDays(U.today(), -4) ? 3 * 3600000 : 30 * 86400000)) { d = U.addDays(d, -1); misses++; continue; }
        let f = null; try { f = await readDate(d); } catch (e) { status.history.error = e.message + ' — la fuente no permite consultas; en pausa'; break; }
        A.tried[d] = Date.now(); dirty = true;
        if (f) { store(f); misses = 0; } else misses++;
        status.history.lastAt = Date.now(); status.history.days = Object.keys(A.days).length; status.history.oldest = Object.keys(A.days).sort()[0] || '';
        d = U.addDays(d, -1); await new Promise(r => setTimeout(r, DELAY));
      }
    } catch (e) { status.history.error = e.message; }
    finally { status.history.running = false; save(); }
  }

  /* lector para la publicacion automatica: articulo de hoy y de ayer */
  async function readRecent(today) {
    const found = {}; for (const d of [today, U.addDays(today, -1)]) {
      const f = await readDate(d).catch(e => { throw e; }); if (!f) continue; store(f);
      for (const day in f) for (const id in f[day]) if (!found[id] || found[id].date < day) found[id] = { date: day, nums: f[day][id] };
    }
    return found;
  }

  /* ---------- logos oficiales ---------- */
  async function fetchLogo(company) {
    const st = status.logos[company] = { at: Date.now() };
    for (const home of OFFICIAL[company] || []) {
      try {
        if (!(await allowed(home))) { st.error = 'robots.txt'; continue; }
        const html = await get(home); const base = new URL(home);
        const abs = u => { try { return new URL(u.replace(/&amp;/g, '&'), base).href; } catch (e) { return ''; } };
        const cands = [];
        for (const m of html.matchAll(/<img[^>]+>/gi)) { const tag = m[0]; const src = (tag.match(/(?:data-src|src)="([^"]+)"/i) || [])[1]; if (src && /logo/i.test(tag) && !/footer|partner|sponsor|banner/i.test(tag)) cands.push(abs(src)); }
        for (const m of html.matchAll(/<link[^>]+rel="(?:apple-touch-icon|icon)[^"]*"[^>]*>/gi)) { const h = (m[0].match(/href="([^"]+)"/i) || [])[1]; const sz = Number(((m[0].match(/sizes="(\d+)/) || [])[1]) || 0); if (h && (sz >= 120 || /apple/i.test(m[0]))) cands.push(abs(h)); }
        const og = (html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i) || [])[1]; if (og) cands.push(abs(og));
        for (const c of cands.filter(Boolean).slice(0, 6)) {
          try {
            const img = await get(c, true); if (!/^image\//.test(img.type) || img.buf.length < 300 || img.buf.length > 600000) continue;
            const ext = /svg/.test(img.type) ? 'svg' : /png/.test(img.type) ? 'png' : /webp/.test(img.type) ? 'webp' : /jpe?g/.test(img.type) ? 'jpg' : /icon/.test(img.type) ? 'ico' : 'img';
            fs.readdirSync(ldir).filter(f => f.startsWith(company + '.')).forEach(f => fs.unlinkSync(path.join(ldir, f)));
            fs.writeFileSync(path.join(ldir, `${company}.${ext}`), img.buf);
            Object.assign(st, { ok: true, src: c, error: '' }); return true;
          } catch (e) { }
        }
        st.error = 'no se encontró un logo en ' + home;
      } catch (e) { st.error = e.message; }
    }
    st.ok = false; return false;
  }
  async function refreshLogos(force) {
    for (const c of Object.keys(OFFICIAL)) {
      const has = fs.readdirSync(ldir).find(f => f.startsWith(c + '.'));
      const age = has ? Date.now() - fs.statSync(path.join(ldir, has)).mtimeMs : Infinity;
      if (!force && age < 7 * 86400000) continue;
      await fetchLogo(c).catch(() => { }); await new Promise(r => setTimeout(r, 3000));
    }
  }
  function logoFile(company) { const f = fs.readdirSync(ldir).find(x => x.startsWith(company + '.')); return f ? path.join(ldir, f) : null; }
  function logoUrl(company) { const f = logoFile(company); return f ? `logos/${company}?v=${Math.round(fs.statSync(f).mtimeMs / 1000)}` : ''; }

  function start() {
    setTimeout(() => { refreshLogos(false); }, 30000);
    setTimeout(() => backfill(), Number(process.env.FEEDS_START_MS || 60000));
    setInterval(() => backfill(), 6 * 3600000).unref();
    setInterval(() => refreshLogos(false), 24 * 3600000).unref();
  }

  return { start, status, histOf, dayOf, readRecent, backfill, refreshLogos, logoFile, logoUrl, parseArticle, store };
}
module.exports = { create, parseArticle, slugs, htmlLines };
