/* FINA4200 Trading Lab — static single-page app (GitHub Pages friendly). */
{
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = (v, d = 0) => (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d});
const pct = (v, d = 1) => (v >= 0 ? '+' : '') + (v * 100).toFixed(d) + '%';
const cls = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
const num = (v, d = 2) => (v >= 0 ? '+' : '') + v.toFixed(d);

// Label stacked table cells for phones
new MutationObserver(() => {
  for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
    let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan;
    c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || '';
  }
}).observe(document, {childList: true, subtree: true});

/* ---------- Simulated market ---------- */
const HIST = 756;          // simulated market: 3 years of history before the game starts
const FUT = 504;           // simulated market: 2 years of game days
const TOTAL = HIST + FUT;
const REPLAY = 504;        // replay mode: start 2 years before the latest real data
const START_DATE = new Date(2027, 0, 11); // first trading day of the game (Mon)
const RF = 0.03;
const FACTORS = [
  {k: 'value', n: 'Value'}, {k: 'size', n: 'Size'}, {k: 'mom', n: 'Momentum'},
  {k: 'qual', n: 'Quality'}, {k: 'lowvol', n: 'Low vol'}
];
const UNIV = [
  ['NOVA','Novatek Systems','Tech'],['QBIT','Qubitron','Tech'],['CLDX','Cloudex','Tech'],['SYNP','Synapse Labs','Tech'],['PXL','Pixelwave','Tech'],
  ['MEDX','Medexa','Health'],['GNOM','Genomix','Health'],['CURA','Curaline','Health'],['VITL','Vitalis Health','Health'],['ORTH','Orthagen','Health'],
  ['HBNK','Harbor Bancorp','Financials'],['LDGR','Ledgerline','Financials'],['SAFE','Safeguard Insurance','Financials'],['KEYS','Keystone Capital','Financials'],['MRCH','Merchant Trust','Financials'],
  ['PTRL','Petrolux','Energy'],['SOLR','Solaris Power','Energy'],['WNDM','Windmere Energy','Energy'],['DRLL','Drillcore','Energy'],['GASX','Gasco','Energy'],
  ['BRWN','Brewnet Coffee','Consumer'],['TRND','Trendline Apparel','Consumer'],['GRCR','Grocera','Consumer'],['PLAY','Playfield Games','Consumer'],['HOMI','Homeline','Consumer'],
  ['FRGT','Freightway','Industrials'],['AERO','Aerodyn','Industrials'],['BLDR','Buildright','Industrials'],['RAIL','Railcore','Industrials'],['ROBO','Robotix Automation','Industrials'],
  ['VOLT','Voltaire Utilities','Utilities'],['AQUA','Aquaflow Water','Utilities'],['GRID','Gridline Power','Utilities'],
  ['STEL','Steelridge','Materials'],['CHEM','Chemora','Materials'],['LUMB','Lumberjack Timber','Materials'],['COPR','Copperfield Mining','Materials'],
  ['LINK','Linkwave Telecom','Telecom'],['SIGN','Signalpoint','Telecom'],['FBRX','Fibrex','Telecom']
];
const SECTOR_BETA = {Tech:1.3,Health:.9,Financials:1.1,Energy:1.1,Consumer:1,Industrials:1.05,Utilities:.55,Materials:1.15,Telecom:.75};

function rng(seed) { let a = seed; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

function tradingDates() {
  const out = new Array(TOTAL);
  let d = new Date(START_DATE);
  out[HIST] = new Date(d);
  for (let i = HIST - 1; i >= 0; i--) { do d.setDate(d.getDate() - 1); while (d.getDay() === 0 || d.getDay() === 6); out[i] = new Date(d); }
  d = new Date(START_DATE);
  for (let i = HIST + 1; i < TOTAL; i++) { do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6); out[i] = new Date(d); }
  return out;
}
const SIM_DATES = tradingDates();
const fmtDate = d => M.dates[Math.min(d, M.total - 1)].toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'});

function buildMarket(code) {
  const R = rng(hash(code.toUpperCase()));
  const N = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
  const sectors = [...new Set(UNIV.map(u => u[2]))];
  const st = UNIV.map(([t, n, s]) => {
    const sz = N(), val = N(), qua = N();
    const beta = Math.max(.35, SECTOR_BETA[s] + .2 * N());
    const p0 = 15 + 160 * R();
    return {t, n, s, sz, val, qua, beta, ivol: .010 + .007 * R() + .004 * Math.max(0, -sz),
      shares: Math.exp(23.4 + 1.15 * sz) / p0, p0,
      bm: Math.exp(-.7 + .45 * val), roe: .12 + .06 * qua};
  });
  const n = st.length;
  const P = st.map(() => new Float64Array(TOTAL));
  const Rt = st.map(() => new Float64Array(TOTAL));
  const mkt = new Float64Array(TOTAL);
  const mu = new Float64Array(n);
  for (let i = 0; i < n; i++) { P[i][0] = st[i].p0; mu[i] = .0005 * N(); }
  for (let t = 1; t < TOTAL; t++) {
    const fm = .00035 + .0105 * N(), smb = .00008 + .005 * N(), hml = .0001 + .005 * N(), rmw = .0001 + .0035 * N();
    const sec = {}; for (const s of sectors) sec[s] = .005 * N();
    let capPrev = 0, capRet = 0;
    for (let i = 0; i < n; i++) {
      const s = st[i];
      mu[i] = .996 * mu[i] + .00005 * N();                // persistent drift -> momentum
      const r = -.0002 * (s.beta - 1)                       // low-beta anomaly
        + s.beta * fm - .35 * s.sz * smb + .45 * s.val * hml + .4 * s.qua * rmw
        + .6 * sec[s.s] + mu[i] + s.ivol * N();
      const rr = Math.max(-.5, r);
      Rt[i][t] = rr; P[i][t] = P[i][t - 1] * (1 + rr);
      const cap = s.shares * P[i][t - 1]; capPrev += cap; capRet += cap * rr;
    }
    mkt[t] = capRet / capPrev;
  }
  return {st, P, R: Rt, mkt, n, cache: {}, dates: SIM_DATES, total: TOTAL, kind: 'sim'};
}

/* Real market data, written daily by the GitHub Action (scripts/fetch_data.py) */
function realMarket(J) {
  const total = J.dates.length;
  const dates = J.dates.map(s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); });
  const fill = arr => { const a = new Float64Array(total); let first = arr.findIndex(v => v != null && v > 0); if (first < 0) first = 0;
    let last = arr[first] || 1; for (let t = 0; t < total; t++) { const v = arr[t]; if (v != null && v > 0) last = v; a[t] = last; } return a; };
  const med = k => { const v = J.stocks.map(s => s[k]).filter(x => x != null && isFinite(x)).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0; };
  const mPB = med('pb'), mROE = med('roe'), mCap = med('mcap');
  const P = J.stocks.map(s => fill(s.close));
  const R = P.map(p => { const r = new Float64Array(total); for (let t = 1; t < total; t++) r[t] = p[t] / p[t - 1] - 1; return r; });
  const bench = fill(J.benchmark.close);
  const mkt = new Float64Array(total); for (let t = 1; t < total; t++) mkt[t] = bench[t] / bench[t - 1] - 1;
  const st = J.stocks.map((s, i) => {
    const pb = s.pb > 0 ? s.pb : mPB, roe = s.roe != null && isFinite(s.roe) ? s.roe : mROE, cap = s.mcap > 0 ? s.mcap : mCap;
    let a = 0, b = 0, c = 0, k = 0, mm = 0;
    for (let t = Math.max(1, total - 252); t < total; t++) { a += R[i][t]; mm += mkt[t]; b += R[i][t] * mkt[t]; c += mkt[t] ** 2; k++; }
    const beta = k ? (b / k - a / k * mm / k) / (c / k - (mm / k) ** 2) : 1;
    return {t: s.ticker, n: s.name || s.ticker, s: s.sector || 'Other', val: Math.log(1 / pb), qua: roe, beta, bm: 1 / pb, roe, shares: cap / P[i][total - 1]};
  });
  return {st, P, R, mkt, n: st.length, cache: {}, dates, total, kind: 'real', asof: J.asof, bench: J.benchmark.ticker};
}

/* ---------- Characteristics and factor construction ---------- */
function zscore(a) {
  const m = a.reduce((x, y) => x + y, 0) / a.length;
  const sd = Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length) || 1;
  return a.map(v => (v - m) / sd);
}
function chars(M, d) {
  const key = 'c' + d; if (M.cache[key]) return M.cache[key];
  const raw = {value: [], size: [], mom: [], qual: [], lowvol: []};
  for (let i = 0; i < M.n; i++) {
    const s = M.st[i];
    raw.value.push(s.val);
    raw.size.push(-Math.log(s.shares * M.P[i][d]));
    raw.mom.push(d >= 252 ? M.P[i][d - 21] / M.P[i][d - 252] - 1 : 0);
    raw.qual.push(s.qua);
    let a = 0, b = 0, k = 0;
    for (let t = Math.max(1, d - 251); t <= d; t++) { a += M.R[i][t]; b += M.R[i][t] ** 2; k++; }
    raw.lowvol.push(-Math.sqrt(Math.max(0, b / k - (a / k) ** 2)));
  }
  const z = {}; for (const f of FACTORS) z[f.k] = zscore(raw[f.k]);
  z.momRaw = raw.mom; z.volRaw = raw.lowvol.map(v => -v * Math.sqrt(252));
  return (M.cache[key] = z);
}
function construct(M, cfg, d) {
  const z = chars(M, d);
  const wsum = FACTORS.reduce((a, f) => a + Math.abs(cfg.w[f.k]), 0) || 1;
  const score = Array.from({length: M.n}, (_, i) => FACTORS.reduce((a, f) => a + cfg.w[f.k] * z[f.k][i], 0) / wsum);
  const order = score.map((s, i) => i).sort((a, b) => score[b] - score[a]);
  const k = Math.max(1, Math.round(M.n * cfg.frac));
  const leg = (ids, sign) => {
    const caps = ids.map(i => cfg.wt === 'cap' ? M.st[i].shares * M.P[i][d] : 1);
    const tot = caps.reduce((a, b) => a + b, 0);
    return ids.map((i, j) => [i, sign * caps[j] / tot]);
  };
  const w = new Map(leg(order.slice(0, k), 1));
  if (cfg.style === 'ls') for (const [i, v] of leg(order.slice(-k), -1)) w.set(i, v);
  return {w, score};
}
function runStrategy(M, cfg, from, to) {
  const rets = []; let weights = null, turn = 0, nreb = 0;
  for (let d = from; d < to; d++) {
    if ((d - from) % cfg.freq === 0) {
      const nw = construct(M, cfg, d).w;
      let tv = 0; const ids = new Set([...nw.keys(), ...(weights ? weights.keys() : [])]);
      for (const i of ids) tv += Math.abs((nw.get(i) || 0) - (weights?.get(i) || 0));
      turn += tv; nreb++; weights = nw;
      rets.push(-tv * (cfg.bps || 0) / 1e4);
    } else rets.push(0);
    let r = 0; for (const [i, v] of weights) r += v * M.R[i][d + 1];
    rets[rets.length - 1] += r;
  }
  return {rets, turnover: nreb > 1 ? turn / nreb : turn};
}
function factorReturns(M, from, to) {
  const key = 'f' + from + '-' + to; if (M.cache[key]) return M.cache[key];
  const out = {};
  for (const f of FACTORS) {
    const w = {value: 0, size: 0, mom: 0, qual: 0, lowvol: 0}; w[f.k] = 1;
    out[f.k] = runStrategy(M, {w, style: 'ls', frac: .3, freq: 21, wt: 'eq'}, from, to).rets;
  }
  return (M.cache[key] = out);
}

/* ---------- Statistics ---------- */
function stats(rets) {
  const n = rets.length; if (!n) return {ann: 0, vol: 0, sharpe: 0, mdd: 0, cum: 0};
  let g = 1, peak = 1, mdd = 0, s = 0, s2 = 0;
  for (const r of rets) { g *= 1 + r; peak = Math.max(peak, g); mdd = Math.min(mdd, g / peak - 1); s += r; s2 += r * r; }
  const m = s / n, sd = Math.sqrt(Math.max(0, s2 / n - m * m));
  const vol = sd * Math.sqrt(252);
  return {cum: g - 1, ann: g ** (252 / n) - 1, vol, sharpe: vol ? (m * 252 - RF) / vol : 0, mdd};
}
function ols(y, X) { // X: array of columns (without intercept)
  const n = y.length, k = X.length + 1;
  const row = t => [1, ...X.map(c => c[t])];
  const A = Array.from({length: k}, () => new Float64Array(k)), b = new Float64Array(k);
  for (let t = 0; t < n; t++) { const x = row(t); for (let i = 0; i < k; i++) { b[i] += x[i] * y[t]; for (let j = 0; j < k; j++) A[i][j] += x[i] * x[j]; } }
  const inv = invert(A); if (!inv) return null;
  const beta = Array.from({length: k}, (_, i) => inv[i].reduce((a, v, j) => a + v * b[j], 0));
  let sse = 0, sst = 0; const ym = y.reduce((a, v) => a + v, 0) / n;
  for (let t = 0; t < n; t++) { const x = row(t); const e = y[t] - x.reduce((a, v, j) => a + v * beta[j], 0); sse += e * e; sst += (y[t] - ym) ** 2; }
  const s2 = sse / Math.max(1, n - k);
  return {beta, t: beta.map((v, i) => v / Math.sqrt(s2 * inv[i][i])), r2: sst ? 1 - sse / sst : 0};
}
function invert(A) {
  const k = A.length, M = A.map((r, i) => [...r, ...Array.from({length: k}, (_, j) => +(i === j))]);
  for (let c = 0; c < k; c++) {
    let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) return null;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c]; for (let j = 0; j < 2 * k; j++) M[c][j] /= d;
    for (let r = 0; r < k; r++) if (r !== c) { const f = M[r][c]; if (f) for (let j = 0; j < 2 * k; j++) M[r][j] -= f * M[c][j]; }
  }
  return M.map(r => r.slice(k));
}

/* ---------- Account state ---------- */
const KEY = 'fina4200-sim-v1';
let S, M, SIM, REAL = null;
function marketFor(src, code) { return src === 'sim' || !REAL ? (SIM && SIM.code === code ? SIM : (SIM = Object.assign(buildMarket(code), {code}))) : REAL; }
function freshState(prev) {
  const s = prev?.settings || {cash: 1e6, bps: 5, short: true};
  const src = REAL ? (prev?.src && prev.src !== 'sim' ? prev.src : prev?.src || 'live') : 'sim';
  const code = prev?.code || profile().code || 'FINA4200';
  M = marketFor(src, code);
  const start = src === 'sim' ? HIST : src === 'live' ? M.total - 1 : Math.max(260, M.total - 1 - REPLAY);
  return {name: prev?.name || profile().name || '', nick: prev?.nick || profile().nick || 'Guest', code, src, start, settings: s, day: start,
    cash: s.cash, pos: {}, sleeve: {}, cost: {}, strat: null, trades: [], hist: [[start, s.cash]], demo: false};
}
function profile() { try { return JSON.parse(localStorage.getItem('fina4200-profile')) || {}; } catch (e) { return {}; } }
function summary() {
  const eqs = S.hist.filter(x => x[0] >= S.start).map(x => x[1]);
  const st = stats(eqs.slice(1).map((v, k) => v / eqs[k] - 1));
  return {ret: equity() / S.settings.cash - 1, sharpe: eqs.length > 20 ? st.sharpe : null, mdd: st.mdd, date: fmtDate(S.day)};
}
function exportData() {
  return JSON.stringify({app: 'FINA4200 Trading Lab', version: 1, name: S.name, nick: S.nick, code: S.code, market: S.src, start: fmtDate(S.start), asof: fmtDate(S.day),
    settings: S.settings, summary: summary(), cash: S.cash, positions: S.pos, strategy: S.strat,
    trades: S.trades.map(([d, t, q, p, f, src, ts]) => ({date: fmtDate(d), time: ts || null, ticker: t, shares: q, price: p, fee: f, source: src}))}, null, 1);
}
/* Class sync (Firebase). Only real student accounts are sent, never the sample account. */
let cloud = null, syncTimer = 0;
const cloudMod = () => cloud || (cloud = window.FINA_CONFIG?.firebase?.apiKey ? import('./cloud.js').catch(() => null) : Promise.resolve(null));
function syncSoon() {
  if (!S || S.demo || !window.FINA_CONFIG?.firebase?.apiKey) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    const m = await cloudMod(); if (!m) return;
    try { await m.saveAccount(S); setSync(`Saved to the class server at ${new Date().toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}.`); }
    catch (e) { setSync("Couldn't reach the class server. Your account is still saved in this browser and will sync next time."); }
  }, 2500);
}
function setSync(t) { const el = document.getElementById('syncMsg'); if (el) el.textContent = t; }
function save() { if (S && M) S.summary = summary(); syncSoon(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage unavailable */ } window.claude?.hot?.snapshot?.(() => S); }
function load() {
  try { const t = localStorage.getItem(KEY); if (t) return JSON.parse(t); } catch (e) { /* ignore */ }
  return null;
}
/* ---------- Live quotes (Finnhub) ----------
   Used only in the "Real prices, live" market when config.js has a Finnhub key.
   The free plan allows about 60 requests a minute for the whole site, so the page
   asks for a quote only for the stock on screen (once a minute) and when an order is placed. */
const LIVE = {key: (window.FINA_CONFIG && window.FINA_CONFIG.finnhubKey) || '', q: {}, last: 0};
const liveOn = () => !!LIVE.key && S?.src === 'live' && M?.kind === 'real';
const QUOTE_TTL = 15 * 60e3;
async function fetchQuote(t) {
  if (!liveOn()) return null;
  const c = LIVE.q[t]; if (c && Date.now() - c.at < 20e3) return c;
  const wait = LIVE.last + 1100 - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait));
  LIVE.last = Date.now();
  try {
    const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(t.replace('-', '.'))}&token=${encodeURIComponent(LIVE.key)}`);
    if (!r.ok) return null;
    const j = await r.json();
    if (!(j.c > 0)) return null;
    return (LIVE.q[t] = {p: +j.c, dp: (+j.dp || 0) / 100, t: (+j.t || 0) * 1000, at: Date.now()});
  } catch (e) { return null; }
}
const liveQ = t => { const c = LIVE.q[t]; return liveOn() && c && Date.now() - c.at < QUOTE_TTL ? c : null; };
const price = (i, d = S.day) => { if (d === S.day) { const q = liveQ(M.st[i].t); if (q) return q.p; } return M.P[i][d]; };
function marketOpen() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23'}).formatToParts(new Date()).map(x => [x.type, x.value]));
  const m = +p.hour * 60 + +p.minute;
  return !['Sat', 'Sun'].includes(p.weekday) && m >= 570 && m < 960;
}
let quoteTimer = 0;
function pollSelected() {
  clearTimeout(quoteTimer);
  if (!liveOn() || document.hidden) return;
  fetchQuote(sel).then(q => { if (q && tab === 'trade') { renderTop(); renderDetail(); } });
  quoteTimer = setTimeout(pollSelected, 60e3);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) pollSelected(); });
const idx = t => M.st.findIndex(s => s.t === t);
function equity(d = S.day) { let v = S.cash; for (const t in S.pos) v += S.pos[t] * price(idx(t), d); return v; }
function gross(d = S.day) { let v = 0; for (const t in S.pos) v += Math.abs(S.pos[t] * price(idx(t), d)); return v; }
const fee = val => Math.abs(val) ? Math.max(1, Math.abs(val) * S.settings.bps / 1e4) : 0;

function trade(t, qty, src = 'Manual', check = true) {
  qty = Math.trunc(qty); if (!qty) return {ok: false, msg: 'Enter a number of shares.'};
  const i = idx(t), p = price(i), val = qty * p, f = fee(val);
  const cur = S.pos[t] || 0, next = cur + qty;
  if (check) {
    if (next < 0 && !S.settings.short) return {ok: false, msg: 'Short selling is turned off for this class.'};
    if (S.cash - val - f < 0) return {ok: false, msg: `Not enough cash. This order needs ${money(val + f)}.`};
    const g = gross() - Math.abs(cur * p) + Math.abs(next * p);
    if (g > 2 * (equity() - f)) return {ok: false, msg: 'That would take gross exposure above 2× account value (the margin limit).'};
  }
  // average cost tracking for gain display
  const c = S.cost[t] || 0;
  if (next === 0) delete S.cost[t];
  else if (Math.sign(next) !== Math.sign(cur) || cur === 0) S.cost[t] = p;
  else if (Math.abs(next) > Math.abs(cur)) S.cost[t] = (c * Math.abs(cur) + p * Math.abs(qty)) / Math.abs(next);
  S.cash -= val + f;
  if (next) S.pos[t] = next; else delete S.pos[t];
  S.trades.unshift([S.day, t, qty, +p.toFixed(2), +f.toFixed(2), src, liveQ(t) ? new Date().toISOString() : null]);
  return {ok: true, msg: `${qty > 0 ? 'Bought' : 'Sold'} ${Math.abs(qty).toLocaleString()} ${t} at ${money(p, 2)}.`};
}

function rebalanceSleeve(cfg, alloc) {
  const eq = equity();
  const {w} = construct(M, cfg, S.day);
  const target = {};
  for (const [i, v] of w) target[M.st[i].t] = Math.trunc(v * alloc * eq / price(i));
  const names = new Set([...Object.keys(target), ...Object.keys(S.sleeve)]);
  // sells first so cash is available for buys
  const deltas = [...names].map(t => [t, (target[t] || 0) - (S.sleeve[t] || 0)]).filter(x => x[1]).sort((a, b) => a[1] - b[1]);
  for (const [t, q] of deltas) {
    const r = trade(t, q, 'Factor strategy', false);
    if (r.ok) { const v = (S.sleeve[t] || 0) + q; if (v) S.sleeve[t] = v; else delete S.sleeve[t]; }
  }
  return Object.keys(target).length;
}

function advance(n, quiet) {
  for (let k = 0; k < n && S.day < M.total - 1; k++) {
    S.day++;
    if (S.strat?.auto && S.day - S.strat.last >= S.strat.cfg.freq) { rebalanceSleeve(S.strat.cfg, S.strat.alloc); S.strat.last = S.day; }
    S.hist.push([S.day, equity()]);
  }
  save(); if (!quiet) render();
}

/* ---------- Charts ---------- */
const charts = new Map();
const chartRO = new ResizeObserver(es => es.forEach(e => drawChart(e.target)));
function lineChart(el, series, x0, fmtY) { charts.set(el, {series, x0, fmtY}); chartRO.observe(el); drawChart(el); }
function drawChart(el) {
  const c = charts.get(el); if (!c) return;
  const W = el.clientWidth, H = el.clientHeight; if (!W) return;
  const L = 58, Rp = 10, T = 12, B = 26;
  const all = c.series.flatMap(s => s.v);
  let lo = Math.min(...all), hi = Math.max(...all); if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * .06; lo -= pad; hi += pad;
  const len = Math.max(...c.series.map(s => s.v.length));
  const X = i => L + (W - L - Rp) * (len > 1 ? i / (len - 1) : 0);
  const Y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const ticks = [0, .25, .5, .75, 1].map(f => lo + (hi - lo) * f);
  let s = ticks.map(v => `<line class="grid" x1="${L}" x2="${W - Rp}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${esc(c.fmtY(v))}</text>`).join('');
  s += `<text x="${L}" y="${H - 6}">${esc(fmtDate(c.x0))}</text><text x="${W - Rp}" y="${H - 6}" text-anchor="end">${esc(fmtDate(c.x0 + len - 1))}</text>`;
  const f0 = c.series[c.series.length - 1];
  if (f0) s += `<defs><linearGradient id="g${el.id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${f0.c}" stop-opacity=".18"/><stop offset="1" stop-color="${f0.c}" stop-opacity="0"/></linearGradient></defs><path d="${f0.v.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('')}L${X(f0.v.length - 1).toFixed(1)} ${H - B}L${L} ${H - B}Z" fill="url(#g${el.id})"/>`;
  s += c.series.map(se => `<path d="${se.v.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('')}" fill="none" stroke="${se.c}" stroke-width="${se.w || 2}" stroke-linejoin="round"${se.dash ? ' stroke-dasharray="5 4"' : ''}/>`).join('');
  s += c.series.filter(se => se.label).map((se, k) => { const v = se.v[se.v.length - 1]; return `<text x="${W - Rp - 4}" y="${Y(v) - 6 - k * 0}" text-anchor="end" style="fill:${se.c};font-weight:700">${esc(se.label)}</text>`; }).join('');
  s += `<g class="hover" visibility="hidden"><line y1="${T}" y2="${H - B}"/><text class="tip" y="${T + 12}"></text></g>`;
  el.setAttribute('viewBox', `0 0 ${W} ${H}`);
  el.innerHTML = s;
  el.onpointermove = e => {
    const r = el.getBoundingClientRect(); const i = Math.round((e.clientX - r.left - L) / (W - L - Rp) * (len - 1));
    if (i < 0 || i >= len) return;
    const g = el.querySelector('.hover'); g.setAttribute('visibility', 'visible');
    const ln = g.querySelector('line'); ln.setAttribute('x1', X(i)); ln.setAttribute('x2', X(i));
    const tx = g.querySelector('text'); const right = X(i) > W / 2;
    tx.setAttribute('x', right ? X(i) - 6 : X(i) + 6); tx.setAttribute('text-anchor', right ? 'end' : 'start');
    tx.textContent = fmtDate(c.x0 + i) + '  ' + c.series.map(se => (se.name ? se.name + ' ' : '') + c.fmtY(se.v[i] ?? NaN)).join('  ');
  };
  el.onpointerleave = () => el.querySelector('.hover')?.setAttribute('visibility', 'hidden');
}
const css = v => getComputedStyle(document.body).getPropertyValue(v).trim();

function zbars(el, rows) { // rows: [label, value, scale, text, highlight]
  el.innerHTML = rows.map(([l, v, sc, txt, hl]) => {
    const w = Math.min(50, Math.abs(v) / sc * 50);
    return `<div class="zr${hl ? ' hl' : ''}"><span>${esc(l)}</span><span class="zt"><span class="zb${v < 0 ? ' neg' : ''}" style="${v < 0 ? `right:50%` : `left:50%`};width:${w}%"></span></span><span class="zv">${esc(txt)}</span></div>`;
  }).join('');
}

/* ---------- Rendering ---------- */
let sel = 'NOVA', range = 252, side = 'buy';
function renderTop() {
  const eq = equity(), ret = eq / S.settings.cash - 1;
  $('#sEq').textContent = money(eq);
  $('#sRet').textContent = pct(ret, 2) + ' since start'; $('#sRet').className = 'chg ' + cls(ret);
  $('#sCash').textContent = money(S.cash);
  $('#sDate').textContent = fmtDate(S.day);
  $('#sDay').textContent = S.src === 'live' ? 'Live prices · updated after each US close' : `Day ${S.day - S.start + 1} of ${M.total - S.start}${S.src === 'replay' ? ' · historical replay' : ''}`;
  $('#who').textContent = S.nick; $('#classCode').textContent = 'Class ' + S.code;
  $('#mkLabel').textContent = M.kind === 'real' ? `Real prices from Yahoo Finance, as of ${M.asof}. Benchmark ${M.bench}.` : 'Simulated market for teaching. Prices come from a factor model and do not reflect any real company.';
  $('.clock').hidden = S.src === 'live';
  for (const b of ['#adv1', '#adv5', '#adv21']) $(b).disabled = S.day >= M.total - 1;
  $('#demoNote').hidden = !S.demo;
}
function renderList() {
  const q = $('#q').value.trim().toLowerCase(), sec = $('#sector').value;
  const z = chars(M, S.day);
  $('#stockTbl tbody').innerHTML = M.st.map((s, i) => [s, i]).filter(([s]) => (!sec || s.s === sec) && (!q || s.t.toLowerCase().includes(q) || s.n.toLowerCase().includes(q)))
    .map(([s, i]) => { const ch = M.R[i][S.day]; const held = S.pos[s.t];
      return `<tr class="click${s.t === sel ? ' sel' : ''}" data-t="${esc(s.t)}" tabindex="0"><td><span class="t">${esc(s.t)}</span>${held ? ` <span class="pill">${held > 0 ? 'Long' : 'Short'}</span>` : ''}<span class="nm">${esc(s.n)}</span></td><td>${spark(i)}</td><td class="n">${price(i).toFixed(2)}</td><td class="n ${cls(ch)}">${pct(ch, 2)}</td></tr>`; }).join('');
}
function spark(i) {
  const a = M.P[i], from = Math.max(0, S.day - 21), v = Array.from(a.slice(from, S.day + 1));
  const lo = Math.min(...v), hi = Math.max(...v) || 1, n = v.length - 1 || 1;
  const d = v.map((x, k) => (k ? 'L' : 'M') + (k / n * 70 + 1).toFixed(1) + ' ' + (22 - (x - lo) / (hi - lo || 1) * 20).toFixed(1)).join('');
  return `<svg class="spark" viewBox="0 0 72 24" aria-hidden="true"><path d="${d}" fill="none" stroke="${v[v.length - 1] >= v[0] ? 'var(--up)' : 'var(--down)'}" stroke-width="1.6"/></svg>`;
}
function renderDetail() {
  const i = idx(sel), s = M.st[i], p = price(i), ch = M.R[i][S.day];
  $('#dTicker').textContent = s.t; $('#dName').textContent = `${s.n} · ${s.s}`;
  const lq = liveQ(s.t), chg = lq ? lq.dp : ch;
  $('#dPrice').textContent = money(p, 2);
  $('#dChg').textContent = pct(chg, 2) + (lq ? ` today · live ${new Date(lq.t || lq.at).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}${marketOpen() ? '' : ', market closed'}` : ` on ${fmtDate(S.day)}`);
  $('#dChg').className = 'chg ' + cls(chg);
  $('#tType').textContent = liveOn() ? 'Market, fills at the live price' : S.src === 'live' ? 'Market, fills at the latest close' : 'Market, fills at today\'s close';
  const from = Math.max(0, S.day - range);
  const v = Array.from(M.P[i].slice(from, S.day + 1));
  lineChart($('#dChart'), [{v, c: v[v.length - 1] >= v[0] ? css('--up') : css('--down')}], from, y => '$' + y.toFixed(y < 100 ? 2 : 0));
  const z = chars(M, S.day);
  zbars($('#dFactors'), FACTORS.map(f => [f.n, z[f.k][i], 2.5, num(z[f.k][i])]));
  const cap = s.shares * p;
  $('#dFacts').innerHTML = [['Market cap', cap > 1e9 ? '$' + (cap / 1e9).toFixed(1) + 'B' : '$' + (cap / 1e6).toFixed(0) + 'M'], ['Book-to-market', s.bm.toFixed(2)], ['Return on equity', (s.roe * 100).toFixed(1) + '%'], ['Beta', s.beta.toFixed(2)], ['12-1 month return', pct(z.momRaw[i])], ['Volatility (1y)', (z.volRaw[i] * 100).toFixed(0) + '%']]
    .map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  renderTicket();
}
function renderTicket() {
  const i = idx(sel), p = price(i), q = Math.abs(Math.trunc(+$('#qty').value || 0));
  const val = q * p;
  $('#tVal').textContent = money(val, 2); $('#tFee').textContent = money(fee(val), 2);
  const h = S.pos[sel] || 0;
  $('#tHold').textContent = h ? `${h.toLocaleString()} shares (${money(h * p)})` : 'None';
  $$('.seg button').forEach(b => b.classList.toggle('on', b.dataset.side === side));
  $('#place').textContent = side === 'buy' ? `Buy ${sel}` : `Sell ${sel}`;
}

/* factor lab */
const PRESETS = {
  value: {value: 1, size: 0, mom: 0, qual: 0, lowvol: 0}, mom: {value: 0, size: 0, mom: 1, qual: 0, lowvol: 0},
  qmj: {value: 0, size: 0, mom: 0, qual: 1, lowvol: 0}, lowvol: {value: 0, size: 0, mom: 0, qual: 0, lowvol: 1},
  multi: {value: .5, size: 0, mom: .5, qual: .5, lowvol: .25}
};
function labCfg() {
  const w = {}; for (const f of FACTORS) w[f.k] = +$('#w-' + f.k).value;
  return {w, style: $('#style').value, frac: +$('#frac').value, freq: +$('#freq').value, wt: $('#wt').value, bps: S.settings.bps};
}
function setLab(cfg) {
  for (const f of FACTORS) { $('#w-' + f.k).value = cfg.w[f.k]; $('#o-' + f.k).textContent = (+cfg.w[f.k]).toFixed(2); }
  if (cfg.style) { $('#style').value = cfg.style; $('#frac').value = String(cfg.frac); $('#freq').value = String(cfg.freq); $('#wt').value = cfg.wt; }
}
function renderLab() {
  const cfg = labCfg();
  if (!FACTORS.some(f => cfg.w[f.k])) { $('#btStats').innerHTML = ''; $('#btSub').textContent = 'Set at least one factor weight.'; return; }
  const from = 252, to = S.day;
  const {rets, turnover} = runStrategy(M, cfg, from, to);
  const mk = Array.from(M.mkt.slice(from + 1, to + 1));
  const st = stats(rets), ms = stats(mk);
  const FR = factorReturns(M, from, to);
  const y = cfg.style === 'ls' ? rets : rets.map(r => r - RF / 252);
  const reg = ols(y, [mk.map(r => r - RF / 252), ...FACTORS.map(f => FR[f.k])]);
  const name = FACTORS.filter(f => cfg.w[f.k]).map(f => (cfg.w[f.k] < 0 ? '−' : '') + f.n).join(' + ');
  $('#btTitle').textContent = `${name}, ${cfg.style === 'ls' ? 'long-short' : 'long only'}`;
  $('#btSub').textContent = `Backtest ${fmtDate(from)} to ${fmtDate(to)}, after ${S.settings.bps} bps trading costs. ${cfg.style === 'ls' ? 'Long-short returns are on the long leg\'s capital; shorts fund the longs.' : ''}`;
  $('#btStats').innerHTML = [['Annual return', pct(st.ann), cls(st.ann)], ['Volatility', (st.vol * 100).toFixed(1) + '%'], ['Sharpe ratio', st.sharpe.toFixed(2), cls(st.sharpe)], ['Max drawdown', pct(st.mdd), 'down'], ['Market Sharpe', ms.sharpe.toFixed(2)], ['Turnover per rebalance', (turnover * 100).toFixed(0) + '%']]
    .map(([a, b, c]) => `<div><span>${a}</span><b class="${c || ''}">${b}</b></div>`).join('');
  const cum = r => { let g = 1; return [1, ...r.map(x => (g *= 1 + x))]; };
  lineChart($('#btChart'), [{v: cum(mk), c: css('--mute'), w: 1.5, dash: 1, name: 'Market', label: 'Market'}, {v: cum(rets), c: css('--red'), w: 2.5, name: 'Strategy', label: 'Strategy'}], from, v => '$' + v.toFixed(2));
  if (reg) {
    const names = ['Alpha (annual)', 'Market', ...FACTORS.map(f => f.n)];
    zbars($('#btReg'), names.map((n, k) => k === 0
      ? [n, reg.beta[0] * 252, .3, `${pct(reg.beta[0] * 252)} (t ${reg.t[0].toFixed(1)})`, true]
      : [n, reg.beta[k], 1.5, reg.beta[k].toFixed(2), Math.abs(reg.t[k]) > 2]));
    $('#btReg').insertAdjacentHTML('beforeend', `<p class="sub">R² ${(reg.r2 * 100).toFixed(0)}%. Red bars are significant at t above 2.</p>`);
  } else $('#btReg').innerHTML = '<p class="sub">The regression could not be estimated for this period.</p>';
  const {w, score} = construct(M, cfg, S.day);
  $('#btHold tbody').innerHTML = [...w].sort((a, b) => b[1] - a[1]).map(([i, v]) => `<tr><td><span class="t">${M.st[i].t}</span><span class="nm">${esc(M.st[i].n)}</span></td><td class="n">${num(score[i])}</td><td class="n ${cls(v)}">${pct(v)}</td></tr>`).join('');
}

/* portfolio */
function renderPortfolio() {
  const h = S.hist.filter(x => x[0] >= S.start);
  const from = h[0][0];
  const eqs = h.map(x => x[1] / S.settings.cash);
  let g = 1; const mk = [1]; for (let d = from + 1; d <= S.day; d++) mk.push((g *= 1 + M.mkt[d]));
  const rets = eqs.slice(1).map((v, k) => v / eqs[k] - 1);
  const st = stats(rets), ms = stats(Array.from(M.mkt.slice(from + 1, S.day + 1)));
  const eq = equity(), lg = Object.entries(S.pos).reduce((a, [t, q]) => a + Math.max(0, q * price(idx(t))), 0);
  const sh = Object.entries(S.pos).reduce((a, [t, q]) => a + Math.min(0, q * price(idx(t))), 0);
  $('#pStats').innerHTML = [['Total return', pct(st.cum, 2), cls(st.cum)], ['Market return', pct(ms.cum, 2), cls(ms.cum)], ['Sharpe ratio', rets.length > 5 ? st.sharpe.toFixed(2) : '—'], ['Max drawdown', pct(st.mdd), 'down'], ['Long exposure', money(lg)], ['Short exposure', money(sh)]]
    .map(([a, b, c]) => `<div><span>${a}</span><b class="${c || ''}">${b}</b></div>`).join('');
  lineChart($('#pChart'), [{v: mk.map(v => v * S.settings.cash), c: css('--mute'), w: 1.5, dash: 1, name: 'Market', label: 'Market'}, {v: eqs.map(v => v * S.settings.cash), c: css('--red'), w: 2.5, name: 'You', label: 'You'}], from, v => '$' + (v / 1e6).toFixed(2) + 'M');
  const rows = Object.entries(S.pos).map(([t, q]) => { const i = idx(t), v = q * price(i), c = S.cost[t] || price(i); return {t, n: M.st[i].n, q, v, w: v / eq, gain: (price(i) - c) * q, src: S.sleeve[t] ? (S.sleeve[t] === q ? 'Strategy' : 'Both') : 'Manual'}; }).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  $('#pPos tbody').innerHTML = rows.length ? rows.map(r => `<tr class="click" data-t="${r.t}" tabindex="0"><td><span class="t">${r.t}</span><span class="nm">${esc(r.n)}</span></td><td class="n">${r.q.toLocaleString()}</td><td class="n">${money(r.v)}</td><td class="n">${pct(r.w)}</td><td class="n ${cls(r.gain)}">${money(r.gain)}</td><td>${r.src}</td></tr>`).join('')
    : '<tr><td colspan="6">No positions yet. Pick a stock on the Trade tab or deploy a factor strategy.</td></tr>';
  const z = chars(M, S.day);
  const tilt = FACTORS.map(f => [f.n, rows.reduce((a, r) => a + r.w * z[f.k][idx(r.t)], 0)]);
  zbars($('#pTilt'), tilt.map(([n, v]) => [n, v, 1.5, num(v)]));
  $('#pStrat').innerHTML = S.strat ? `<div class="strat"><b>Factor strategy running</b><br>${esc(FACTORS.filter(f => S.strat.cfg.w[f.k]).map(f => f.n).join(' + '))}, ${S.strat.cfg.style === 'ls' ? 'long-short' : 'long only'}, ${Math.round(S.strat.alloc * 100)}% of account. ${S.strat.auto ? `Next rebalance ${fmtDate(S.strat.last + S.strat.cfg.freq)}.` : 'Automatic rebalancing is off.'}</div>` : '';
  $('#pTrades tbody').innerHTML = S.trades.slice(0, 200).map(([d, t, q, p, f, src]) => `<tr><td>${fmtDate(d)}</td><td>${t}</td><td class="n ${cls(q)}">${q > 0 ? '+' : ''}${q.toLocaleString()}</td><td class="n">${p.toFixed(2)}</td><td class="n">${f.toFixed(2)}</td><td>${esc(src)}</td></tr>`).join('') || '<tr><td colspan="6">No trades yet.</td></tr>';
}

/* leaderboard (sample until Firebase is connected) */
function renderBoard() {
  const R = rng(hash(S.code + 'board'));
  const names = ['QuantCat', 'AlphaHunters', 'BetaBlockers', 'ValueVultures', 'MomentumMob', 'SharpeShooters', 'LowVolLlamas', 'FamaFans', 'HMLheroes'];
  const days = Math.max(1, S.day - S.start);
  const ms = stats(Array.from(M.mkt.slice(S.start + 1, S.day + 1)));
  const rows = names.map(n => { const r = ms.cum + (R() - .45) * .12 * Math.sqrt(days / 63); return {n, r, sh: (r * 252 / days - RF) / (.12 + .1 * R()), dd: Math.min(r, 0) - (.01 + .05 * R()) * Math.sqrt(days / 63), me: false}; });
  const eqs = S.hist.filter(x => x[0] >= S.start).map(x => x[1]);
  const mine = stats(eqs.slice(1).map((v, k) => v / eqs[k] - 1));
  rows.push({n: S.nick + ' (you)', r: mine.cum, sh: mine.sharpe, dd: mine.mdd, me: true});
  rows.sort((a, b) => b.r - a.r);
  $('#lb tbody').innerHTML = rows.map((r, k) => `<tr${r.me ? ' class="me"' : ''}><td class="n">${k + 1}</td><td>${esc(r.n)}</td><td class="n ${cls(r.r)}">${pct(r.r, 2)}</td><td class="n">${days > 5 ? r.sh.toFixed(2) : '—'}</td><td class="n">${pct(Math.min(0, r.dd))}</td></tr>`).join('');
}

let tab = 'trade';
function render() {
  renderTop();
  if (tab === 'trade') { renderList(); renderDetail(); }
  if (tab === 'factor-lab') renderLab();
  if (tab === 'portfolio') renderPortfolio();
  if (tab === 'leaderboard') renderBoard();
}
function route() {
  const h = location.hash.slice(1);
  tab = ['trade', 'factor-lab', 'portfolio'].includes(h) ? h : 'trade';
  $$('.view').forEach(v => v.hidden = v.id !== 'v-' + tab);
  $$('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
  render();
}

/* ---------- Demo account so the first screen shows the app in use ---------- */
function seedDemo() {
  S = freshState({src: 'sim'}); S.demo = true; S.nick = 'Sample student';
  trade('NOVA', 1500); trade('HBNK', 2500); trade('VOLT', 3000);
  const cfg = {w: {...PRESETS.multi}, style: 'ls', frac: .2, freq: 21, wt: 'eq', bps: 5};
  rebalanceSleeve(cfg, .3); S.strat = {cfg, alloc: .3, auto: true, last: S.day};
  S.hist = [[S.start, S.settings.cash]];
  for (let k = 0; k < 34; k++) { S.day++; if (S.day - S.strat.last >= 21) { rebalanceSleeve(cfg, .3); S.strat.last = S.day; } S.hist.push([S.day, equity()]); if (k === 12) trade('PLAY', 800); }
}

function fillSectors() { $('#sector').innerHTML = '<option value="">All sectors</option>' + [...new Set(M.st.map(u => u.s))].sort().map(s => `<option>${esc(s)}</option>`).join(''); }

/* ---------- Events ---------- */
function bind() {
  window.addEventListener('hashchange', route);
  $('#adv1').onclick = () => advance(1); $('#adv5').onclick = () => advance(5); $('#adv21').onclick = () => advance(21);
  fillSectors();
  $('#q').oninput = renderList; $('#sector').onchange = renderList;
  const pick = e => { const tr = e.target.closest('tr[data-t]'); if (!tr) return; sel = tr.dataset.t; if (tab !== 'trade') location.hash = 'trade'; else { renderList(); renderDetail(); } pollSelected(); };
  $('#stockTbl').onclick = pick; $('#pPos').onclick = pick;
  for (const t of ['#stockTbl', '#pPos']) $(t).onkeydown = e => { if (e.key === 'Enter') pick(e); };
  $$('.ranges button').forEach(b => b.onclick = () => { range = +b.dataset.r; $$('.ranges button').forEach(x => x.classList.toggle('on', x === b)); renderDetail(); });
  $$('.seg button').forEach(b => b.onclick = () => { side = b.dataset.side; renderTicket(); });
  $('#qty').oninput = renderTicket;
  $$('.quick button').forEach(b => b.onclick = () => {
    const p = price(idx(sel));
    if (b.dataset.amt === 'close') { const h = S.pos[sel] || 0; if (!h) return; side = h > 0 ? 'sell' : 'buy'; $('#qty').value = Math.abs(h); }
    else $('#qty').value = Math.floor(+b.dataset.amt / p);
    renderTicket();
  });
  $('#ticket').onsubmit = async e => {
    e.preventDefault();
    const q = Math.abs(Math.trunc(+$('#qty').value || 0));
    if (liveOn()) {
      $('#place').disabled = true; $('#tMsg').textContent = 'Getting the live price…'; $('#tMsg').className = 'msg';
      const lq = await fetchQuote(sel);
      $('#place').disabled = false;
      if (!lq) { $('#tMsg').textContent = "Couldn't get a live price right now. Try again in a minute."; $('#tMsg').className = 'msg err'; return; }
    }
    const r = trade(sel, side === 'buy' ? q : -q);
    $('#tMsg').textContent = r.msg; $('#tMsg').className = 'msg' + (r.ok ? '' : ' err');
    if (r.ok) { S.hist[S.hist.length - 1] = [S.day, equity()]; save(); render(); }
  };
  // factor lab
  $('#sliders').innerHTML = FACTORS.map(f => `<div class="sl"><label for="w-${f.k}">${f.n}</label><input id="w-${f.k}" type="range" min="-1" max="1" step="0.25" value="0"><output id="o-${f.k}">0.00</output></div>`).join('');
  FACTORS.forEach(f => $('#w-' + f.k).oninput = e => { $('#o-' + f.k).textContent = (+e.target.value).toFixed(2); renderLab(); });
  for (const id of ['#style', '#frac', '#freq', '#wt']) $(id).onchange = renderLab;
  $$('.presets button').forEach(b => b.onclick = () => { setLab({w: PRESETS[b.dataset.p]}); renderLab(); });
  $('#alloc').oninput = e => $('#allocV').textContent = e.target.value + '%';
  $('#deployBtn').onclick = () => {
    const cfg = labCfg(); if (!FACTORS.some(f => cfg.w[f.k])) return;
    if (cfg.style === 'ls' && !S.settings.short) { $('#labMsg').textContent = 'Short selling is off, so use long only.'; $('#labMsg').className = 'msg err'; return; }
    const alloc = +$('#alloc').value / 100;
    const n = rebalanceSleeve(cfg, alloc);
    S.strat = {cfg, alloc, auto: $('#auto').checked, last: S.day};
    S.hist[S.hist.length - 1] = [S.day, equity()]; save(); renderTop();
    $('#labMsg').textContent = `Deployed. Your account now holds ${n} strategy positions. See them on the Portfolio tab.`; $('#labMsg').className = 'msg';
  };
  // data export
  $('#subDl').onclick = () => {
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([exportData()], {type: 'application/json'}));
      a.download = `fina4200-${S.nick.replace(/[^a-z0-9]+/gi, '_')}.json`; document.body.appendChild(a); a.click(); a.remove();
      $('#subMsg').textContent = 'Download started.';
    } catch (e) { $('#subMsg').textContent = 'This browser blocked the download. Use Copy as text instead.'; }
  };
  $('#subCopy').onclick = async () => {
    try { await navigator.clipboard.writeText(exportData()); $('#subMsg').textContent = 'Copied to your clipboard.'; }
    catch (e) { $('#subMsg').textContent = 'Copy was blocked by this browser.'; }
  };
  // settings
  const dlg = $('#dlg');
  $('#btnSettings').onclick = () => {
    $('#fSrc').value = S.src; $$('#fSrc option').forEach(o => o.disabled = o.value !== 'sim' && !REAL);
    $('#fName').value = S.name || ''; $('#fNick').value = S.nick; $('#fCode').value = S.code; $('#fCash').value = S.settings.cash; $('#fBps').value = S.settings.bps; $('#fShort').checked = S.settings.short; $('#fMsg').textContent = '';
    dlg.showModal();
  };
  $('#fCancel').onclick = () => dlg.close();
  const apply = reset => {
    const name = $('#fName').value.trim(), nick = $('#fNick').value.trim() || 'Guest', code = ($('#fCode').value.trim() || 'FINA4200').toUpperCase();
    const st = {cash: Math.max(1e4, +$('#fCash').value || 1e6), bps: Math.min(100, Math.max(0, +$('#fBps').value || 0)), short: $('#fShort').checked};
    const src = $('#fSrc').value;
    const needReset = reset || code !== S.code || st.cash !== S.settings.cash || src !== S.src;
    if (needReset) { S = freshState({name, nick, code, settings: st, src}); fillSectors(); if (!M.st.some(x => x.t === sel)) sel = M.st[0].t; }
    else { S.name = name; S.nick = nick; S.settings = st; }
    try { localStorage.setItem('fina4200-profile', JSON.stringify({name, nick, code})); } catch (e) { /* ignore */ }
    save(); dlg.close(); route();
  };
  $('#fSave').onclick = () => apply(false);
  $('#fReset').onclick = () => {
    if ($('#fReset').dataset.armed) { apply(true); delete $('#fReset').dataset.armed; $('#fReset').textContent = 'Reset account'; return; }
    $('#fReset').dataset.armed = 1; $('#fReset').textContent = 'Tap again to reset'; $('#fMsg').textContent = 'Resetting clears every trade and starts over with your starting cash.';
  };
  dlg.addEventListener('close', () => { delete $('#fReset').dataset.armed; $('#fReset').textContent = 'Reset account'; });
}

async function start(data) {
  try {
    const r = await fetch('data/market.json', {cache: 'no-cache'});
    if (r.ok) REAL = realMarket(await r.json());
  } catch (e) { REAL = null; /* no real data yet: simulated market only */ }
  S = data && data.hist ? data : load();
  if (S?.demo && profile().name) S = null;
  if (!S && profile().name) { try { const m = await cloudMod(); S = m ? await m.loadAccount(profile().code) : null; } catch (e) { S = null; } }   // restore from the class server   // a student signed up on the home page: replace the sample account
  if (S && S.hist && S.start != null && (S.src === 'sim' || REAL)) {
    M = marketFor(S.src, S.code);
    if (S.src === 'live' && S.day < M.total - 1) advance(M.total - 1 - S.day, true);   // catch up on days since last visit
  } else if (REAL || profile().name) S = freshState({});
  else seedDemo();
  if (!M.st.some(x => x.t === sel)) sel = M.st[0].t;
  bind();
  setLab({w: S.strat?.cfg.w || PRESETS.mom, ...(S.strat?.cfg || {})});
  save(); route(); pollSelected();
}
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? null);
}
