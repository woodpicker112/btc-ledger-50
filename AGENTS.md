# AGENTS.md — btc-ledger-50

Entry for make.fun bounty "BTC Ledger: Trade 3 Assets, Keep the Most BTC"
($50, closes 2026-12-11T12:00:00Z). Owner: woodpicker112 / @white-knight.
Bounty page: https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4

- `main.ts` (Node 22, stdlib only) is a streaming stdin/stdout trading bot:
  one JSON candle per line in, one JSON decision per line out. Deterministic,
  no network, no clock. See STRATEGY.md for the full strategy (v4, varian H).
- `test-stream.mjs` runs the protocol test (synthetic stream + -35% gap stress).
- Submit APPROVED by Bos 8 Des 2026 06:06 WIB (submit v4 apa adanya, gratis,
  fee $0). Per the kit's own rule a subagent does NOT bundle or submit — the
  top-level agent runs the bundle (usage rows attach only after a subagent's
  run completes) and the kit CLI submit. Do NOT ask for or use any private
  key or keypair. This is a trading-bot bounty, NOT market betting — never
  place bets, never enable any "Bet on markets" permission.
- Honest status: v4 validates at 0.988–1.011 across 4 real-data windows and
  is far below the live leader (1,429,528,558,583 pBTC). Valid low-risk entry,
  NOT a winning claim. Submit only if Bos wants a valid entry in the $50 pool.
- Payout wallet 58vggqmB5vfMqEViwHmvN3i5XZHAWPdEsgrH3dz8Wxju is linked +
  primary (verified live); login agent kit Connected as @white-knight.
  Still needed for the submit: the transcript bundle of the real agent
  sessions that built this bot — made by the top-level agent with the kit
  CLI bundle command (kit rule: a subagent does not bundle or submit).
