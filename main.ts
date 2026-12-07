// btc-ledger-50 — BTC Ledger: Trade 3 Assets, Keep the Most BTC — REBUILD v4
// Varian H (dip ketat + TP +3% saja), dipilih lewat validasi DATA ASLI
// 8 Des 2026 (validate-real.mjs, 4 jendela Binance 15m x 288 candle, 8 varian).
// H seri dengan G dan menang 3 dari 4 jendela, dan TIDAK PERNAH kalah dari
// E (v3) di jendela mana pun: W0 1,002761 vs 0,999261; W1 seri 0,993516;
// W2 seri 0,988112; W3 1,011297 vs 1,007768. Satu-satunya perubahan dari
// v3 adalah TP +2% -> +3%. Relaksasi cap G (2 posisi / alt <45%) terbukti
// tidak memberi apa-apa di data asli (H == G di semua jendela) dan
// memperburuk stress test (gap -35%: final 0,901759, DD 10,61% vs v3
// 0,945986 / 5,86%), jadi cap tetap 1 posisi / alt <30%. Lihat STRATEGY.md.
// make.fun entry, streaming stdin/stdout protocol (LIVE, verified 8 Dec 2026 17:50 UTC).
// Bounty page: https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4
// Draft only. No submit, no fee, no push. No network, no external kit.
//
// PROTOCOL (from the live bounty page):
//   Input:  one JSON object per line on stdin, until EOF. Each line is one
//           15-minute candle close for ONE asset:
//             {"asset":"ETH","t":<close ms epoch>,"open":"…","high":"…",
//              "low":"…","close":"…","volume":0}
//           Prices are STRING integers in pBTC per unit of the asset
//           (1 BTC = 1,000,000,000,000 pBTC). Volume is always 0.
//           high/low are informational only. Only ETH, SOL, RAY are scored.
//   Output: exactly ONE decision per input line, one JSON object per line
//           on stdout, answered before the next line is read:
//             {"action":"hold"}
//             {"action":"buy","pct":N}   N = integer 20..100
//             {"action":"sell","pct":N}  N = integer 20..100
//           pct = percent of TOTAL holdings: for buy, percent of current BTC
//           holdings to spend; for sell, percent of current holdings of
//           THAT asset to sell. (This reading is documented in STRATEGY.md;
//           the live page states "percent of total holdings".)
//   Scoring window: 11 Dec 2026 12:15 UTC – 14 Dec 2026 12:00 UTC
//           (72h, 288 candles of 15 minutes per asset).
//   Score: pBTC = floor(final BTC x (1 - worst drawdown)), start 1 BTC.
//           At least 1 filled trade required. Every entry is run 2x and
//           must give identical decisions (deterministic). Fill fee 0.3%.
//
// HOW THIS BOT WORKS (full reasoning in STRATEGY.md):
//   1. A 0.20 BTC core is NEVER traded. Buys are capped so BTC never drops
//      below the core.
//   2. Strict dip-buy only: an alt is bought only when its close is >2%
//      below its 20-candle average AND it has turned up — either bounced
//      >=1% off its 20-candle low, or risen above its 5-candle average.
//      The dip MUST be measured against the slow average (see v2 notes in
//      STRATEGY.md: dip vs the 5-average almost never overlaps a bounce).
//      Buy size is 20% of BTC holdings (the protocol minimum), at most
//      1 open alt position at once, and total alt value under 30% of the
//      portfolio. v4 (varian H) vs v3: only TP +2% -> +3% so winners run
//      longer — the 2-position/45% relaxation tried as varian G added
//      nothing on real data and doubled gap exposure in the stress test,
//      so the caps stay strict.
//   3. Take profit +3% on the ratio vs entry, stop-loss -2.5%.
//   4. Drawdown brake: if portfolio value falls >3% from its peak, sell
//      all alts back to BTC (100% on the next line of each held asset) and
//      stop buying for 30 input lines or until the portfolio recovers to
//      >=98% of peak, whichever comes first. The cooldown (not the 98%
//      recovery) is what releases the brake, because once fully in BTC the
//      portfolio value cannot recover on its own.
//   5. Safety trade: if no fill has happened by step 240 (720 input
//      lines, 48 candles left), buy 20% on the first line whose asset is
//      below its 20-candle average. The bounty requires at least 1 filled
//      trade; on real data the dip gate fired 0 times in 2 of 3 windows,
//      so without this the entry can be disqualified with a paper score
//      of exactly 1.000000. Normal TP/SL/brake still apply to the
//      position. Cost measured on real data: ~0.65-0.79% of score in flat
//      windows — cheap insurance against a zero.
//   6. Deterministic: no random, no clock, no network. Every decision is a
//      pure function of the candles seen so far. All money math is BigInt
//      in pBTC, so two runs on the same stream are byte-identical.
//   7. The bot tracks its own fills internally, assuming a fill at the
//      close price of the line it answered, minus the 0.3% fee. That is a
//      MODEL of the grader, not a guarantee — see STRATEGY.md.
//
// Node 22+, stdlib only (node:readline, node:assert). No dependencies.
// Run:  node main.ts < candles.jsonl  (one JSON decision per line on stdout)
// Test: node test-stream.mjs         (synthetic 288-candle stream + checks)

import * as readline from "node:readline";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const SCALE = 1_000_000_000_000n; // 1 BTC = 1e12 pBTC; also 1 alt = 1e12 pAlt
const START_BTC = 1_000_000_000_000n; // 1 BTC paper, in pBTC
const CORE_BTC = 200_000_000_000n; // 0.20 BTC core, never traded
const FEE_NUM = 997n; // fill fee 0.3%: bot keeps 99.7% of the fill
const FEE_DEN = 1000n;
const ASSETS = ["ETH", "SOL", "RAY"] as const;
type Asset = (typeof ASSETS)[number];

const BUY_PCT = 20; // percent of BTC holdings per dip-buy (protocol minimum)
const SELL_PCT = 100; // exits are always full: take-profit, stop, brake
const DIP_THRESHOLD_NUM = 98n; // buy only if close < 98% of 20-candle average (dip >2%)
const DIP_THRESHOLD_DEN = 100n;
const DIP_SMA_LEN = 20; // dip is measured against the slow average (see above)
const BOUNCE_NUM = 1010n; // ...and close >= 101% of its 20-candle low
const BOUNCE_DEN = 1000n;
const TAKE_PROFIT_NUM = 103n; // sell if close >= 103% of entry ratio
const TAKE_PROFIT_DEN = 100n;
const STOP_LOSS_NUM = 975n; // sell if close <= 97.5% of entry ratio
const STOP_LOSS_DEN = 1000n;
const BRAKE_DRAWDOWN_BP = 300n; // brake trips past 3% drawdown (300 bp)
const BRAKE_RECOVER_NUM = 98n; // ...or portfolio back to 98% of peak
const BRAKE_RECOVER_DEN = 100n;
const BRAKE_LINES = 30; // brake lasts at most 30 input lines (~10 candles/asset)
const MAX_OPEN_POSITIONS = 1; // at most 1 alt held at once (kept strict in v4: see header)
const MAX_ALT_VALUE_NUM = 30n; // total alt value under 30% of portfolio (kept strict in v4)
const MAX_ALT_VALUE_DEN = 100n;
const MIN_CANDLES_TO_BUY = 5; // need a full 5-candle average first
const SELL_COOLDOWN_CANDLES = 3; // no rebuy of an asset for 3 of its candles

// ---------------------------------------------------------------------------
// Startup invariants — fail fast on stderr, never on stdout (stdout is the
// decision stream; nothing but decisions may ever be written there).
// ---------------------------------------------------------------------------
assert.equal(CORE_BTC, 200_000_000_000n);
assert.ok(BUY_PCT >= 20 && BUY_PCT <= 100);
assert.ok(SELL_PCT >= 20 && SELL_PCT <= 100);
assert.equal(ASSETS.length, 3);
assert.equal(FEE_NUM, 997n); // 0.3% fee
assert.ok(BRAKE_DRAWDOWN_BP > 0n && BRAKE_DRAWDOWN_BP < 10000n);

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
interface AssetState {
  closes: bigint[]; // every close seen, in pBTC per unit (oldest first)
  lastPrice: bigint; // most recent close, 0 until the first candle
  holding: bigint; // alt held, in pAlt (1 alt = 1e12 pAlt)
  entry: bigint | null; // entry ratio in pBTC, null when flat
  cooldown: number; // candles left before this asset may be bought again
}

const state = new Map<Asset, AssetState>();
for (const a of ASSETS) {
  state.set(a, { closes: [], lastPrice: 0n, holding: 0n, entry: null, cooldown: 0 });
}

let btc = START_BTC; // BTC holdings, in pBTC (includes the 0.20 core)
let peak = START_BTC; // highest portfolio value seen, in pBTC
let brake = false;
let brakeLinesLeft = 0;
let filledTrades = 0; // jumlah fill (buy/sell) yang sudah terjadi — untuk safety trade
let linesSeen = 0; // jumlah baris input yang sudah diproses (langkah ~ linesSeen/3)

function sma(closes: bigint[], n: number): bigint {
  const slice = closes.slice(-n);
  let sum = 0n;
  for (const c of slice) sum += c;
  return sum / BigInt(slice.length);
}

function runningLow(closes: bigint[]): bigint {
  // Recent low only (last 20 candles of this asset), NOT the all-time low:
  // after the first dip, an all-time low sits far below the price, so a
  // "bounce off the low" gate would pass during any later decline and the
  // bot would buy into a falling ratio and stop out. v2 caught this in test.
  const slice = closes.slice(-20);
  let low = slice[0];
  for (const c of slice) if (c < low) low = c;
  return low;
}

function portfolioValue(): bigint {
  let v = btc;
  for (const s of state.values()) {
    if (s.holding > 0n && s.lastPrice > 0n) {
      v += (s.holding * s.lastPrice) / SCALE;
    }
  }
  return v;
}

function altValue(): bigint {
  let v = 0n;
  for (const s of state.values()) {
    if (s.holding > 0n && s.lastPrice > 0n) {
      v += (s.holding * s.lastPrice) / SCALE;
    }
  }
  return v;
}

function openPositions(): number {
  let n = 0;
  for (const s of state.values()) if (s.holding > 0n) n++;
  return n;
}

// Fill model (mirrors the grader as documented): a buy spends S pBTC and
// receives alt at the close price minus the 0.3% fee; a sell converts alt
// back to BTC at the close price minus the 0.3% fee. Integer math, exact.
function applyBuy(asset: Asset, price: bigint, pct: number): void {
  const s = state.get(asset)!;
  const spend = (btc * BigInt(pct)) / 100n;
  if (spend <= 0n) return;
  filledTrades += 1;
  btc -= spend;
  const received = (spend * SCALE * FEE_NUM) / (price * FEE_DEN);
  s.holding += received;
  s.entry = price;
}

function applySell(asset: Asset, price: bigint, pct: number): void {
  const s = state.get(asset)!;
  const sold = (s.holding * BigInt(pct)) / 100n;
  if (sold <= 0n) return;
  filledTrades += 1;
  s.holding -= sold;
  const proceeds = (sold * price * FEE_NUM) / (SCALE * FEE_DEN);
  btc += proceeds;
  if (s.holding === 0n) {
    s.entry = null;
    s.cooldown = SELL_COOLDOWN_CANDLES;
  }
}

// One decision for one input line. Pure function of the stream so far.
function decide(asset: Asset, price: bigint): { action: string; pct?: number } {
  const s = state.get(asset)!;
  s.closes.push(price);
  linesSeen += 1;
  s.lastPrice = price;
  if (s.cooldown > 0) s.cooldown -= 1;

  // --- Drawdown brake: check on every line, before anything else. ---
  const value = portfolioValue();
  if (value > peak) peak = value;
  const drawdownBp = peak > 0n ? ((peak - value) * 10000n) / peak : 0n;
  if (!brake && drawdownBp > BRAKE_DRAWDOWN_BP) {
    brake = true;
    brakeLinesLeft = BRAKE_LINES;
  }

  if (brake) {
    brakeLinesLeft -= 1;
    if (s.holding > 0n) {
      applySell(asset, price, SELL_PCT);
      return { action: "sell", pct: SELL_PCT };
    }
    if (brakeLinesLeft <= 0 || value >= (peak * BRAKE_RECOVER_NUM) / BRAKE_RECOVER_DEN) {
      brake = false;
    }
    return { action: "hold" };
  }

  // --- Exits first: take-profit / stop-loss on this asset. ---
  if (s.holding > 0n && s.entry !== null) {
    if (price * TAKE_PROFIT_DEN >= s.entry * TAKE_PROFIT_NUM) {
      applySell(asset, price, SELL_PCT);
      return { action: "sell", pct: SELL_PCT };
    }
    if (price * STOP_LOSS_DEN <= s.entry * STOP_LOSS_NUM) {
      applySell(asset, price, SELL_PCT);
      return { action: "sell", pct: SELL_PCT };
    }
    return { action: "hold" };
  }

  // --- Entries: dip-buy with turn-up confirmation. ---
  if (s.holding === 0n && s.cooldown === 0 && s.closes.length >= MIN_CANDLES_TO_BUY) {
    const avg20 = sma(s.closes, DIP_SMA_LEN);
    const dipped = price * DIP_THRESHOLD_DEN < avg20 * DIP_THRESHOLD_NUM;
    const bounced = price * BOUNCE_DEN >= runningLow(s.closes) * BOUNCE_NUM;
    const turningUp = price > sma(s.closes, 5);
    const trendOk = bounced || turningUp;
    if (dipped && trendOk) {
      const valueNow = portfolioValue();
      const spend = (btc * BigInt(BUY_PCT)) / 100n;
      const coreSafe = btc - spend >= CORE_BTC;
      const roomForAlt =
        openPositions() < MAX_OPEN_POSITIONS &&
        altValue() * MAX_ALT_VALUE_DEN < valueNow * MAX_ALT_VALUE_NUM;
      if (coreSafe && roomForAlt && spend > 0n) {
        applyBuy(asset, price, BUY_PCT);
        return { action: "buy", pct: BUY_PCT };
      }
    }
  }

  // --- Safety trade: jamin syarat minimal 1 filled trade. ---
  // Kalau belum ada 1 fill pun sampai langkah 240 (720 baris, sisa 48
  // candle), beli 20% pada baris pertama yang asetnya di bawah SMA20-nya.
  // Bukan tuning: di data asli gate dip A 0x fire di W1 dan gate C 0x di
  // W1+W2, jadi tanpa ini entry bisa gugur walau skor kertasnya 1,000000.
  // TP/SL/brake/core normal tetap berlaku untuk posisi ini.
  if (
    filledTrades === 0 &&
    linesSeen >= 720 &&
    s.holding === 0n &&
    s.cooldown === 0 &&
    s.closes.length >= MIN_CANDLES_TO_BUY
  ) {
    const avg20Safe = sma(s.closes, DIP_SMA_LEN);
    if (price < avg20Safe) {
      const valueNow = portfolioValue();
      const spend = (btc * BigInt(BUY_PCT)) / 100n;
      const coreSafe = btc - spend >= CORE_BTC;
      const roomForAlt =
        openPositions() < MAX_OPEN_POSITIONS &&
        altValue() * MAX_ALT_VALUE_DEN < valueNow * MAX_ALT_VALUE_NUM;
      if (coreSafe && roomForAlt && spend > 0n) {
        applyBuy(asset, price, BUY_PCT);
        return { action: "buy", pct: BUY_PCT };
      }
    }
  }

  return { action: "hold" };
}

// ---------------------------------------------------------------------------
// Streaming loop: read one line, answer it, then read the next. Nothing
// except decisions goes to stdout. Malformed or unknown lines get a hold
// so the 1-input-1-output contract is never broken.
// ---------------------------------------------------------------------------
const rl = readline.createInterface({ input: process.stdin, terminal: false });

rl.on("line", (line: string) => {
  if (line.trim() === "") return; // blank line is not a candle
  let decision: { action: string; pct?: number } = { action: "hold" };
  try {
    const msg = JSON.parse(line) as {
      asset?: unknown;
      close?: unknown;
    };
    const asset = msg.asset;
    const closeRaw = msg.close;
    if (
      typeof asset === "string" &&
      (ASSETS as readonly string[]).includes(asset) &&
      typeof closeRaw === "string" &&
      /^[0-9]+$/.test(closeRaw)
    ) {
      const price = BigInt(closeRaw);
      if (price > 0n) {
        decision = decide(asset as Asset, price);
      }
    }
  } catch {
    decision = { action: "hold" };
  }
  process.stdout.write(JSON.stringify(decision) + "\n");
});
