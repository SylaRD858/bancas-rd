/* =========================================================
   AuraSport — Tablero de resultados (loterías y deportes)
   Se usa en resultados.html (público) y en la app de venta.
   ========================================================= */
(function (global) {
  const COMPANIES = (global.BRD && global.BRD.COMPANIES) || {
    nacional: { name: 'Lotería Nacional', color: '#0a5c36', short: 'LN' }, leidsa: { name: 'Leidsa', color: '#0b4ea2', short: 'LE' }, loteka: { name: 'Loteka', color: '#e4002b', short: 'LK' },
    real: { name: 'Lotería Real', color: '#6b2fa0', short: 'LR' }, primera: { name: 'La Primera', color: '#f39200', short: 'LP' }, suerte: { name: 'La Suerte', color: '#00a19a', short: 'LS' },
    lotedom: { name: 'LoteDom', color: '#c8102e', short: 'LD' }, anguila: { name: 'Anguila', color: '#1d71b8', short: 'AN' }, king: { name: 'King Lottery', color: '#b8860b', short: 'KL' },
    florida: { name: 'Florida', color: '#ff7a00', short: 'FL' }, newyork: { name: 'New York', color: '#1f2a44', short: 'NY' }, otras: { name: 'Otras', color: '#64748b', short: '★' },
  };
  const SPORT_ICON = { beisbol: '⚾', baloncesto: '🏀', futbol_americano: '🏈', hockey: '🏒', futbol: '⚽', combate: '🥊', otro: '🎯' };
  const TZ = 'America/Santo_Domingo';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const partsOf = (d = new Date()) => { const o = {}; new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).forEach(p => o[p.type] = p.value); return o; };
  const today = () => { const p = partsOf(); return `${p.year}-${p.month}-${p.day}`; };
  const nowMins = () => { const p = partsOf(); return Number(p.hour) * 60 + Number(p.minute); };
  const addDays = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const toMins = h => { const [a, b] = String(h || '0:0').split(':').map(Number); return a * 60 + b; };
  const h12 = h => { const [a, b] = String(h).split(':').map(Number); return `${((a + 11) % 12) + 1}:${pad(b)} ${a < 12 ? 'AM' : 'PM'}`; };
  const timeOf = ts => new Intl.DateTimeFormat('es-DO', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(ts));
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const longDate = d => cap(new Intl.DateTimeFormat('es-DO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(d + 'T12:00:00Z')));
  const shortDate = d => new Intl.DateTimeFormat('es-DO', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(d + 'T12:00:00Z'));
  const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 55% 38%)`; };
  const initials = s => String(s || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).map(w => w[0]).join('').slice(0, 3).toUpperCase() || '?';

  /* logo con respaldo: insignia de color con iniciales debajo de la imagen */
  function logo(src, short, color, size = 44, round) {
    return `<span class="rb-logo ${round ? 'round' : ''}" style="--c:${color};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.34)}px"><b>${esc(short)}</b>${src ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" onload="this.classList.add('ok')" onerror="this.remove()">` : ''}</span>`;
  }
  const lotLogo = (l, size) => { const c = COMPANIES[l.company] || COMPANIES.otras; return logo(l.logo || l.logoSrc, c.short, c.color, size); };
  const compLogo = (id, list, size) => { const c = COMPANIES[id] || COMPANIES.otras; const l = list.find(x => x.company === id && (x.logo || x.logoSrc)); return logo(l && (l.logo || l.logoSrc), c.short, c.color, size); };
  const leagueLogo = (lg, size) => logo(lg && (lg.logo || lg.logoSrc), lg ? initials(lg.name.replace(/\(.*\)/, '')) : '?', lg ? hue(lg.id) : '#555', size);
  const teamLogo = (src, name, abbr, size = 34) => logo(src, abbr || initials(name), hue(name), size, true);

  /* ---------- fuentes de datos ---------- */
  function remoteSource(base = '') {
    const get = async u => { const r = await fetch(base + u, { cache: 'no-store' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; };
    return {
      live: true, details: true,
      day: date => get('api/board?date=' + date),
      history: async (lot, days) => (await get(`api/board/history?lot=${encodeURIComponent(lot)}&days=${days}`)).results || [],
      game: (league, ext) => get(`api/sport/game?league=${encodeURIComponent(league)}&ext=${encodeURIComponent(ext)}`),
      team: (league, id) => get(`api/sport/team?league=${encodeURIComponent(league)}&team=${encodeURIComponent(id)}`),
      standings: league => get(`api/sport/standings?league=${encodeURIComponent(league)}`),
    };
  }
  function localSource() {
    const { DB, Lot } = global.BRD;
    const no = async () => { throw new Error('Disponible cuando el sistema trabaja con el servidor central.'); };
    return {
      live: false, details: false,
      async day(date) {
        return {
          now: Date.now(), today: today(), date,
          lotteries: Lot.list().filter(l => l.active !== false).map(l => ({ id: l.id, name: l.name, company: l.company || 'otras', time: Lot.timeFor(l, date), plays: Lot.playsOn(l, date), logo: l.logo || '', logoSrc: l.logoSrc || '' })),
          results: Object.fromEntries(DB.all('results').filter(r => r.date === date).map(r => [r.lot, r])),
          leagues: DB.all('leagues').filter(l => l.active !== false).sort((a, b) => (a.order || 0) - (b.order || 0)),
          games: DB.all('games').filter(g => g.date === date && g.status !== 'cancelado').sort((a, b) => a.start - b.start),
        };
      },
      async history(lot, days) { const from = addDays(today(), -days); return DB.all('results').filter(r => r.lot === lot && r.date >= from).sort((a, b) => b.date.localeCompare(a.date)); },
      game: no, team: no, standings: no,
    };
  }

  /* ---------- tablero ---------- */
  function mount(root, opts = {}) {
    const B = global.BRD; const useLocal = B && B.DB && B.DB.mode && B.DB.mode !== 'servidor';
    const src = opts.source || (useLocal ? localSource() : remoteSource(opts.base || ''));
    const S = Object.assign({ date: today(), tab: 'loterias', comp: 'todas', league: 'todas', view: null, stack: [], data: null, err: '', loadedAt: 0 }, opts.state || {});
    S.stack = S.stack || []; let timer = null, alive = true; const hist = {}; let V = null; // datos de la vista abierta

    async function load(silent) {
      try { S.data = await src.day(S.date); S.err = ''; S.loadedAt = Date.now(); }
      catch (e) { S.err = 'Sin conexión con el servidor de resultados. Reintentando…'; }
      if (S.view && silent && ['game'].includes(S.view.k) && V && V.status === 'en_vivo') await openData(true);
      if (alive) draw();
    }
    /* navegación entre vistas */
    function go(view) { if (S.view) S.stack.push(S.view); S.view = view; V = null; draw(); openData(); root.scrollIntoView && root.scrollIntoView({ block: 'start' }); }
    function back() { S.view = S.stack.pop() || null; V = null; draw(); if (S.view) openData(); }
    async function openData(quiet) {
      const v = S.view; if (!v) return;
      try {
        if (v.k === 'game') V = await src.game(v.league, v.ext);
        else if (v.k === 'team') V = await src.team(v.league, v.id);
        else if (v.k === 'stand') V = await src.standings(v.league);
        else if (v.k === 'lot' || v.k === 'comp') { const ids = v.k === 'lot' ? [v.id] : S.data.lotteries.filter(l => l.company === v.id).map(l => l.id); for (const id of ids) if (!hist[id]) hist[id] = await src.history(id, 1100); V = { ok: 1 }; }
      } catch (e) { V = { error: e.message }; }
      if (alive && S.view === v) draw();
    }

    function header() {
      const d = S.data; const liveN = d ? d.games.filter(g => g.status === 'en_vivo').length : 0;
      const isToday = S.date === today();
      return `<div class="rb-head">
        <div class="rb-dates"><button class="rb-btn" data-nav="-1" title="Día anterior">‹</button>
          <label class="rb-date"><span>${isToday ? 'Hoy · ' : ''}${esc(longDate(S.date))}</span><input type="date" id="rb-d" value="${S.date}" max="${addDays(today(), 30)}"></label>
          <button class="rb-btn" data-nav="1" title="Día siguiente">›</button>${isToday ? '' : '<button class="rb-btn rb-today" data-today>Hoy</button>'}</div>
        <div class="rb-tabs"><button class="rb-tab ${S.tab === 'loterias' ? 'on' : ''}" data-rbtab="loterias">🎱 Loterías</button><button class="rb-tab ${S.tab === 'deportes' ? 'on' : ''}" data-rbtab="deportes">🏟️ Deportes${liveN ? ` <i class="rb-live-dot"></i> ${liveN}` : ''}</button></div>
        <div class="rb-upd">${S.err ? `<span class="rb-err">${esc(S.err)}</span>` : S.loadedAt ? `<i class="rb-live-dot ${src.live ? '' : 'off'}"></i> Actualizado ${esc(timeOf(S.loadedAt))}` : 'Cargando…'}</div>
      </div>`;
    }
    const backBar = title => `<div class="rb-crumb"><button class="rb-btn" data-back>‹ Volver</button><span>${title}</span></div>`;
    const loading = () => V && V.error ? `<div class="rb-empty">${esc(V.error)}</div>` : '<div class="rb-empty">Cargando…</div>';
    const companyLogo = (id, size) => { const c = COMPANIES[id] || COMPANIES.otras; const l = S.data.lotteries.find(x => x.company === id && (x.logo || x.logoSrc)); return logo((l && (l.logo || l.logoSrc)) || (S.data.companyLogos || {})[id], c.short, c.color, size); };

    /* =============== LOTERÍAS =============== */
    function lotStatus(l, r) {
      if (r) return { k: 'ok', t: 'Resultado' };
      if (!l.plays) return { k: 'off', t: 'No juega' };
      if (S.date < today()) return { k: 'off', t: 'Sin resultado' };
      if (S.date > today()) return { k: 'next', t: h12(l.time) };
      const m = nowMins(), t = toMins(l.time);
      if (m < t) { const left = t - m; return { k: 'next', t: left < 60 ? `En ${left} min` : `A las ${h12(l.time)}` }; }
      return { k: 'wait', t: m - t < 90 ? 'Sorteando / esperando' : 'Esperando resultado' };
    }
    function lotteries() {
      const d = S.data; const lots = d.lotteries; const comps = [...new Set(lots.map(l => l.company))].sort((a, b) => Object.keys(COMPANIES).indexOf(a) - Object.keys(COMPANIES).indexOf(b));
      const shown = lots.filter(l => S.comp === 'todas' || l.company === S.comp);
      const done = lots.filter(l => d.results[l.id]).length, playing = lots.filter(l => l.plays).length;
      let next = null; if (S.date === today()) { const m = nowMins(); next = lots.filter(l => l.plays && !d.results[l.id] && toMins(l.time) > m).sort((a, b) => toMins(a.time) - toMins(b.time))[0]; }
      const head = c => `<h3><button class="rb-link" data-comp-open="${esc(c)}">${companyLogo(c, 30)} ${esc((COMPANIES[c] || COMPANIES.otras).name)} <small class="mut">ver historial ›</small></button></h3>`;
      return `<div class="rb-chips">${chip('todas', '<span class="rb-all">★</span>', 'Todas', S.comp === 'todas', 'comp')}${comps.map(c => chip(c, companyLogo(c, 26), (COMPANIES[c] || COMPANIES.otras).name, S.comp === c, 'comp')).join('')}</div>
        <div class="rb-summary"><span><b>${done}</b> de ${playing} sorteos con resultado</span>${next ? `<span class="rb-next">⏱ Próximo: <b>${esc(next.name)}</b> a las ${h12(next.time)} (en ${toMins(next.time) - nowMins()} min)</span>` : ''}</div>
        ${S.comp === 'todas' ? '<div class="rb-groups">' + comps.map(c => { const ls = shown.filter(l => l.company === c); return ls.length ? `<div class="rb-group">${head(c)}<div class="rb-grid">${ls.map(lotCard).join('')}</div></div>` : ''; }).join('') + '</div>'
        : `<div class="rb-group">${head(S.comp)}<div class="rb-grid">${shown.map(lotCard).join('')}</div></div>`}`;
    }
    const balls = (r, cls = '') => r ? `<span class="rb-balls ${cls}">${[r.n1, r.n2, r.n3].map((n, i) => `<span class="rb-ball p${i + 1}">${esc(n)}</span>`).join('')}</span>` : `<span class="rb-balls ${cls}"><span class="rb-ball e">–</span><span class="rb-ball e">–</span><span class="rb-ball e">–</span></span>`;
    function lotCard(l) {
      const r = S.data.results[l.id]; const st = lotStatus(l, r);
      return `<button class="rb-card rb-lot st-${st.k}" data-lot="${esc(l.id)}">
        <div class="rb-lot-top">${lotLogo(l, 46)}<div><b>${esc(l.name)}</b><small>${h12(l.time)}</small></div></div>
        ${balls(r)}
        <div class="rb-st"><span class="rb-pill ${st.k}">${esc(st.t)}</span>${r && r.source === 'auto' ? '<small title="Publicado automáticamente">auto</small>' : ''}</div></button>`;
    }
    /* página de una empresa: todas sus loterías, últimos 21 días */
    function companyView(id) {
      const c = COMPANIES[id] || COMPANIES.otras; const lots = S.data.lotteries.filter(l => l.company === id);
      if (!V) return backBar(esc(c.name)) + loading();
      const dates = Array.from({ length: 21 }, (_, i) => addDays(S.date, -i));
      const by = {}; lots.forEach(l => (hist[l.id] || []).forEach(r => (by[r.date] = by[r.date] || {})[l.id] = r));
      const total = lots.reduce((a, l) => a + (hist[l.id] || []).length, 0);
      return `${backBar(esc(c.name))}<div class="rb-card rb-hero">${companyLogo(id, 72)}<div><h2>${esc(c.name)}</h2><div class="mut">${lots.length} sorteo(s) · ${total} resultados guardados</div></div></div>
        <div class="rb-grid" style="margin-bottom:14px">${lots.map(lotCard).join('')}</div>
        <div class="rb-card"><h3>Últimos 21 días</h3><div class="rb-tw"><table class="rb-t"><thead><tr><th>Fecha</th>${lots.map(l => `<th><button class="rb-link" data-lot="${esc(l.id)}">${esc(l.name)}</button><br><small>${h12(l.time)}</small></th>`).join('')}</tr></thead>
        <tbody>${dates.map(dd => `<tr><td class="rb-dt"><button class="rb-link" data-goto="${dd}">${esc(shortDate(dd))}</button></td>${lots.map(l => { const r = (by[dd] || {})[l.id]; return `<td>${r ? balls(r, 'sm') : '<span class="mut">—</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div></div>`;
    }
    /* página de una lotería: calendario mensual, estadísticas y búsqueda */
    function lotView(id) {
      const l = S.data.lotteries.find(x => x.id === id); if (!l) { S.view = null; return lotteries(); }
      const c = COMPANIES[l.company] || COMPANIES.otras; const title = esc(l.name);
      if (!V) return backBar(title) + loading();
      const all = hist[id] || []; const period = S.view.period || 90; const from = addDays(today(), -period);
      const h = all.filter(r => r.date >= from);
      const freq = {}, pos1 = {}, pairs = {};
      h.forEach(r => { const ns = [r.n1, r.n2, r.n3]; ns.forEach(n => freq[n] = (freq[n] || 0) + 1); pos1[r.n1] = (pos1[r.n1] || 0) + 1; [[0, 1], [0, 2], [1, 2]].forEach(([a, b]) => { const k = [ns[a], ns[b]].sort().join('-'); pairs[k] = (pairs[k] || 0) + 1; }); });
      const hot = Object.entries(freq).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12);
      const last = {}; all.slice().reverse().forEach(r => [r.n1, r.n2, r.n3].forEach(n => last[n] = r.date));
      const cold = Array.from({ length: 100 }, (_, i) => pad(i)).map(n => [n, last[n] || '']).sort((a, b) => (a[1] || '0').localeCompare(b[1] || '0')).slice(0, 12);
      const topPairs = Object.entries(pairs).sort((a, b) => b[1] - a[1]).slice(0, 10);
      const r = S.data.results[id];
      // calendario
      const ym = S.view.month || S.date.slice(0, 7); const [yy, mm] = ym.split('-').map(Number);
      const first = new Date(Date.UTC(yy, mm - 1, 1)); const days = new Date(Date.UTC(yy, mm, 0)).getUTCDate(); const lead = first.getUTCDay();
      const byD = {}; all.forEach(x => byD[x.date] = x);
      const prevM = new Date(Date.UTC(yy, mm - 2, 1)).toISOString().slice(0, 7), nextM = new Date(Date.UTC(yy, mm, 1)).toISOString().slice(0, 7);
      const monthName = cap(new Intl.DateTimeFormat('es-DO', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(first));
      const cal = `<div class="rb-cal-h"><button class="rb-btn" data-month="${prevM}">‹</button><b>${esc(monthName)}</b><button class="rb-btn" data-month="${nextM}" ${nextM > today().slice(0, 7) ? 'disabled' : ''}>›</button></div>
        <div class="rb-cal">${['D', 'L', 'M', 'M', 'J', 'V', 'S'].map(x => `<div class="rb-cal-w">${x}</div>`).join('')}${'<div></div>'.repeat(lead)}${Array.from({ length: days }, (_, i) => { const dd = `${ym}-${pad(i + 1)}`; const x = byD[dd]; return `<div class="rb-cal-d ${x ? 'has' : ''} ${dd === today() ? 'today' : ''}"><small>${i + 1}</small>${x ? `<b>${x.n1}</b><span>${x.n2} ${x.n3}</span>` : ''}</div>`; }).join('')}</div>`;
      // búsqueda de número
      const q = S.view.q || ''; const hits = /^\d{2}$/.test(q) ? all.filter(x => [x.n1, x.n2, x.n3].includes(q)) : [];
      const since = q && hits[0] ? Math.round((new Date(today() + 'T12:00:00Z') - new Date(hits[0].date + 'T12:00:00Z')) / 86400000) : null;
      return `${backBar(`<button class="rb-link" data-comp-open="${esc(l.company)}">${esc(c.name)}</button> › ${title}`)}
        <div class="rb-card rb-hero">${lotLogo(l, 72)}<div><h2>${title}</h2><div class="mut">${esc(c.name)} · sorteo ${h12(l.time)} · ${all.length} resultados guardados${all.length ? ' desde ' + esc(shortDate(all[all.length - 1].date)) : ''}</div>${balls(r, 'big')}</div></div>
        <div class="rb-cols"><div><div class="rb-card">${cal}</div>
          <div class="rb-card"><h3>🔎 ¿Cuándo salió un número?</h3><div class="rb-row"><input id="rb-q" maxlength="2" inputmode="numeric" placeholder="Ej. 25" value="${esc(q)}" style="width:90px"><button class="rb-btn" id="rb-qb">Buscar</button></div>
            ${q ? (hits.length ? `<p class="small">El <b>${esc(q)}</b> ha salido <b>${hits.length}</b> ${hits.length === 1 ? 'vez' : 'veces'} en ${all.length} sorteos (${hits.filter(x => x.n1 === q).length} en 1ra). Última vez: ${esc(shortDate(hits[0].date))}${since ? ` (hace ${since} días)` : ''}.</p><div class="rb-hist">${hits.slice(0, 40).map(x => `<div class="rb-hrow"><span>${esc(shortDate(x.date))}</span>${balls(x, 'sm')}</div>`).join('')}</div>` : `<p class="small mut">El ${esc(q)} no aparece en los resultados guardados.</p>`) : ''}</div>
          <div class="rb-card"><h3>Últimos sorteos</h3><div class="rb-hist">${all.slice(0, 60).map(x => `<div class="rb-hrow"><button class="rb-link" data-goto="${x.date}">${esc(shortDate(x.date))}</button>${balls(x, 'sm')}</div>`).join('') || '<p class="mut">Todavía no hay resultados guardados para esta lotería.</p>'}</div></div></div>
        <div><div class="rb-card"><div class="rb-row" style="justify-content:space-between"><h3 style="margin:0">Estadísticas</h3><div class="rb-seg">${[[30, '30 días'], [90, '3 meses'], [365, '1 año'], [1100, 'Todo']].map(([n, t]) => `<button class="${period === n ? 'on' : ''}" data-period="${n}">${t}</button>`).join('')}</div></div>
          <p class="mut small">${h.length} sorteos en el período</p>
          <h4>🔥 Números que más salen</h4><div class="rb-freq">${hot.map(([n, k]) => `<div><span class="rb-ball">${n}</span><small>${k} ${k === 1 ? 'vez' : 'veces'}${pos1[n] ? ` · ${pos1[n]} en 1ra` : ''}</small></div>`).join('') || '<p class="mut">—</p>'}</div>
          <h4>🧊 Números atrasados</h4><div class="rb-freq">${all.length ? cold.map(([n, dd]) => `<div><span class="rb-ball e2">${n}</span><small>${dd ? 'último ' + esc(shortDate(dd)) : 'no ha salido'}</small></div>`).join('') : '<p class="mut">—</p>'}</div>
          <h4>🤝 Parejas (palé) que más se repiten</h4><div class="rb-pairs">${topPairs.map(([k, n]) => `<div><b>${k.replace('-', ' – ')}</b><small>${n} ${n === 1 ? 'vez' : 'veces'}</small></div>`).join('') || '<p class="mut">—</p>'}</div></div></div></div>`;
    }

    /* =============== DEPORTES =============== */
    function sports() {
      const d = S.data; const lgs = d.leagues.filter(l => d.games.some(g => g.league === l.id));
      const games = d.games.filter(g => S.league === 'todas' || (S.league === 'vivo' ? g.status === 'en_vivo' : g.league === S.league));
      const liveN = d.games.filter(g => g.status === 'en_vivo').length;
      const groups = [['en_vivo', '🔴 En vivo'], ['programado', '🕒 Próximos'], ['final', '✅ Finalizados'], ['suspendido', '⛔ Suspendidos']];
      const sel = d.leagues.find(l => l.id === S.league);
      return `<div class="rb-chips">${chip('todas', '<span class="rb-all">★</span>', 'Todas', S.league === 'todas', 'league')}${liveN ? chip('vivo', '<i class="rb-live-dot"></i>', 'En vivo (' + liveN + ')', S.league === 'vivo', 'league') : ''}${lgs.map(l => chip(l.id, leagueLogo(l, 26), l.name, S.league === l.id, 'league')).join('')}</div>
        <div class="rb-summary"><span>${d.games.length} juego(s) ${d.archived ? 'en el archivo de este día' : 'este día'}</span>${src.details ? `<span class="rb-row">${(sel ? [sel] : d.leagues.filter(l => ['lidom', 'mlb', 'nba', 'nfl'].includes(l.id))).map(l => `<button class="rb-btn sm" data-stand="${esc(l.id)}">📊 Tabla ${esc(l.name.replace(/\(.*\)/, '').trim())}</button>`).join('')}</span>` : ''}</div>
        ${!d.games.length ? `<div class="rb-empty">No hay juegos para esta fecha en las ligas activas.</div>` : ''}
        ${groups.map(([k, t]) => { const gs = games.filter(g => g.status === k); return gs.length ? `<div class="rb-group"><h3>${t} <small class="mut">${gs.length}</small></h3><div class="rb-grid g">${gs.map(gameCard).join('')}</div></div>` : ''; }).join('')}`;
    }
    const tLink = (lg, id, html) => id && src.details ? `<span class="rb-tl" data-team="${esc(lg)}|${esc(id)}" role="link" tabindex="0">${html}</span>` : html;
    function gameCard(g) {
      const lg = S.data.leagues.find(l => l.id === g.league); const fin = g.status === 'final'; const has = g.scoreAway != null && g.scoreHome != null;
      const wA = fin && has && g.scoreAway > g.scoreHome, wH = fin && has && g.scoreHome > g.scoreAway;
      const row = (name, lg2, abbr, rec, sc, win, tid) => `<div class="rb-team ${win ? 'win' : ''} ${fin && !win && has ? 'lose' : ''}">${tLink(g.league, tid, teamLogo(lg2, name, abbr))}<div class="rb-tn">${tLink(g.league, tid, `<b>${esc(name)}</b>`)}${rec ? `<small>${esc(rec)}</small>` : ''}</div><span class="rb-sc">${has ? esc(sc) : ''}</span></div>`;
      const ext = g.extId || (String(g.id).includes(':') ? g.id : '');
      return `<div class="rb-card rb-game st-${g.status} ${ext && src.details ? 'click' : ''}" ${ext && src.details ? `data-game="${esc(g.league)}|${esc(ext)}"` : ''}>
        <div class="rb-gtop">${lg ? leagueLogo(lg, 20) : ''}<small>${esc(lg ? lg.name : '')}</small><span class="rb-pill ${g.status === 'en_vivo' ? 'live' : g.status === 'final' ? 'ok' : 'next'}">${g.status === 'en_vivo' ? '● ' + esc(g.period || 'En vivo') : g.status === 'final' ? esc(g.period && !/final/i.test(g.period) ? g.period : 'Final') : g.status === 'suspendido' ? 'Suspendido' : esc(timeOf(g.start))}</span></div>
        ${row(g.away, g.awayLogo, g.awayAbbr, g.awayRec, g.scoreAway, wA, g.awayId)}${row(g.home, g.homeLogo, g.homeAbbr, g.homeRec, g.scoreHome, wH, g.homeId)}
        <div class="rb-gfoot">${g.venue ? `<small>📍 ${esc(g.venue)}</small>` : '<span></span>'}${ext && src.details ? '<small class="rb-more">Detalles ›</small>' : ''}</div></div>`;
    }
    function gameView() {
      const v = S.view; const lg = S.data.leagues.find(l => l.id === v.league) || { name: '' };
      if (!V || V.error) return backBar(esc(lg.name)) + loading();
      const g = V; const has = g.scoreAway != null; const fin = g.status === 'final';
      const side = (w) => `<div class="rb-gside ${fin && has && ((w === 'away' && g.scoreAway > g.scoreHome) || (w === 'home' && g.scoreHome > g.scoreAway)) ? 'win' : ''}">${tLink(g.league, g[w + 'Id'], teamLogo(g[w + 'Logo'], g[w], g[w + 'Abbr'], 72))}${tLink(g.league, g[w + 'Id'], `<b>${esc(g[w])}</b>`)}<small>${esc(g[w + 'Rec'] || '')}</small><small class="mut">${w === 'away' ? 'Visitante' : 'Local'}</small></div>`;
      const ls = g.linescore;
      return `${backBar(`${leagueLogo(lg, 22)} ${esc(lg.name)}`)}
        <div class="rb-card rb-ghero">${side('away')}<div class="rb-gmid"><div class="rb-gscore">${has ? `${esc(g.scoreAway)} <span>–</span> ${esc(g.scoreHome)}` : 'vs'}</div><span class="rb-pill ${g.status === 'en_vivo' ? 'live' : fin ? 'ok' : 'next'}">${g.status === 'en_vivo' ? '● ' + esc(g.period) : fin ? esc(g.period || 'Final') : esc(longDate(g.date || S.date)) + ' · ' + esc(timeOf(g.start))}</span>${g.venue ? `<small class="mut">📍 ${esc(g.venue)}</small>` : ''}</div>${side('home')}</div>
        ${ls && ls.periods.length ? `<div class="rb-card"><h3>Marcador por ${(lg.sport === 'beisbol') ? 'entrada' : 'período'}</h3><div class="rb-tw"><table class="rb-t rb-ls"><thead><tr><th></th>${ls.periods.map(p => `<th>${esc(p)}</th>`).join('')}${ls.totals.map(t => `<th class="tot">${esc(t)}</th>`).join('')}</tr></thead><tbody>
          <tr><td>${esc(g.awayAbbr || g.away)}</td>${ls.away.map(x => `<td>${esc(x)}</td>`).join('')}${ls.awayT.map(x => `<td class="tot">${esc(x ?? '')}</td>`).join('')}</tr>
          <tr><td>${esc(g.homeAbbr || g.home)}</td>${ls.home.map(x => `<td>${esc(x)}</td>`).join('')}${ls.homeT.map(x => `<td class="tot">${esc(x ?? '')}</td>`).join('')}</tr></tbody></table></div></div>` : ''}
        <div class="rb-cols">${g.stats && g.stats.length ? `<div class="rb-card"><h3>Estadísticas del juego</h3><table class="rb-t rb-cmp"><thead><tr><th>${esc(g.awayAbbr || g.away)}</th><th></th><th>${esc(g.homeAbbr || g.home)}</th></tr></thead><tbody>${g.stats.map(([k, a, b]) => `<tr><td>${esc(a)}</td><td class="mut">${esc(k)}</td><td>${esc(b)}</td></tr>`).join('')}</tbody></table></div>` : `<div class="rb-card"><h3>Estadísticas</h3><p class="mut">${g.status === 'programado' ? 'Las estadísticas aparecen cuando empiece el juego.' : 'Sin estadísticas disponibles.'}</p></div>`}
        <div>${['away', 'home'].map(w => (g.leaders && g.leaders[w] && g.leaders[w].length) ? `<div class="rb-card"><h3>⭐ Destacados · ${esc(g[w])}</h3>${g.leaders[w].map(x => `<div class="rb-hrow"><span>${x.cat ? `<small class="mut">${esc(x.cat)}</small><br>` : ''}<b>${esc(x.name)}</b></span><span>${esc(x.line)}</span></div>`).join('')}</div>` : '').join('')}
          ${g.scorers && g.scorers.length ? `<div class="rb-card"><h3>⚽ Goles</h3>${g.scorers.map(x => `<div class="rb-hrow"><span>${esc(x)}</span></div>`).join('')}</div>` : ''}
          ${g.notes && g.notes.length ? `<div class="rb-card"><h3>Información</h3>${g.notes.map(x => `<p class="small">${esc(x)}</p>`).join('')}</div>` : ''}</div></div>
        <div class="rb-row"><button class="rb-btn" data-team="${esc(g.league)}|${esc(g.awayId)}">Ver ${esc(g.away)} ›</button><button class="rb-btn" data-team="${esc(g.league)}|${esc(g.homeId)}">Ver ${esc(g.home)} ›</button><button class="rb-btn" data-stand="${esc(g.league)}">📊 Tabla de posiciones</button></div>`;
    }
    function teamView() {
      const v = S.view; const lg = S.data.leagues.find(l => l.id === v.league) || { name: '' };
      if (!V || V.error) return backBar(esc(lg.name)) + loading();
      const t = V; const tid = String(t.id);
      const done = t.games.filter(g => g.status === 'final').sort((a, b) => b.start - a.start); const next = t.games.filter(g => g.status !== 'final' && g.status !== 'suspendido' && g.start > Date.now() - 6 * 3600000).sort((a, b) => a.start - b.start);
      const res = g => { const me = g.homeId === tid ? 'home' : 'away', op = me === 'home' ? 'away' : 'home'; const a = me === 'home' ? g.scoreHome : g.scoreAway, b = me === 'home' ? g.scoreAway : g.scoreHome; return { me, op, a, b, w: a > b ? 'G' : a < b ? 'P' : 'E' }; };
      const last10 = done.slice(0, 10).map(g => res(g).w); const streak = (() => { if (!done.length) return ''; const f = res(done[0]).w; let n = 0; for (const g of done) { if (res(g).w === f) n++; else break; } return f + n; })();
      const row = g => { const r = res(g); const ext = g.extId || g.id; return `<div class="rb-hrow click" data-game="${esc(g.league)}|${esc(ext)}"><span class="rb-tdate">${esc(shortDate(g.date))}</span><span class="rb-opp">${r.me === 'home' ? 'vs' : '@'} ${tLink(g.league, g[r.op + 'Id'], teamLogo(g[r.op + 'Logo'], g[r.op], g[r.op + 'Abbr'], 26) + ' ' + esc(g[r.op]))}</span>${g.status === 'final' ? `<span><b class="rb-wl ${r.w}">${r.w}</b> ${esc(r.a)}-${esc(r.b)}</span>` : `<span class="mut">${esc(timeOf(g.start))}</span>`}</div>`; };
      return `${backBar(`${leagueLogo(lg, 22)} <button class="rb-link" data-stand="${esc(v.league)}">${esc(lg.name)}</button> › ${esc(t.name)}`)}
        <div class="rb-card rb-hero" ${t.color ? `style="border-left:6px solid ${esc(t.color)}"` : ''}>${teamLogo(t.logo, t.name, t.abbr, 84)}<div><h2>${esc(t.name)}</h2><div class="rb-row"><span class="rb-kpi"><small>Récord</small><b>${esc(t.record || '—')}</b></span>${streak ? `<span class="rb-kpi"><small>Racha</small><b>${esc(streak)}</b></span>` : ''}${last10.length ? `<span class="rb-kpi"><small>Últimos ${last10.length}</small><b>${last10.filter(x => x === 'G').length}-${last10.filter(x => x === 'P').length}</b></span>` : ''}</div>${t.standing ? `<div class="mut small">${esc(t.standing)}</div>` : ''}
        ${last10.length ? `<div class="rb-form">${last10.slice().reverse().map(x => `<b class="rb-wl ${x}">${x}</b>`).join('')}</div>` : ''}</div></div>
        <div class="rb-cols"><div class="rb-card"><h3>Resultados de la temporada <small class="mut">${done.length}</small></h3><div class="rb-hist">${done.map(row).join('') || '<p class="mut">Sin juegos finalizados.</p>'}</div></div>
        <div class="rb-card"><h3>Próximos juegos <small class="mut">${next.length}</small></h3><div class="rb-hist">${next.slice(0, 40).map(row).join('') || '<p class="mut">No hay juegos programados.</p>'}</div></div></div>`;
    }
    function standView() {
      const v = S.view; const lg = S.data.leagues.find(l => l.id === v.league) || { name: '' };
      if (!V || V.error) return backBar(esc(lg.name)) + loading();
      return `${backBar(`${leagueLogo(lg, 22)} ${esc(lg.name)} · Tabla de posiciones`)}
        ${(V.groups || []).map(gr => `<div class="rb-card"><h3>${esc(gr.name)}</h3><div class="rb-tw"><table class="rb-t rb-st"><thead><tr><th>#</th><th>Equipo</th>${gr.cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${gr.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${tLink(v.league, r.id, `${teamLogo(r.logo, r.name, '', 24)} <b>${esc(r.name)}</b>`)}</td>${r.v.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`).join('') || '<div class="rb-empty">Tabla no disponible para esta liga.</div>'}`;
    }
    const chip = (id, icon, name, on, kind) => `<button class="rb-chip ${on ? 'on' : ''}" data-${kind}="${esc(id)}">${icon}<span>${esc(name)}</span></button>`;

    function body() {
      if (!S.data) return '<div class="rb-empty">Cargando resultados…</div>';
      const v = S.view;
      if (v) return v.k === 'lot' ? lotView(v.id) : v.k === 'comp' ? companyView(v.id) : v.k === 'game' ? gameView() : v.k === 'team' ? teamView() : v.k === 'stand' ? standView() : '';
      return S.tab === 'loterias' ? lotteries() : sports();
    }
    function draw() {
      const y = window.scrollY;
      root.innerHTML = `<div class="rb">${header()}<div class="rb-body">${body()}</div></div>`;
      window.scrollTo(0, y);
      const on = (sel, fn) => root.querySelectorAll(sel).forEach(b => b.addEventListener('click', e => { e.stopPropagation(); fn(b, e); }));
      on('[data-rbtab]', b => { S.tab = b.dataset.rbtab; S.view = null; S.stack = []; draw(); });
      on('[data-comp]', b => { S.comp = b.dataset.comp; draw(); });
      on('[data-league]', b => { S.league = b.dataset.league; draw(); });
      on('[data-lot]', b => go({ k: 'lot', id: b.dataset.lot }));
      on('[data-comp-open]', b => go({ k: 'comp', id: b.dataset.compOpen }));
      on('[data-game]', b => { const [league, ext] = b.dataset.game.split('|'); go({ k: 'game', league, ext }); });
      on('[data-team]', b => { const [league, id] = b.dataset.team.split('|'); if (id) go({ k: 'team', league, id }); });
      on('[data-stand]', b => go({ k: 'stand', league: b.dataset.stand }));
      on('[data-back]', () => back());
      on('[data-period]', b => { S.view.period = Number(b.dataset.period); draw(); });
      on('[data-month]', b => { S.view.month = b.dataset.month; draw(); });
      on('[data-goto]', b => { S.date = b.dataset.goto; S.view = null; S.stack = []; S.tab = 'loterias'; S.data = null; draw(); load(); });
      const qb = root.querySelector('#rb-qb'), qi = root.querySelector('#rb-q');
      if (qb) { const f = () => { S.view.q = (qi.value || '').replace(/\D/g, '').padStart(2, '0').slice(-2); draw(); }; qb.onclick = f; qi.onkeydown = e => { if (e.key === 'Enter') f(); }; }
      on('[data-nav]', b => { S.date = addDays(S.date, Number(b.dataset.nav)); S.data = null; S.view = null; S.stack = []; draw(); load(); });
      on('[data-today]', () => { S.date = today(); S.data = null; S.view = null; S.stack = []; draw(); load(); });
      const di = root.querySelector('#rb-d'); if (di) di.onchange = () => { if (di.value) { S.date = di.value; S.data = null; S.view = null; S.stack = []; draw(); load(); } };
      if (opts.onState) opts.onState(S);
    }

    draw(); load();
    const every = opts.interval || (src.live ? 20000 : 30000);
    timer = setInterval(() => { if (!document.hidden && !(S.view && S.view.k !== 'game')) load(true); }, every);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && alive && !S.view) load(true); });
    return { reload: () => load(true), destroy() { alive = false; clearInterval(timer); }, state: S };
  }

  const api = { mount, remoteSource, localSource, logo, COMPANIES, SPORT_ICON };
  if (global.BRD) global.BRD.Results = api; global.AuraResults = api;
})(typeof window !== 'undefined' ? window : globalThis);
