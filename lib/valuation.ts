// Peer-fitted token radar: valuation from the sealed snapshot alone.
//
// The program fits a log-scale regression on the protocols whose token already
// trades, then prices every protocol that records no token with the fitted
// equation. No protocol is ever named here: the same fitted coefficients price
// every row, and the fit is re-derived from the snapshot on every run, so a
// new snapshot would give a new fit and a new board.
//
// The fitted form is
//   log10(market cap) = b0 + b1*log10(TVL) + b2*growth + b3*log10(age+1) + shift
// where growth is the seven-day TVL change clamped to [-60, 120] per cent and
// shift is the protocol's category effect, shrunk toward zero by peer count.
// The fit is checked by five-fold held-out validation, scored against a
// median-multiple baseline, and the validation numbers ship in the page data
// so the dashboard can show them beside the board.

export type Proto = {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
};

export type Snap = {
  as_of: string; source: string; floor_usd: number;
  protocols: Proto[]; watchlist: string[];
};

/** One fitted peer model, with its validation numbers. */
export interface PeerFit {
  intercept: number;
  slope: number;
  growthCoef: number;
  ageCoef: number;
  shiftByCategory: Record<string, number>;
  peersByCategory: Record<string, number>;
  medianRatioByCategory: Record<string, number>;
  globalMedianRatio: number;
  liveCount: number;
  folds: number;
  fittedMedianErr: number;
  fittedMeanErr: number;
  baseMedianErr: number;
  baseMeanErr: number;
}

/** A scored protocol, before ranks are assigned. */
export type Scored = {
  proto: Proto; ageDays: number | null; logValue: number;
  interceptTerm: number; tvlTerm: number; growthTerm: number; ageTerm: number;
  categoryShift: number; peers: number; categoryMedianRatio: number;
  implied: number; multiple: number;
};

/** One row of board.json. */
export type BoardRow = {
  rank: number; slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; age_days: number | null;
  implied_value_usd: number; multiple: number; farm_steps: string[];
  fit: {
    intercept: number; tvl_term: number; growth_term: number; age_term: number;
    category_shift: number; log_value: number; peers: number; category_median_ratio: number;
  };
};

/** A traded protocol for the page's live comparison table. */
export type LiveRow = {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; mcap_usd: number; change_7d: number | null; ratio: number;
};

/** Everything the dashboard page needs, as one JSON payload. */
export type PageData = {
  as_of: string; source: string; floor_usd: number;
  scanned: number; watchlist_size: number; board_size: number; model_version: string;
  fit: PeerFit; watchlist: string[]; plans: Record<string, string[]>;
  categories: { name: string; peers: number; median_ratio: number; shift: number }[];
  rows: {
    rank: number; slug: string; name: string; category: string | null; chains: string[];
    tvl_usd: number; change_7d: number | null; age_days: number | null;
    implied_value_usd: number; multiple: number; fit: BoardRow['fit'];
  }[]; live: LiveRow[];
};

export const MODEL_VERSION = 'radar-3-peerfit';
export const LIVE_TABLE_ROWS = 24;

const MS_PER_DAY = 86_400_000;
const GROWTH_LOW = -60;
const GROWTH_HIGH = 120;
const UNKNOWN_AGE = 365;
const SHRINK_PRIOR = 3;
const RIDGE = 1e-6;

/** Days from `listed` to `asOf`, both YYYY-MM-DD; null when unparseable. */
export function spanDays(asOf: string, listed: string | null): number | null {
  if (listed === null) return null;
  const a = asOf.split('-').map(Number);
  const b = listed.split('-').map(Number);
  if (a.length !== 3 || b.length !== 3) return null;
  const t0 = Date.UTC(a[0]!, a[1]! - 1, a[2]!);
  const t1 = Date.UTC(b[0]!, b[1]! - 1, b[2]!);
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) return null;
  return Math.max(0, Math.floor((t0 - t1) / MS_PER_DAY));
}

/** Clamped seven-day TVL change, in fractions (0.25 = +25%). */
export function growthFrac(p: Proto): number {
  const raw = typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : 0;
  return Math.min(GROWTH_HIGH, Math.max(GROWTH_LOW, raw)) / 100;
}

/** log10 of age in days, with unknown ages standing in at a year. */
export function ageFeature(p: Proto, asOf: string): number {
  const age = spanDays(asOf, p.listed_at);
  return Math.log10((age === null ? UNKNOWN_AGE : age) + 1);
}

/** The regression's feature row for one protocol. */
export function featureRow(p: Proto, asOf: string): number[] {
  return [1, Math.log10(Math.max(1, p.tvl_usd)), growthFrac(p), ageFeature(p, asOf)];
}

/** Middle value of a list; the mean of the two middles for an even count. */
export function middleOf(values: number[]): number {
  const ordered = values.slice().sort((x, y) => x - y);
  const n = ordered.length;
  if (n === 0) return 0;
  if (n % 2 === 1) return ordered[(n - 1) / 2]!;
  return (ordered[n / 2 - 1]! + ordered[n / 2]!) / 2;
}

/** Solve a small dense linear system by Gauss-Jordan with partial pivoting. */
export function solveGauss(matrix: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  const aug = matrix.map((row, i) => [...row, rhs[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r]![col]!) > Math.abs(aug[pivot]![col]!)) pivot = r;
    }
    const tmp = aug[col]!;
    aug[col] = aug[pivot]!;
    aug[pivot] = tmp;
    const pv = aug[col]![col]!;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r]![col]! / pv;
      if (factor === 0) continue;
      for (let k = col; k <= n; k++) aug[r]![k]! -= factor * aug[col]![k]!;
    }
  }
  return aug.map((row, i) => row[n]! / row[i]!);
}

/** Ordinary least squares with a whisper of ridge, for the normal equations. */
export function fitOLS(design: number[][], target: number[]): number[] {
  const k = design[0]!.length;
  const ata: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const atb: number[] = new Array<number>(k).fill(0);
  for (let r = 0; r < design.length; r++) {
    const row = design[r]!;
    for (let i = 0; i < k; i++) {
      atb[i]! += row[i]! * target[r]!;
      for (let j = 0; j < k; j++) ata[i]![j]! += row[i]! * row[j]!;
    }
  }
  for (let i = 0; i < k; i++) ata[i]![i]! += RIDGE;
  return solveGauss(ata, atb);
}

/** Mean residual per category, shrunk toward zero by peer count. */
export function categoryShifts(
  rows: Proto[],
  design: number[][],
  target: number[],
  beta: number[],
): Record<string, number> {
  const sums = new Map<string, { total: number; n: number }>();
  for (let i = 0; i < rows.length; i++) {
    const row = design[i]!;
    let pred = 0;
    for (let j = 0; j < beta.length; j++) pred += beta[j]! * row[j]!;
    const cat = rows[i]!.category ?? '(none)';
    const acc = sums.get(cat) ?? { total: 0, n: 0 };
    acc.total += target[i]! - pred;
    acc.n += 1;
    sums.set(cat, acc);
  }
  const out: Record<string, number> = {};
  for (const [key, acc] of sums) {
    out[key] = (acc.n / (acc.n + SHRINK_PRIOR)) * (acc.total / acc.n);
  }
  return out;
}

/** Median market-cap / TVL per category, from the traded set. */
export function medianRatios(rows: Proto[]): { byCategory: Record<string, number>; peers: Record<string, number>; global: number } {
  const grouped: Record<string, number[]> = {};
  const all: number[] = [];
  for (const p of rows) {
    if (p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd! / p.tvl_usd;
    all.push(ratio);
    const cat = p.category ?? '(none)';
    (grouped[cat] ??= []).push(ratio);
  }
  const out: Record<string, number> = {};
  const counts: Record<string, number> = {};
  for (const key of Object.keys(grouped)) {
    out[key] = middleOf(grouped[key]!);
    counts[key] = grouped[key]!.length;
  }
  return { byCategory: out, peers: counts, global: middleOf(all) };
}

function clampRatio(r: number): number {
  return Math.min(1.5, Math.max(0.02, r));
}

/**
 * The baseline the fitted model must beat: the median-multiple heuristic.
 * Per category the median traded market-cap / TVL, shrunk toward the market
 * median with three pseudo-peers, then a fixed growth lift and a fixed
 * maturity lift. Refit on each training fold, exactly like the regression.
 */
export function baselineGuess(train: Proto[], p: Proto, asOf: string): number {
  const ratios = medianRatios(train);
  const key = p.category ?? '(none)';
  const peers = ratios.peers[key] ?? 0;
  let multiple: number;
  if (peers >= 3 && ratios.byCategory[key] !== undefined) {
    multiple = (peers * ratios.byCategory[key]! + SHRINK_PRIOR * ratios.global) / (peers + SHRINK_PRIOR);
  } else {
    multiple = ratios.global;
  }
  multiple = clampRatio(multiple);
  const lift = 1 + growthFrac(p) * 0.5;
  const age = spanDays(asOf, p.listed_at);
  const years = Math.min(age === null ? UNKNOWN_AGE : age, 1095) / 1095;
  const mature = 0.6 + years * 0.4;
  return Math.max(1, Math.round(p.tvl_usd * multiple * lift * mature));
}

/** Fit beta and category shifts on one training set. */
export function fitOn(train: Proto[], asOf: string): { beta: number[]; shifts: Record<string, number> } {
  const design = train.map((p) => featureRow(p, asOf));
  const target = train.map((p) => Math.log10(p.mcap_usd!));
  const beta = fitOLS(design, target);
  return { beta, shifts: categoryShifts(train, design, target, beta) };
}

/** Predict log10 market cap for one protocol under a training fit. */
export function predictLog(p: Proto, asOf: string, trained: { beta: number[]; shifts: Record<string, number> }): number {
  const row = featureRow(p, asOf);
  let pred = 0;
  for (let j = 0; j < trained.beta.length; j++) pred += trained.beta[j]! * row[j]!;
  return pred + (trained.shifts[p.category ?? '(none)'] ?? 0);
}

/** Five-fold held-out errors for the fitted model and for the baseline. */
export function validateFit(live: Proto[], asOf: string): { fittedMedian: number; fittedMean: number; baseMedian: number; baseMean: number } {
  const ordered = [...live].sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const fitErrs: number[] = [];
  const baseErrs: number[] = [];
  for (let fold = 0; fold < 5; fold++) {
    const test = ordered.filter((_, i) => i % 5 === fold);
    const train = ordered.filter((_, i) => i % 5 !== fold);
    const trained = fitOn(train, asOf);
    for (const p of test) {
      fitErrs.push(Math.abs(predictLog(p, asOf, trained) - Math.log10(p.mcap_usd!)));
      baseErrs.push(Math.abs(Math.log10(baselineGuess(train, p, asOf)) - Math.log10(p.mcap_usd!)));
    }
  }
  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  return {
    fittedMedian: middleOf(fitErrs),
    fittedMean: mean(fitErrs),
    baseMedian: middleOf(baseErrs),
    baseMean: mean(baseErrs),
  };
}

/** Fit the peer model on the whole traded set, with its validation. */
export function fitPeers(live: Proto[], asOf: string): PeerFit {
  const trained = fitOn(live, asOf);
  const beta = trained.beta;
  const ratios = medianRatios(live);
  const validation = validateFit(live, asOf);
  return {
    intercept: beta[0]!,
    slope: beta[1]!,
    growthCoef: beta[2]!,
    ageCoef: beta[3]!,
    shiftByCategory: trained.shifts,
    peersByCategory: ratios.peers,
    medianRatioByCategory: ratios.byCategory,
    globalMedianRatio: ratios.global,
    liveCount: live.length,
    folds: 5,
    fittedMedianErr: validation.fittedMedian,
    fittedMeanErr: validation.fittedMean,
    baseMedianErr: validation.baseMedian,
    baseMeanErr: validation.baseMean,
  };
}

/** Score one protocol with a fitted model, keeping every term for the page. */
export function scoreOne(p: Proto, fit: PeerFit, asOf: string): Scored {
  const row = featureRow(p, asOf);
  const beta = [fit.intercept, fit.slope, fit.growthCoef, fit.ageCoef];
  const terms = beta.map((b, i) => b * row[i]!);
  const key = p.category ?? '(none)';
  const shift = fit.shiftByCategory[key] ?? 0;
  const logValue = terms.reduce((a, b) => a + b, 0) + shift;
  let implied = Math.round(10 ** logValue);
  if (!Number.isFinite(implied) || implied < 1) {
    implied = Math.max(1, Math.round(p.tvl_usd * fit.globalMedianRatio));
  }
  return {
    proto: p,
    ageDays: spanDays(asOf, p.listed_at),
    logValue,
    interceptTerm: terms[0]!,
    tvlTerm: terms[1]!,
    growthTerm: terms[2]!,
    ageTerm: terms[3]!,
    categoryShift: shift,
    peers: fit.peersByCategory[key] ?? 0,
    categoryMedianRatio: fit.medianRatioByCategory[key] ?? fit.globalMedianRatio,
    implied,
    multiple: implied / Math.max(1, p.tvl_usd),
  };
}

const VERSIONED_NAME = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/**
 * Categories left off the board: bridges and canonical bridges move a token
 * that already trades, restaked BTC and liquid restaking wrap one, and a
 * centralised exchange is not a protocol to farm. Liquid staking stays in:
 * staking protocols commonly issue their own governance token, and a
 * protocol the watchlist leaves out is no worse a subject.
 */
const EXCLUDED_CATEGORY = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Restaking', 'Restaked BTC']);
const EXCHANGE_PREFIX = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a name carries a whole word from the list, any case. */
function carriesWord(name: string, word: string): boolean {
  return (` ${name.toLowerCase()} `).includes(` ${word} `);
}

/**
 * Whether a protocol belongs on the board: it records no token, it is not a
 * centralised exchange, a bridge, a canonical bridge or a restaked-BTC
 * product, its name is not a versioned pool, it is not a wrapped or staked
 * product of a token that already trades, and it does not begin with an
 * exchange's name. Bridges and staking-derivative products stay off because
 * the token they would carry already trades under another name; the board
 * ranks protocols whose token is still to come.
 */
export function rankable(p: Proto): boolean {
  if (p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null) return false;
  if (p.category !== null && EXCLUDED_CATEGORY.has(p.category)) return false;
  if (VERSIONED_NAME.test(p.name)) return false;
  if (carriesWord(p.name, 'wrapped') || carriesWord(p.name, 'staked') || carriesWord(p.name, 'staking')) return false;
  for (const prefix of EXCHANGE_PREFIX) {
    if (p.name.startsWith(prefix)) return false;
  }
  return true;
}

/** A protocol records no token at all in the snapshot. */
export function preToken(p: Proto): boolean {
  return [p.mcap_usd, p.gecko_id, p.symbol].every((v) => v === null);
}

/** Score every rankable protocol, watchlist first in coverage, then rank. */
export function rankBoard(snap: Snap, fit: PeerFit): Scored[] {
  const bySlug = new Map(snap.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, Proto>();
  for (const slug of snap.watchlist) {
    const p = bySlug.get(slug);
    if (p) chosen.set(slug, p);
  }
  for (const p of snap.protocols) {
    if (!chosen.has(p.slug) && rankable(p)) chosen.set(p.slug, p);
  }
  const scored = [...chosen.values()].map((p) => scoreOne(p, fit, snap.as_of));
  scored.sort((a, b) => b.implied - a.implied || (a.proto.slug < b.proto.slug ? -1 : a.proto.slug > b.proto.slug ? 1 : 0));
  return scored;
}

/** One traded protocol as a live-table row. */
function toLiveRow(p: Proto): LiveRow {
  return {
    slug: p.slug, name: p.name, category: p.category, chains: p.chains,
    tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd!, change_7d: p.change_7d,
    ratio: p.mcap_usd! / Math.max(1, p.tvl_usd),
  };
}

/** The traded protocols, by market cap, for the live comparison table. */
export function liveTable(snap: Snap): LiveRow[] {
  return snap.protocols
    .filter((p) => !preToken(p) && p.category !== 'CEX' && p.mcap_usd !== null && p.mcap_usd > 0)
    .sort((a, b) => b.mcap_usd! - a.mcap_usd! || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_TABLE_ROWS)
    .map(toLiveRow);
}

/** Four-decimal rounding for the model's published terms. */
function roundTo4(n: number): number {
  const scaled = Math.round(n * 1e4);
  return scaled / 1e4;
}

/** One scored protocol as a board row, with its farm plan attached. */
function toRow(s: Scored, rank: number, steps: string[]): BoardRow {
  return {
    rank, slug: s.proto.slug, name: s.proto.name, category: s.proto.category, chains: s.proto.chains,
    tvl_usd: s.proto.tvl_usd, change_7d: s.proto.change_7d, age_days: s.ageDays,
    implied_value_usd: s.implied, multiple: roundTo4(s.multiple),
    fit: {
      intercept: roundTo4(s.interceptTerm), tvl_term: roundTo4(s.tvlTerm),
      growth_term: roundTo4(s.growthTerm), age_term: roundTo4(s.ageTerm),
      category_shift: roundTo4(s.categoryShift), log_value: roundTo4(s.logValue),
      peers: s.peers, category_median_ratio: roundTo4(s.categoryMedianRatio),
    },
    farm_steps: steps,
  };
}

/** Turn scored rows into board rows, with farm plans attached. */
export function toBoardRows(scored: Scored[], plans: Map<string, string[]>): BoardRow[] {
  return scored.map((s, i) => toRow(s, i + 1, plans.get(s.proto.slug) ?? []));
}

/** The page payload, from the scored board and the fit. */
export function pageData(snap: Snap, fit: PeerFit, scored: Scored[], board: BoardRow[]): PageData {
  const categories = Object.keys(fit.medianRatioByCategory)
    .sort()
    .map((name) => ({
      name, peers: fit.peersByCategory[name] ?? 0,
      median_ratio: roundTo4(fit.medianRatioByCategory[name]!),
      shift: roundTo4(fit.shiftByCategory[name] ?? 0),
    }));
  const plans: Record<string, string[]> = {};
  for (const r of board) plans[r.slug] = r.farm_steps;
  return {
    as_of: snap.as_of, source: snap.source, floor_usd: snap.floor_usd,
    scanned: snap.protocols.length, watchlist_size: snap.watchlist.length,
    board_size: board.length, model_version: MODEL_VERSION,
    fit, watchlist: snap.watchlist, plans, categories,
    rows: board.map((r) => ({
      rank: r.rank, slug: r.slug, name: r.name, category: r.category, chains: r.chains,
      tvl_usd: r.tvl_usd, change_7d: r.change_7d, age_days: r.age_days,
      implied_value_usd: r.implied_value_usd, multiple: r.multiple, fit: r.fit,
    })),
    live: liveTable(snap),
  };
}

/** The dashboard's dataset as one script tag's worth of JavaScript. */
export function dataScript(data: PageData): string {
  return `window.RADAR=${JSON.stringify(data)};\n`;
}

/** A finite number from a record, or null when the field is absent or wild. */
function asNumber(record: Record<string, unknown>, field: string): number | null {
  const v = record[field];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** A string from a record, or null when the field is absent. */
function asString(record: Record<string, unknown>, field: string): string | null {
  const v = record[field];
  return typeof v === 'string' ? v : null;
}

/** One protocol entry out of a raw record, with its types pinned down. */
function coerceProto(v: unknown, i: number): Proto {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) {
    throw new Error(`snapshot entry ${i} is not an object`);
  }
  const rec = v as Record<string, unknown>;
  if (typeof rec.slug !== 'string' || typeof rec.name !== 'string' || asNumber(rec, 'tvl_usd') === null) {
    throw new Error(`snapshot entry ${i} lacks a slug, a name or a TVL`);
  }
  const chains = Array.isArray(rec.chains) ? rec.chains.filter((c): c is string => typeof c === 'string') : [];
  return {
    slug: rec.slug, name: rec.name, category: asString(rec, 'category'), chains,
    tvl_usd: rec.tvl_usd as number, change_7d: asNumber(rec, 'change_7d'),
    mcap_usd: asNumber(rec, 'mcap_usd'), listed_at: asString(rec, 'listed_at'),
    gecko_id: asString(rec, 'gecko_id'), symbol: asString(rec, 'symbol'),
  };
}

/** Parse JSON text, or refuse it with a plain message. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('snapshot text is not valid JSON');
  }
}

/** Read and validate the snapshot out of a file's text. */
export function readSnap(text: string): Snap {
  const raw = parseJson(text);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('snapshot text is not a JSON object');
  }
  const doc = raw as Record<string, unknown>;
  if (typeof doc.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(doc.as_of)) {
    throw new Error('snapshot carries no as_of date');
  }
  if (typeof doc.source !== 'string') throw new Error('snapshot carries no source');
  if (typeof doc.floor_usd !== 'number' || !Number.isSafeInteger(doc.floor_usd) || doc.floor_usd <= 0) {
    throw new Error('snapshot carries no floor_usd');
  }
  if (!Array.isArray(doc.protocols)) throw new Error('snapshot carries no protocols array');
  if (!Array.isArray(doc.watchlist) || doc.watchlist.some((s) => typeof s !== 'string')) {
    throw new Error('snapshot carries no watchlist of slugs');
  }
  const protocols = doc.protocols.map((v, i) => coerceProto(v, i));
  return {
    as_of: doc.as_of, source: doc.source, floor_usd: doc.floor_usd,
    protocols, watchlist: doc.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null when it is sound. */
export function boardProblem(board: BoardRow[], snap: Snap): string | null {
  const seen = new Set(board.map((r) => r.slug));
  const missing = snap.watchlist.filter((s) => !seen.has(s));
  if (missing.length > 0) return `board misses ${missing.length} watchlist slug(s): ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `board holds ${board.length} rows, under the 100-row floor`;
  const order = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < order.length; i++) {
    if (order[i] !== i + 1) return `rank ${i + 1} is ${order[i]}`;
  }
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return `row ${i + 1} outranks row ${i} on implied value`;
    }
  }
  const first = board[0]!.implied_value_usd;
  const last = board[board.length - 1]!.implied_value_usd;
  if (board.length >= 2 && first === last) return 'every row shares one implied value, so the board ranks nothing';
  for (const row of board) {
    if (!Number.isSafeInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      return `${row.slug} has implied value ${row.implied_value_usd}`;
    }
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `${row.slug} has ${row.farm_steps.length} farm steps`;
    }
    for (const s of row.farm_steps) {
      const len = s.trim().length;
      if (len < 20 || len > 600) return `${row.slug} has a farm step of ${len} characters`;
    }
  }
  return null;
}
