// test-stream.mjs — test harness for the streaming BTC Ledger bot (main.ts).
// Simulates the LIVE scoring window: 288 candles of 15 minutes per asset
// (ETH, SOL, RAY), 11 Dec 2026 12:15 UTC – 14 Dec 2026 12:00 UTC, fed to the
// bot as interleaved JSON lines on stdin, exactly like the bounty protocol.
// Checks: one output per input, valid actions, pct 20-100, determinism
// (two runs byte-identical), at least 1 filled trade, and the pBTC score
// with the 0.3% fill fee. Also runs a stress stream (ratios gap -35% in one
// step) to prove the drawdown brake fires.
//
// Synthetic data only. Anchors come from Bos's own entries, NOT live prices:
//   BTC $46,100 = 7 Dec close, $42,076 = low that day, $42,800 = 8 Dec call,
//   $44,500 = Christmas base-case call. Alt/BTC ratios are invented paths
//   shaped as dip-then-recovery so the bot's gates can actually trigger.
// This harness tests the BOT, not the market. It makes no winning claim:
// the live leader is @tungnguyen84 at 1,429,528,558,583 pBTC.
//
// Run: node test-stream.mjs   (exit 0 only if every check passes)
// Writes: output/test-result.json, output/entry.txt

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "output");
const SCALE = 1_000_000_000_000n; // 1 BTC = 1e12 pBTC; 1 alt = 1e12 pAlt
const FEE_NUM = 997n; // 0.3% fill fee
const FEE_DEN = 1000n;
const START_BTC = 1_000_000_000_000n;
const T0 = Date.UTC(2026, 11, 11, 12, 15, 0); // scoring window opens
const STEPS = 288; // 72h of 15-minute candles
const ASSETS = ["ETH", "SOL", "RAY"];

// Keyframes: [step, BTC USD, ETH/BTC, SOL/BTC, RAY/BTC]. Smooth (cosine)
// interpolation between keyframes + a small deterministic sine wobble.
// The path dips from $46,100 to the $42,076 low, recovers, dips again,
// then ends higher — two dip windows per asset for the bot to trade.
const KEYFRAMES = [
  [0, 46100, 0.033, 0.00135, 0.000034],
  [95, 42076, 0.0298, 0.00122, 0.0000305],
  [190, 45500, 0.0348, 0.00144, 0.0000365],
  [235, 44000, 0.0325, 0.00133, 0.0000335],
  [287, 47200, 0.0355, 0.0015, 0.0000375],
];

function lerpKeyframes(step, col, stress = false) {
  let k = 0;
  while (k < KEYFRAMES.length - 2 && step > KEYFRAMES[k + 1][0]) k++;
  const [s0, ...v0] = KEYFRAMES[k];
  const [s1, ...v1] = KEYFRAMES[k + 1];
  const f = (step - s0) / (s1 - s0);
  const eased = (1 - Math.cos(f * Math.PI)) / 2; // cosine ease
  let v = v0[col] + (v1[col] - v0[col]) * eased;
  if (stress && col >= 1) {
    if (step >= 152) {
      // Gap crash: ratios fall 35% in one step at step 152 and stay low,
      // recovering only to -30% by the end. BTC USD is untouched.
      const rec = 0.65 + 0.05 * Math.min(1, (step - 152) / 135);
      v *= rec;
    } else if (step >= 143) {
      // Sharp V just before the gap, so the bot is GUARANTEED to be
      // holding alts when the gap hits: -2%/step for 6 steps, then a
      // +1%/step bounce. Step 149 satisfies both buy gates exactly
      // (dip: 0.89 < 0.99 x SMA5 0.906; bounce: 0.89 >= 1.005 x low 0.88).
      // Without this V the bot could be flat at the gap and the brake
      // would never be exercised — the old stress test had exactly
      // that hole (it "passed" without the brake ever firing).
      const vFactor = { 143: 0.98, 144: 0.96, 145: 0.94, 146: 0.92, 147: 0.9, 148: 0.88, 149: 0.89, 150: 0.9, 151: 0.91 }[step];
      v *= vFactor;
    }
  }
  return v;
}

// Deterministic per-candle noise, +-1% — real 15-minute alt/BTC candles
// move about this much. A hash of (step, asset), NOT Math.random: the
// stream must be identical on every run. The old smooth sine wobble
// (+-0.4%) made the dip and bounce gates almost never overlap, so the
// bot traded 0 times — a harness artifact, not a strategy result.
function noise01(step, assetIdx) {
  const x = Math.sin(step * 127.1 + assetIdx * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function wobble(step, assetIdx, stress = false) {
  // In the stress V window (steps 143-151) the noise is switched off so
  // the V-dip buy gates hold exactly as computed above.
  if (stress && step >= 143 && step <= 151) return 1;
  return 1 + (noise01(step, assetIdx) - 0.5) * 0.02;
}

// Build one stream: 288 steps x 3 assets, interleaved ETH, SOL, RAY.
// Stress variant: the pre-gap path is CALM (flat ratios, +-0.3% noise, so
// the bot cannot build up drawdown before the test) — the old stress
// stream reused the main path, whose early round trips had already cost
// 3.5% drawdown, so the V-dip alone tripped the brake at step 147 and the
// bot was flat when the gap arrived. The brake must be tested by the gap,
// not by the setup.
function buildStream(stress = false) {
  const lines = [];
  const prevClose = { ETH: 0n, SOL: 0n, RAY: 0n };
  for (let i = 0; i < STEPS; i++) {
    for (let a = 0; a < ASSETS.length; a++) {
      const asset = ASSETS[a];
      let ratio;
      if (stress && i < 143) {
        // Flat at the step-143 keyframe level, tiny noise: no dip gate can
        // fire (needs a 1% move vs the 20-average; noise is +-0.3%).
        ratio = lerpKeyframes(143, a + 1) * (1 + (noise01(i, a) - 0.5) * 0.006);
      } else {
        ratio = lerpKeyframes(i, a + 1, stress) * wobble(i, a, stress);
      }
      const close = BigInt(Math.round(ratio * 1e12));
      const open = prevClose[asset] === 0n ? close : prevClose[asset];
      const high = (close > open ? close : open) * 1001n / 1000n;
      const low = (close < open ? close : open) * 999n / 1000n;
      prevClose[asset] = close;
      lines.push(
        JSON.stringify({
          asset,
          t: T0 + i * 900000,
          open: open.toString(),
          high: high.toString(),
          low: low.toString(),
          close: close.toString(),
          volume: 0,
        }),
      );
    }
  }
  return lines;
}

function runBot(input) {
  const r = spawnSync("node", ["main.ts"], {
    cwd: HERE,
    input,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  assert.equal(r.status, 0, `bot exited ${r.status}: ${r.stderr}`);
  assert.equal(r.stderr, "", `bot wrote to stderr: ${r.stderr}`);
  return r.stdout;
}

// Simulate fills from the bot's decisions, with the same 0.3% fee model
// the bot assumes. Track portfolio value, peak, worst drawdown (exact
// BigInt fraction), final BTC and the pBTC score.
function simulate(lines, outputs) {
  let btc = START_BTC;
  const holding = { ETH: 0n, SOL: 0n, RAY: 0n };
  const lastPrice = { ETH: 0n, SOL: 0n, RAY: 0n };
  let peak = START_BTC;
  let ddNum = 0n; // worst drawdown = ddNum / ddDen
  let ddDen = 1n;
  let trades = 0;
  const tradeLog = [];
  const value = () => {
    let v = btc;
    for (const a of ASSETS) v += (holding[a] * lastPrice[a]) / SCALE;
    return v;
  };
  for (let i = 0; i < lines.length; i++) {
    const msg = JSON.parse(lines[i]);
    const price = BigInt(msg.close);
    lastPrice[msg.asset] = price;
    const out = outputs[i];
    // Drawdown (in bp) right BEFORE this line's fill, so a sell that
    // happens while dd > 500bp is provably the brake, not a stop-loss.
    const vBefore = value();
    if (vBefore > peak) peak = vBefore;
    const ddBpBefore = peak > 0n ? Number(((peak - vBefore) * 10000n) / peak) : 0;
    if (out.action === "buy") {
      const spend = (btc * BigInt(out.pct)) / 100n;
      if (spend > 0n) {
        btc -= spend;
        holding[msg.asset] += (spend * SCALE * FEE_NUM) / (price * FEE_DEN);
        trades++;
        tradeLog.push({ line: i, step: Math.floor(i / 3), asset: msg.asset, action: "buy", pct: out.pct, drawdownBp: ddBpBefore });
      }
    } else if (out.action === "sell") {
      const sold = (holding[msg.asset] * BigInt(out.pct)) / 100n;
      if (sold > 0n) {
        holding[msg.asset] -= sold;
        btc += (sold * price * FEE_NUM) / (SCALE * FEE_DEN);
        trades++;
        tradeLog.push({ line: i, step: Math.floor(i / 3), asset: msg.asset, action: "sell", pct: out.pct, drawdownBp: ddBpBefore });
      }
    }
    const v = value();
    if (v > peak) peak = v;
    const num = peak - v;
    const den = peak;
    if (num * ddDen > ddNum * den) {
      ddNum = num;
      ddDen = den;
    }
  }
  const finalBtc = value();
  const scorePbtc = (finalBtc * (ddDen - ddNum)) / ddDen; // floor
  return {
    finalBtc: finalBtc.toString(),
    finalBtcFloat: Number(finalBtc) / 1e12,
    worstDrawdown: Number(ddNum) / Number(ddDen),
    scorePbtc: scorePbtc.toString(),
    scorePbtcFloat: Number(scorePbtc) / 1e12,
    trades,
    tradeLog,
  };
}

function validateOutputs(lines, rawOutputs) {
  const outputs = rawOutputs.trim().split("\n");
  assert.equal(outputs.length, lines.length, `outputs ${outputs.length} != inputs ${lines.length}`);
  let buys = 0;
  let sells = 0;
  for (const line of outputs) {
    const o = JSON.parse(line);
    assert.ok(["hold", "buy", "sell"].includes(o.action), `bad action ${line}`);
    if (o.action === "hold") {
      assert.equal(o.pct, undefined, `hold must not carry pct: ${line}`);
    } else {
      assert.ok(Number.isInteger(o.pct) && o.pct >= 20 && o.pct <= 100, `pct out of 20-100: ${line}`);
      if (o.action === "buy") buys++;
      else sells++;
    }
  }
  return { parsed: outputs.map((l) => JSON.parse(l)), buys, sells };
}

// ---------------------------------------------------------------------------
// Main scenario
// ---------------------------------------------------------------------------
const lines = buildStream(false);
const input = lines.join("\n") + "\n";
const out1 = runBot(input);
const out2 = runBot(input);
assert.equal(out1, out2, "bot is NOT deterministic: two runs differ");
const { parsed, buys, sells } = validateOutputs(lines, out1);
const sim = simulate(lines, parsed);

// ---------------------------------------------------------------------------
// Stress scenario: ratios gap -35% at step 152, after a sharp V-dip at
// steps 143-151 that guarantees the bot holds alts into the gap. The brake
// must fire (a 100% sell while drawdown > 5%) and capital must stay > 0.85.
// ---------------------------------------------------------------------------
const stressLines = buildStream(true);
const stressInput = stressLines.join("\n") + "\n";
const stressOut = runBot(stressInput);
const sParsed = validateOutputs(stressLines, stressOut).parsed;
const sSim = simulate(stressLines, sParsed);
const gapLine = 152 * 3; // first line of step 152
// Brake proof: a 100% sell that happens while the portfolio is >5% below
// its peak can only come from the brake (take-profit/stop-loss do not
// check drawdown). A plain "a sell exists after the gap" is not proof.
const brakeSell = sSim.tradeLog.find(
  (t) => t.line >= gapLine && t.action === "sell" && t.pct === 100 && t.drawdownBp > 500,
);
// The brake must also block NEW buys for its 30-line window: with the
// gap the bot must not buy the dip while the brake is on.
const brakeWindowBuys = brakeSell
  ? sSim.tradeLog.filter(
      (t) => t.action === "buy" && t.line >= brakeSell.line && t.line < brakeSell.line + 30,
    )
  : [];

const result = {
  protocol: "stdin JSONL in, one JSON decision per line out (ETH/SOL/RAY, pct 20-100, fee 0.3%)",
  scoringWindow: "2026-12-11T12:15:00Z to 2026-12-14T12:00:00Z, 288 candles x 3 assets = 864 lines",
  deterministic: out1 === out2,
  main: {
    inputs: lines.length,
    outputs: parsed.length,
    buys,
    sells,
    holds: parsed.length - buys - sells,
    filledTrades: sim.trades,
    finalBtc: sim.finalBtcFloat,
    worstDrawdown: sim.worstDrawdown,
    scorePbtc: sim.scorePbtc,
    scoreBtc: sim.scorePbtcFloat,
    tradeLog: sim.tradeLog,
  },
  stress: {
    gapAtStep: 152,
    ratioGap: "-35% (after a sharp V-dip at steps 143-151 so the bot holds alts into the gap; pre-gap path is flat so no earlier drawdown can trip the brake first)",
    brakeSellLine: brakeSell?.line ?? null,
    brakeSellAsset: brakeSell?.asset ?? null,
    brakeSellStep: brakeSell?.step ?? null,
    brakeSellDrawdownBp: brakeSell?.drawdownBp ?? null,
    brakeWindowBuys: brakeWindowBuys.length,
    filledTrades: sSim.trades,
    finalBtc: sSim.finalBtcFloat,
    worstDrawdown: sSim.worstDrawdown,
    scorePbtc: sSim.scorePbtc,
    tradeLog: sSim.tradeLog,
  },
  liveLeaderPbtc: "1429528558583",
  note: "Synthetic data only. This score is NOT competitive with the live leader 1,429,528,558,583 pBTC — it is a survival-first baseline that proves the protocol, determinism, and brake work.",
};

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "test-result.json"), JSON.stringify(result, null, 2), "utf8");

const entry = `BTC Ledger — Conservative Dip-Buy Bot (STREAMING v2, DRAFT — NOT SUBMITTED)

Bounty: BTC Ledger: Trade 3 Assets, Keep the Most BTC — $50, fee $0.
Closes 11 Dec 2026 12:00 UTC / 19:00 WIB. Scoring 11 Dec 12:15Z – 14 Dec 12:00Z (288 x 15-min candles, ETH/SOL/RAY vs BTC). Prizes: 1st $30, 2nd $14, 3rd $6. Leader: @tungnguyen84, 1,429,528,558,583 pBTC.
Protocol: stdin JSONL candles, one JSON decision per line (hold / buy pct 20-100 / sell pct 20-100), deterministic, fill fee 0.3%, score = final BTC x (1 - worst drawdown).

Strategy: 0.20 BTC core never traded; dip-buy 20% of BTC holdings when an alt/BTC ratio is >1% below its 20-candle average and has turned up (bounced >=0.5% off its 20-candle low, or risen above its 5-candle average); max 2 open alt positions, alts under 45% of portfolio; take-profit +3%, stop-loss -4%; drawdown brake sells all alts past 5% drawdown and pauses buys for 30 lines.

Test (SYNTHETIC 288-candle stream, anchors $46,100 / $42,076 low / $42,800 — NOT live data): ${sim.trades} filled trades (${buys} buys, ${sells} sells), final ${sim.finalBtcFloat.toFixed(6)} BTC, worst drawdown ${(sim.worstDrawdown * 100).toFixed(2)}%, score ${sim.scorePbtcFloat.toFixed(6)} BTC = ${Number(sim.scorePbtc).toLocaleString("en-US")} pBTC. Deterministic: 2 runs byte-identical. Stress gap -35%: ${brakeSell ? `brake sold ${brakeSell.asset} at line ${brakeSell.line} (step ${brakeSell.step}) while drawdown was ${(brakeSell.drawdownBp / 100).toFixed(2)}%` : "BRAKE DID NOT FIRE (see test-result.json)"}, final ${sSim.finalBtcFloat.toFixed(6)} BTC (>0.85). Far below the live leader — baseline, not a winning claim.
`;
writeFileSync(join(OUT, "entry.txt"), entry, "utf8");

console.log(`inputs: ${lines.length}, outputs: ${parsed.length}`);
console.log(`buys: ${buys}, sells: ${sells}, holds: ${parsed.length - buys - sells}`);
console.log(`deterministic: ${out1 === out2}`);
console.log(`main: final ${sim.finalBtcFloat.toFixed(6)} BTC, worst drawdown ${(sim.worstDrawdown * 100).toFixed(2)}%, score ${sim.scorePbtcFloat.toFixed(6)} BTC = ${Number(sim.scorePbtc).toLocaleString("en-US")} pBTC, filled trades ${sim.trades}`);
console.log(`main trade log: ${JSON.stringify(sim.tradeLog)}`);
console.log(
  brakeSell
    ? `stress: brake sold ${brakeSell.asset} at line ${brakeSell.line} (drawdown ${(brakeSell.drawdownBp / 100).toFixed(2)}%), final ${sSim.finalBtcFloat.toFixed(6)} BTC, worst drawdown ${(sSim.worstDrawdown * 100).toFixed(2)}%, score ${Number(sSim.scorePbtc).toLocaleString("en-US")} pBTC`
    : `stress: BRAKE DID NOT FIRE, final ${sSim.finalBtcFloat.toFixed(6)} BTC, worst drawdown ${(sSim.worstDrawdown * 100).toFixed(2)}%`,
);
console.log(`stress trade log: ${JSON.stringify(sSim.tradeLog)}`);
console.log(`Wrote ${join(OUT, "test-result.json")} and ${join(OUT, "entry.txt")}`);

// ---------------------------------------------------------------------------
// Assertions — run LAST so the result files are written even on failure.
// ---------------------------------------------------------------------------
assert.equal(out1, out2, "bot is NOT deterministic: two runs differ");
assert.ok(sim.trades > 0, "bot made zero filled trades on the main stream");
assert.ok(sim.finalBtcFloat > 0 && sim.finalBtcFloat < 2, "final BTC out of sane range");
assert.ok(sim.worstDrawdown >= 0 && sim.worstDrawdown < 1, "drawdown out of range");
assert.ok(brakeSell, "stress: no 100% sell while drawdown > 5% after the -35% gap (brake did not fire)");
assert.equal(brakeWindowBuys.length, 0, "stress: bot bought during the 30-line brake window");
// Two 20% positions into a -35% gap lose ~12.6% of the portfolio, so the
// brake can only cap the loss, not undo it: final must stay above 0.85
// (the old >0.90 bar assumed v1's smaller 10% buys and is wrong for
// the protocol's 20% minimum buy size).
assert.ok(sSim.finalBtcFloat > 0.85, `stress: final BTC ${sSim.finalBtcFloat} <= 0.85`);
