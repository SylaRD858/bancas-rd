/* AuraSport - datos deportivos ampliados (servidor):
   - juegos de cualquier fecha (archivo en disco por dia, se descarga una sola vez)
   - detalle de juego (marcador por periodo, estadisticas, lideres)
   - pagina de equipo (calendario y resultados de la temporada)
   - tabla de posiciones por liga
   Fuentes: ESPN (API publica de marcadores) y MLB StatsAPI (LIDOM). */
'use strict';
const fs = require('fs'), path = require('path');

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/';
const ESPN2 = 'https://site.api.espn.com/apis/v2/sports/';
const MLB = 'https://statsapi.mlb.com/api/v1';
const LIDOM = ['tigres del licey', 'leones del escogido', 'aguilas cibaenas', 'toros del este', 'estrellas orientales', 'gigantes del cibao'];
const nk = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const isLidom = (a, b) => LIDOM.includes(nk(a)) && LIDOM.includes(nk(b));

function create({ BRD, DB, dataDir }) {
  const { U } = BRD;
  const dir = path.join(dataDir, 'archive', 'sports-v2'); /* v2: filtro exacto de LIDOM */ fs.mkdirSync(dir, { recursive: true });
  const mem = new Map(); const pending = new Map();
  const cacheGet = (k, ttl) => { const h = mem.get(k); return h && (ttl === Infinity || Date.now() - h.at < ttl) ? h.v : null; };
  const cacheSet = (k, v) => { mem.set(k, { at: Date.now(), v }); if (mem.size > 400) mem.delete(mem.keys().next().value); return v; };
  async function json(url) {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 20000);
    try { const r = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'AuraSport/3.2 (resultados)' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    finally { clearTimeout(t); }
  }
  /* una sola descarga a la vez por clave */
  function once(key, fn) { if (pending.has(key)) return pending.get(key); const p = fn().finally(() => pending.delete(key)); pending.set(key, p); return p; }
  const league = id => DB.get('leagues', id);
  const statusOf = st => st.state === 'pre' ? (/postpon|cancel|suspend/i.test(st.name || '') ? 'suspendido' : 'programado') : st.state === 'in' ? 'en_vivo' : (st.completed ? 'final' : 'en_vivo');

  function normEspn(ev, lid) {
    const comp = ev.competitions && ev.competitions[0]; if (!comp) return null;
    const home = comp.competitors.find(c => c.homeAway === 'home'), away = comp.competitors.find(c => c.homeAway === 'away'); if (!home || !away) return null;
    const st = (ev.status && ev.status.type) || {}; const status = statusOf(st); const start = new Date(ev.date).getTime();
    const sc = c => c.score != null && status !== 'programado' ? Number(typeof c.score === 'object' ? c.score.value : c.score) : null;
    return { id: 'espn:' + ev.id, extId: 'espn:' + ev.id, league: lid, date: U.parts(new Date(start)).date, start, status,
      away: away.team.displayName, home: home.team.displayName, awayId: String(away.team.id), homeId: String(home.team.id),
      awayLogo: away.team.logo || (away.team.logos && away.team.logos[0] && away.team.logos[0].href) || '', homeLogo: home.team.logo || (home.team.logos && home.team.logos[0] && home.team.logos[0].href) || '',
      awayAbbr: away.team.abbreviation || '', homeAbbr: home.team.abbreviation || '', scoreAway: sc(away), scoreHome: sc(home),
      awayRec: ((away.records || [])[0] || {}).summary || '', homeRec: ((home.records || [])[0] || {}).summary || '',
      period: st.shortDetail || st.detail || '', venue: (comp.venue && comp.venue.fullName) || '' };
  }
  function normMlb(gm, lid) {
    const h = gm.teams.home, a = gm.teams.away; const st = gm.status || {}; const ds = st.detailedState || '';
    const status = /postpon|cancel|suspend/i.test(ds) ? 'suspendido' : st.abstractGameState === 'Final' ? 'final' : st.abstractGameState === 'Live' ? 'en_vivo' : 'programado';
    const start = new Date(gm.gameDate).getTime(); const ls = gm.linescore || {};
    return { id: 'mlb:' + gm.gamePk, extId: 'mlb:' + gm.gamePk, league: lid, date: U.parts(new Date(start)).date, start, status,
      away: a.team.name, home: h.team.name, awayId: String(a.team.id), homeId: String(h.team.id),
      awayLogo: `https://www.mlbstatic.com/team-logos/${a.team.id}.svg`, homeLogo: `https://www.mlbstatic.com/team-logos/${h.team.id}.svg`,
      awayAbbr: a.team.abbreviation || '', homeAbbr: h.team.abbreviation || '',
      scoreAway: status === 'programado' || a.score == null ? null : Number(a.score), scoreHome: status === 'programado' || h.score == null ? null : Number(h.score),
      awayRec: a.leagueRecord ? a.leagueRecord.wins + '-' + a.leagueRecord.losses : '', homeRec: h.leagueRecord ? h.leagueRecord.wins + '-' + h.leagueRecord.losses : '',
      period: status === 'en_vivo' && ls.currentInningOrdinal ? (ls.inningHalf === 'Top' ? '▲ ' : '▼ ') + ls.currentInningOrdinal : (status === 'final' ? 'Final' : ds), venue: (gm.venue || {}).name || '' };
  }

  async function leagueDay(l, date) {
    if (l.feed === 'mlb-winter') {
      const j = await json(`${MLB}/schedule?sportId=17&startDate=${date}&endDate=${date}&hydrate=team,linescore`);
      return (j.dates || []).flatMap(d => d.games || []).filter(g => isLidom(g.teams.home.team.name, g.teams.away.team.name)).map(g => normMlb(g, l.id));
    }
    const j = await json(`${ESPN}${l.espn}/scoreboard?dates=${date.replace(/-/g, '')}&limit=400${l.sport === 'baloncesto' && /college/.test(l.espn) ? '&groups=50' : ''}${/college-football/.test(l.espn) ? '&groups=80' : ''}`);
    return (j.events || []).map(e => normEspn(e, l.id)).filter(Boolean);
  }

  /* juegos de un dia (todas las ligas activas). Los dias cerrados se guardan en disco. */
  async function day(date) {
    const today = U.today(); const closed = date < U.addDays(today, -1);
    const file = path.join(dir, date + '.json');
    if (closed) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { } }
    const hit = cacheGet('day:' + date, closed ? Infinity : 10 * 60000); if (hit) return hit;
    return once('day:' + date, async () => {
      const leagues = DB.all('leagues').filter(l => l.active !== false && (l.espn || l.feed));
      const out = []; let fails = 0;
      for (let i = 0; i < leagues.length; i += 4) {
        const part = await Promise.all(leagues.slice(i, i + 4).map(l => leagueDay(l, date).catch(() => { fails++; return []; })));
        part.forEach(x => out.push(...x));
      }
      const games = out.filter(g => g.date === date).sort((a, b) => a.start - b.start);
      if (closed && !fails) { try { fs.writeFileSync(file, JSON.stringify(games)); } catch (e) { } }
      return cacheSet('day:' + date, games);
    });
  }

  /* ---------- detalle de juego ---------- */
  async function game(lid, ext) {
    const l = league(lid); if (!l) throw new Error('Liga no encontrada');
    const [src, id] = String(ext).split(':'); if (!/^\d+$/.test(id || '')) throw new Error('Juego inválido');
    const key = 'game:' + ext; const hit = cacheGet(key, 30000); if (hit) return hit;
    return once(key, async () => {
      if (src === 'mlb') {
        const [ls, bx, fd] = await Promise.all([json(`${MLB}/game/${id}/linescore`), json(`${MLB}/game/${id}/boxscore`), json(`${MLB}/schedule?gamePk=${id}&hydrate=team,venue`)]);
        const gm = ((fd.dates || [])[0] || {}).games ? fd.dates[0].games[0] : null; const base = gm ? normMlb(gm, lid) : {};
        const inn = (ls.innings || []);
        const tstat = side => { const t = bx.teams[side].teamStats || {}; const b = t.batting || {}, p = t.pitching || {}; return { 'Hits': b.hits, 'Jonrones': b.homeRuns, 'Carreras impulsadas': b.rbi, 'Bases por bolas': b.baseOnBalls, 'Ponches (bateo)': b.strikeOuts, 'Promedio': b.avg, 'Errores': (ls.teams[side] || {}).errors, 'Dejados en base': b.leftOnBase, 'Ponches (pitcheo)': p.strikeOuts, 'Efectividad': p.era }; };
        const keys = ['Hits', 'Jonrones', 'Carreras impulsadas', 'Bases por bolas', 'Ponches (bateo)', 'Promedio', 'Errores', 'Dejados en base', 'Ponches (pitcheo)', 'Efectividad'];
        const A = tstat('away'), H = tstat('home');
        const top = side => { const pl = bx.teams[side].players || {}; return Object.values(pl).map(p => ({ n: p.person.fullName, b: (p.stats || {}).batting || {} })).filter(p => p.b.hits || p.b.homeRuns || p.b.rbi).sort((x, y) => (y.b.homeRuns || 0) * 3 + (y.b.rbi || 0) * 2 + (y.b.hits || 0) - ((x.b.homeRuns || 0) * 3 + (x.b.rbi || 0) * 2 + (x.b.hits || 0))).slice(0, 3).map(p => ({ name: p.n, line: `${p.b.hits || 0}-${p.b.atBats || 0}${p.b.homeRuns ? ', ' + p.b.homeRuns + ' HR' : ''}${p.b.rbi ? ', ' + p.b.rbi + ' CI' : ''}` })); };
        return cacheSet(key, Object.assign(base, { linescore: { periods: inn.map(i => i.num), away: inn.map(i => (i.away || {}).runs ?? ''), home: inn.map(i => (i.home || {}).runs ?? ''), totals: ['C', 'H', 'E'], awayT: [ls.teams.away.runs, ls.teams.away.hits, ls.teams.away.errors], homeT: [ls.teams.home.runs, ls.teams.home.hits, ls.teams.home.errors] },
          stats: keys.filter(k => A[k] != null || H[k] != null).map(k => [k, A[k] ?? '–', H[k] ?? '–']), leaders: { away: top('away'), home: top('home') }, notes: [] }));
      }
      const j = await json(`${ESPN}${l.espn}/summary?event=${id}`);
      const comp = (j.header && j.header.competitions && j.header.competitions[0]) || {};
      const ev = { id, date: comp.date, competitions: [Object.assign({}, comp, { venue: (j.gameInfo && j.gameInfo.venue) || comp.venue })], status: comp.status };
      const base = normEspn(ev, lid) || {};
      const cA = (comp.competitors || []).find(c => c.homeAway === 'away') || {}, cH = (comp.competitors || []).find(c => c.homeAway === 'home') || {};
      const lsA = (cA.linescores || []).map(x => x.displayValue ?? x.value), lsH = (cH.linescores || []).map(x => x.displayValue ?? x.value);
      const n = Math.max(lsA.length, lsH.length);
      const periods = Array.from({ length: n }, (_, i) => l.sport === 'beisbol' ? i + 1 : l.sport === 'hockey' ? (i < 3 ? i + 1 : 'OT') : l.sport === 'futbol' ? (i === 0 ? '1T' : i === 1 ? '2T' : 'TE') : (i < 4 ? 'Q' + (i + 1) : 'OT'));
      const bt = (j.boxscore && j.boxscore.teams) || [];
      const tA = bt.find(t => String(t.team.id) === base.awayId) || bt[0] || {}, tH = bt.find(t => String(t.team.id) === base.homeId) || bt[1] || {};
      const stats = (tA.statistics || []).slice(0, 14).map(s => { const o = (tH.statistics || []).find(x => x.name === s.name) || {}; return [s.label || s.name, s.displayValue, o.displayValue ?? '–']; });
      const leadOf = tid => { const g = (j.leaders || []).find(x => String((x.team || {}).id) === tid); return g ? (g.leaders || []).slice(0, 3).map(c => { const a = (c.leaders || [])[0]; return a ? { cat: c.displayName, name: a.athlete.displayName, line: a.displayValue } : null; }).filter(Boolean) : []; };
      const notes = []; const gi = j.gameInfo || {};
      if (gi.attendance) notes.push('Asistencia: ' + Number(gi.attendance).toLocaleString('es-DO'));
      const bc = (comp.broadcasts || []).map(b => (b.media || {}).shortName).filter(Boolean); if (bc.length) notes.push('TV: ' + bc.join(', '));
      if (comp.series && comp.series.summary) notes.push(comp.series.summary);
      const scorers = l.sport === 'futbol' ? (j.keyEvents || []).filter(e => e.scoringPlay).map(e => `${e.clock && e.clock.displayValue || ''} ${e.text || ''}`.trim()).slice(0, 10) : [];
      return cacheSet(key, Object.assign(base, { linescore: n ? { periods, away: lsA, home: lsH, totals: [l.sport === 'beisbol' ? 'C' : 'T'], awayT: [base.scoreAway ?? ''], homeT: [base.scoreHome ?? ''] } : null,
        stats, leaders: { away: leadOf(base.awayId), home: leadOf(base.homeId) }, notes, scorers }));
    });
  }

  /* ---------- equipo ---------- */
  async function team(lid, tid) {
    const l = league(lid); if (!l) throw new Error('Liga no encontrada'); if (!/^\d+$/.test(String(tid))) throw new Error('Equipo inválido');
    const key = `team:${lid}:${tid}`; const hit = cacheGet(key, 10 * 60000); if (hit) return hit;
    return once(key, async () => {
      if (l.feed === 'mlb-winter') {
        const today = U.today(); const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
        const season = m >= 7 ? y : y - 1; // temporada de invierno: oct - feb
        const [ti, sc] = await Promise.all([json(`${MLB}/teams/${tid}`), json(`${MLB}/schedule?sportId=17&teamId=${tid}&startDate=${season}-10-01&endDate=${season + 1}-02-28&hydrate=team`)]);
        const t = (ti.teams || [])[0] || {}; const games = (sc.dates || []).flatMap(d => d.games || []).map(g => normMlb(g, lid));
        const fin = games.filter(g => g.status === 'final'); const w = fin.filter(g => (g.homeId === String(tid) ? g.scoreHome > g.scoreAway : g.scoreAway > g.scoreHome)).length;
        return cacheSet(key, { id: String(tid), league: lid, name: t.name || '', abbr: t.abbreviation || '', logo: `https://www.mlbstatic.com/team-logos/${tid}.svg`, record: `${w}-${fin.length - w}`, standing: t.venue ? 'Estadio: ' + t.venue.name : '', color: '', games });
      }
      const [ti, sc] = await Promise.all([json(`${ESPN}${l.espn}/teams/${tid}`), json(`${ESPN}${l.espn}/teams/${tid}/schedule`)]);
      const t = ti.team || {}; const games = (sc.events || []).map(e => {
        const comp = (e.competitions || [])[0] || {}; const fix = Object.assign({}, comp, { competitors: (comp.competitors || []).map(c => Object.assign({}, c, { team: Object.assign({}, c.team, { logo: c.team.logo || (c.team.logos && c.team.logos[0] && c.team.logos[0].href) }) })) });
        return normEspn({ id: e.id, date: e.date, competitions: [fix], status: comp.status || e.status }, lid);
      }).filter(Boolean);
      return cacheSet(key, { id: String(tid), league: lid, name: t.displayName || '', abbr: t.abbreviation || '', logo: (t.logos && t.logos[0] && t.logos[0].href) || '', record: ((t.record && t.record.items && t.record.items[0]) || {}).summary || '', standing: t.standingSummary || '', color: t.color ? '#' + t.color : '', games });
    });
  }

  /* ---------- tabla de posiciones ---------- */
  async function standings(lid) {
    const l = league(lid); if (!l) throw new Error('Liga no encontrada');
    const key = 'st:' + lid; const hit = cacheGet(key, 15 * 60000); if (hit) return hit;
    return once(key, async () => {
      if (l.feed === 'mlb-winter') {
        const today = U.today(); const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)); const season = m >= 7 ? y : y - 1;
        const sc = await json(`${MLB}/schedule?sportId=17&startDate=${season}-10-01&endDate=${today}&hydrate=team`);
        const T = {};
        (sc.dates || []).flatMap(d => d.games || []).map(g => normMlb(g, lid)).filter(g => g.status === 'final' && isLidom(g.home, g.away)).forEach(g => {
          [['home', 'away'], ['away', 'home']].forEach(([me, op]) => { const id = g[me + 'Id']; const t = T[id] = T[id] || { id, name: g[me], logo: g[me + 'Logo'], w: 0, l: 0, rf: 0, ra: 0 }; const a = g['score' + me[0].toUpperCase() + me.slice(1)], b = g['score' + op[0].toUpperCase() + op.slice(1)]; if (a > b) t.w++; else t.l++; t.rf += a; t.ra += b; });
        });
        const rows = Object.values(T).sort((a, b) => (b.w / Math.max(1, b.w + b.l)) - (a.w / Math.max(1, a.w + a.l)) || b.w - a.w);
        const lead = rows[0];
        return cacheSet(key, { league: lid, groups: [{ name: 'Serie regular ' + season + '-' + String(season + 1).slice(2), cols: ['G', 'P', 'PCT', 'JD', 'CA', 'CP'], rows: rows.map(t => ({ id: t.id, name: t.name, logo: t.logo, v: [t.w, t.l, (t.w / Math.max(1, t.w + t.l)).toFixed(3).replace(/^0/, ''), lead ? (Math.max(0, (lead.w - t.w + t.l - lead.l) / 2) || '–') : '–', t.rf, t.ra] })) }] });
      }
      const j = await json(`${ESPN2}${l.espn}/standings`);
      const want = { beisbol: ['wins', 'losses', 'winPercent', 'gamesBehind', 'streak'], baloncesto: ['wins', 'losses', 'winPercent', 'gamesBehind', 'streak'], futbol_americano: ['wins', 'losses', 'ties', 'winPercent', 'streak'], hockey: ['wins', 'losses', 'otLosses', 'points', 'streak'], futbol: ['gamesPlayed', 'wins', 'ties', 'losses', 'pointDifferential', 'points'] }[l.sport] || ['wins', 'losses'];
      const label = { wins: 'G', losses: 'P', winPercent: 'PCT', gamesBehind: 'JD', streak: 'Racha', ties: 'E', otLosses: 'PT', points: 'Pts', gamesPlayed: 'PJ', pointDifferential: 'Dif' };
      const groups = []; const walk = n => { if (n.standings && n.standings.entries) groups.push({ name: n.name || n.abbreviation || '', entries: n.standings.entries }); (n.children || []).forEach(walk); };
      walk(j);
      return cacheSet(key, { league: lid, groups: groups.slice(0, 12).map(g => ({ name: g.name, cols: want.map(k => label[k] || k), rows: g.entries.map(e => { const st = {}; (e.stats || []).forEach(s => st[s.name] = s.displayValue); return { id: String(e.team.id), name: e.team.displayName, logo: (e.team.logos && e.team.logos[0] && e.team.logos[0].href) || '', v: want.map(k => st[k] ?? '–') }; }).sort((a, b) => 0) })) });
    });
  }

  return { day, game, team, standings };
}
module.exports = { create };
