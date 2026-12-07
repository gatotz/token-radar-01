// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board ranks launch candidates: protocols that record no token and are not a wrapped, staked
// or bridged product of a token that already trades. Every slug on the snapshot's watchlist is
// covered, and the early rows are the launch candidates below the watchlist floor, all of them,
// ranked by the same model. A protocol above the floor that the watchlist leaves out is not ranked:
// the house's rule left it out for a reason (a parent protocol the snapshot does not carry), so
// this radar does not second-guess it.
//
// Implied value follows only from the snapshot's own figures, in three factors:
//
//   sector     = the median market-cap-to-TVL ratio of the token-trading protocols in the
//                protocol's own category, computed from this snapshot at run time; a category
//                with fewer than three listed peers falls back to the market-wide median.
//                A lending protocol and a basis-trading protocol are not worth the same
//                multiple of their TVL, and the snapshot itself says by how much.
//   growth     = 1 + clamp(change_7d, -50, 100) / 100 x 0.75. A protocol whose TVL is
//                growing is worth more than a shrinking one at the same size; the clamp keeps
//                one wild week from deciding the board.
//   maturity   = 0.7 + 0.3 x min(age_days, 1095) / 1095. A protocol that has run for years
//                with no token recorded is a more seasoned launch candidate than a new one;
//                the band is narrow on purpose, age is the weakest of the three signals.
//   implied    = max(1, round(tvl_usd x sector x growth x maturity))
//
// No protocol name is ever special-cased: the same functions score every row, and the dashboard
// prints the sector table the run computed, so the reader can check the model against its inputs.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  sector_min_peers: number;
  sector_multiple_floor: number;
  sector_multiple_cap: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  sector_min_peers: 3,
  sector_multiple_floor: 0.05,
  sector_multiple_cap: 2.0,
  growth_weight: 0.75,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.7,
  maturity_range: 0.3,
  maturity_days: 1095,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Already trading view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One sector's multiple: the median market-cap-to-TVL ratio of its listed peers. */
export interface SectorMultiple {
  category: string;
  multiple: number;
  peers: number;
  fallback: boolean;
}

/** The sector table a run computed from the snapshot, and the market-wide median. */
export interface SectorTable {
  byCategory: Map<string, SectorMultiple>;
  global: number;
  rows: SectorMultiple[];
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    sector: string;
    sector_multiple: number;
    sector_peers: number;
    sector_fallback: boolean;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row; the farm plan ships inside it. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  sector: string;
  sector_multiple: number;
  sector_peers: number;
  sector_fallback: boolean;
  growth_multiplier: number;
  maturity_multiplier: number;
  watchlist: boolean;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  mcap_tvl: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  sectors: SectorMultiple[];
  global_multiple: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The middle value of a sorted array, or null when it is empty. */
function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A number kept inside [low, high]. */
function clamp(n: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, n));
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/**
 * The sector table, computed from the snapshot's own token-trading protocols: for every
 * category, the median of market cap over TVL across its listed members. A category with
 * fewer than `minPeers` listed members takes the market-wide median instead, and says so.
 */
export function sectorMultiples(protocols: SnapshotProtocol[], model: ModelConstants = MODEL): SectorTable {
  const byCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of protocols) {
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      const ratio = p.mcap_usd / p.tvl_usd;
      all.push(ratio);
      const key = p.category ?? 'Uncategorised';
      const list = byCategory.get(key) ?? [];
      list.push(ratio);
      byCategory.set(key, list);
    }
  }
  const globalRaw = median(all) ?? 1;
  const global = clamp(globalRaw, model.sector_multiple_floor, model.sector_multiple_cap);
  const rows: SectorMultiple[] = [];
  const table = new Map<string, SectorMultiple>();
  for (const [category, ratios] of [...byCategory.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (ratios.length >= model.sector_min_peers) {
      const multiple = clamp(median(ratios) ?? global, model.sector_multiple_floor, model.sector_multiple_cap);
      const row: SectorMultiple = { category, multiple: round4(multiple), peers: ratios.length, fallback: false };
      rows.push(row);
      table.set(category, row);
    }
  }
  return { byCategory: table, global: round4(global), rows };
}

/** The multiple one protocol gets: its own category's, or the market-wide median. */
export function sectorFor(p: SnapshotProtocol, sectors: SectorTable): SectorMultiple {
  const key = p.category ?? 'Uncategorised';
  const own = sectors.byCategory.get(key);
  if (own !== undefined) return own;
  return { category: key, multiple: sectors.global, peers: 0, fallback: true };
}

/** The three multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  sectors: SectorTable,
  model: ModelConstants,
): { implied: number; sector: SectorMultiple; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const sector = sectorFor(protocol, sectors);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = clamp(rawGrowth, model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (clamp(ageForModel, 0, model.maturity_days) / model.maturity_days) * model.maturity_range;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * sector.multiple * growthMult * maturityMult));
  return { implied, sector, growthPct, growthMult, maturityMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A whole word that marks a wrapped or staked product of a token that already trades. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/** Categories that are a wrapped, staked or bridged product, or an exchange, by definition. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
/** An exchange's name at the start of a protocol's name. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank as a launch candidate: pre-token, and not a
 * wrapped, staked or bridged product of a token that already trades, not an exchange, and not
 * a versioned pool of another protocol. The same rule the watchlist was drawn with, minus the
 * floor and minus the parent record the snapshot does not carry.
 */
export function isLaunchCandidate(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return false;
  return true;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const sectors = sectorMultiples(snapshot.protocols, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot,
  // but the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every launch candidate below the watchlist floor, ranked by the model,
  // not by TVL. A protocol above the floor that the watchlist leaves out stays out: the
  // house's rule left it out for a reason this snapshot cannot see.
  const early = snapshot.protocols.filter(
    (p) => !chosen.has(p.slug) && isLaunchCandidate(p) && p.tvl_usd < snapshot.floor_usd,
  );
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, sectors, model);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      sector: s.sector.category,
      sector_multiple: s.sector.multiple,
      sector_peers: s.sector.peers,
      sector_fallback: s.sector.fallback,
      growth_pct: round4(s.growthPct),
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

// ---------------------------------------------------------------- farm plans

/** Typical cost of one simple transaction on a chain, in dollars: an estimate, not a quote. */
const GAS_USD: Record<string, number> = {
  Ethereum: 4,
  Solana: 0.01,
  Base: 0.1,
  Arbitrum: 0.15,
  Optimism: 0.1,
  Binance: 0.2,
  Avalanche: 0.3,
  Polygon: 0.05,
  Sonic: 0.05,
  Berachain: 0.05,
  Monad: 0.05,
  'Hyperliquid L1': 0.01,
  Plasma: 0.05,
  'Robinhood Chain': 0.05,
  Unichain: 0.1,
  Katana: 0.05,
  'Plume Mainnet': 0.05,
  Flare: 0.05,
  Arc: 0.05,
  Bitcoin: 2,
};
const DEFAULT_GAS_USD = 0.5;

/** One chain's typical transaction cost, in dollars. */
function gasUsd(chain: string): number {
  return GAS_USD[chain] ?? DEFAULT_GAS_USD;
}

/** "about $0.10 of gas", "about $4 of gas": two decimals only when they are needed. */
function gasText(cost: number): string {
  return `about $${cost < 1 ? cost.toFixed(2) : String(cost)} of gas`;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The cheapest chain a protocol runs on, for the weekly actions. */
function cheapestChain(p: SnapshotProtocol): { chain: string; gas: number } {
  let best: { chain: string; gas: number } | null = null;
  for (const c of p.chains) {
    const g = gasUsd(c);
    if (best === null || g < best.gas) best = { chain: c, gas: g };
  }
  return best ?? { chain: chainOf(p), gas: DEFAULT_GAS_USD };
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The two category-specific actions of a farm plan: the setup and the weekly repeat. */
function planFor(p: SnapshotProtocol, capital: number, chain: string): { setup: string; weekly: string } {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      setup: `Supply $${capital} of USDC to ${name} on ${chain} and leave the position open so it counts every week.`,
      weekly: `Borrow $20 against the supply on ${name} and repay it the same week, so the wallet shows borrowing as well as supplying.`,
    };
  }
  if (c.includes('dex') || c.includes('amm')) {
    return {
      setup: `Add $${capital} of liquidity to ${name}'s main pool on ${chain} — half USDC, half the pool's other asset — and keep the position open.`,
      weekly: `Swap $10 through ${name}'s pool once a week so the wallet shows trading volume as well as liquidity.`,
    };
  }
  if (c.includes('yield aggregator') || c.includes('vault') || c.includes('curator') || c.includes('allocator')) {
    return {
      setup: `Deposit $${capital} of USDC into a ${name} vault on ${chain} and hold the vault shares.`,
      weekly: `Deposit $10 more into the same vault once a week and let the yield compound inside the position.`,
    };
  }
  if (c.includes('yield')) {
    return {
      setup: `Deposit $${capital} of USDC into ${name}'s highest-TVL strategy on ${chain} and keep it deposited.`,
      weekly: `Claim the strategy's yield once a week and deposit it straight back into the same strategy.`,
    };
  }
  if (c.includes('rwa')) {
    return {
      setup: `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it in the farming wallet.`,
      weekly: `Check the asset's accrued yield once a week and top the position up by $10 when it pays out.`,
    };
  }
  if (c.includes('deriv') || c.includes('perpetual') || c.includes('basis')) {
    return {
      setup: `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedged position.`,
      weekly: `Rebalance the hedge once a week and keep the margin posted the whole time.`,
    };
  }
  if (c.includes('bridge')) {
    return {
      setup: `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds inside the app it lands in.`,
      weekly: `Bridge $10 through ${name} once a week so the wallet shows repeat bridging volume.`,
    };
  }
  if (c.includes('stak') || c.includes('restak')) {
    return {
      setup: `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token.`,
      weekly: `Check the staking rewards once a week and restake them instead of withdrawing.`,
    };
  }
  if (c.includes('prediction')) {
    return {
      setup: `Fund $${capital} on ${name} and place one position on a market that settles after at least a week.`,
      weekly: `Place one small position a week on a new market so the wallet shows steady activity.`,
    };
  }
  if (c.includes('stable')) {
    return {
      setup: `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`,
      weekly: `Move $10 of the stable asset through ${name} once a week so the wallet stays active.`,
    };
  }
  if (c.includes('insurance')) {
    return {
      setup: `Buy $${capital} of cover from ${name} on ${chain} for a position you already hold.`,
      weekly: `Check the policy once a week and renew it before it lapses so the cover never gaps.`,
    };
  }
  if (c.includes('launchpad')) {
    return {
      setup: `Join ${name}'s next allocation on ${chain} with $${capital} and hold whatever it allocates.`,
      weekly: `Check ${name}'s new launches once a week and join the ones that fit the same budget.`,
    };
  }
  if (c.includes('payment') || c.includes('card')) {
    return {
      setup: `Load $${capital} onto ${name} on ${chain} and make the first payment through it.`,
      weekly: `Pay for one real purchase a week through ${name} so the wallet shows repeat use.`,
    };
  }
  if (c.includes('chain')) {
    return {
      setup: `Bridge $${capital} of USDC to ${chain} and use it in two of the chain's own apps.`,
      weekly: `Make one transaction a week on ${chain} so the wallet shows steady chain activity.`,
    };
  }
  if (c.includes('option')) {
    return {
      setup: `Deposit $${capital} of USDC into ${name}'s vault on ${chain} and hold the position to expiry.`,
      weekly: `Check the option's value once a week and roll it into the next expiry when it settles.`,
    };
  }
  return {
    setup: `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`,
    weekly: `Make one qualifying action a week inside ${name} — a deposit, a swap, a vote or a claim — so the wallet shows repeat use.`,
  };
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is
 * derived from the protocol's own record (category, chains, TVL, age), never from a
 * hand-written list of names. Every cost is an estimate for one position of the stated size.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const cheap = cheapestChain(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const plan = planFor(p, capital, chain);
  const weeklyNote =
    cheap.chain !== chain
      ? ` Do it on ${cheap.chain}, the cheapest of its chains, at ${gasText(cheap.gas)} a transaction.`
      : '';
  return [
    {
      text: `Open ${p.name}'s own app from the link the protocol itself publishes, and use a fresh wallet that holds only the funds you plan to farm. Keep that wallet's seed phrase offline.`,
      cost: 'no fee to open the app',
      time: '5 minutes',
    },
    {
      text: plan.setup,
      cost: `$${capital} of capital and ${gasText(gasUsd(chain))}`,
      time: '15 minutes to set up',
    },
    {
      text: `${plan.weekly}${weeklyNote}`,
      cost: `${gasText(cheap.gas)} a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot, and do not withdraw early.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Open ${p.name}'s own points or rewards page from the link it publishes and check whether the wallet is counted. Never pay anyone to claim for you.`,
      cost: 'no fee to check',
      time: '10 minutes',
    },
    {
      text: `Write the wallet address, the dates and every transaction in a farm log. To unwind, withdraw in the reverse order — rewards first, then the position — and keep the log.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

// ---------------------------------------------------------------- live set

/** The live-token protocols, by market cap, for the dashboard's Already trading view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      mcap_tvl: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** A board row's compact form for data.js, with the farm plan shipped inside it. */
export function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    sector: row.model.sector,
    sector_multiple: row.model.sector_multiple,
    sector_peers: row.model.sector_peers,
    sector_fallback: row.model.sector_fallback,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    watchlist: watchlist.has(row.slug),
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const sectors = sectorMultiples(snapshot.protocols, model);
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    sectors: sectors.rows,
    global_multiple: sectors.global,
    rows: board.map((r) => radarRow(r, new Set(snapshot.watchlist))),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100 to 4000`;
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
