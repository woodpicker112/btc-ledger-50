# BTC Ledger — Strategy

Bounty: **BTC Ledger: Trade 3 Assets, Keep the Most BTC** ($50, fee $0)
Entry: `@white-knight` / GitHub `woodpicker112`
Bot: `main.ts` (Node 22+, standard library only, no dependencies, no network)

## The game

- Start: **1 BTC** of paper money (1,000,000,000,000 pBTC).
- Trade **ETH, SOL, RAY against BTC** over 72 hours: 288 fifteen-minute
  candles per asset, 11 Dec 2026 12:15 UTC – 14 Dec 2026 12:00 UTC.
- Score: **pBTC = floor(final BTC × (1 − worst drawdown))**. The drawdown
  punishes twice — once through a smaller final BTC, once through the
  (1 − drawdown) factor — so protecting the downside matters as much as
  accumulating BTC. At least 1 filled trade is required.
- Every entry is run **twice** and must give identical decisions.
  This bot is fully deterministic (see below).
- Fill fee: **0.3%** per fill. **KOREKSI 8 Des 2026 (kit resmi):**
  fill terjadi di **open candle BERIKUTNYA** dari aset itu, bukan di
  close candle yang dijawab — lihat "Koreksi mesin resmi" di bawah.

## Protocol (as published on the bounty page)

- Input: one JSON object per line on stdin, until EOF. Each line is one
  candle close for one asset:
  `{"asset":"ETH","t":<close ms epoch>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}`
  Prices are **string integers in pBTC per unit** of the asset.
  `high`/`low` are informational only; `volume` is always the string `"0"`.
- Output: exactly **one JSON decision per input line**, one per line on
  stdout, answered before the next line is read:
  `{"action":"hold"}` or `{"action":"buy","pct":N}` or
  `{"action":"sell","pct":N}`, with N an integer from 20 to 100.
- `pct` is a percent of **total holdings E** (kit resmi `ledger.ts`):
  saldo BTC + semua posisi dinilai di close terakhir, tanpa fee, per
  baris yang dijawab. Buy: spend = floor(E × pct / 100), ditolak bila
  melebihi saldo BTC dikurangi buy yang masih menunggu fill. Sell:
  jumlah = floor(E × pct / 100) dinilai di close terakhir, atau seluruh
  posisi bila itu lebih kecil. All exits in this strategy use pct 100.
- The bot only ever acts on the asset named in the line it is answering.
  It cannot buy ETH while answering a SOL candle.

## Strategy — strict dip-buy + safety trade (v4, dipilih dari data asli)

v4 = varian H dari validasi data asli 8 Des 2026 (lihat "Validasi data asli"
di bawah). Inti ketat (varian C) + safety trade + TP +3%. v3 (varian E,
TP +2%) diganti karena TP +3% menambah skor rata-rata +0,18% di validasi
awal (mesin close-fill, kini diketahui salah — lihat "Koreksi mesin resmi":
di mesin resmi keunggulannya menyusut jadi +0,07% rata-rata, menang 2
jendela, seri 4, kalah 1 (DEV)). Satu-satunya perubahan yang terbukti
membantu: relaksasi cap (varian G: 2 posisi / alt <45%) memberi NOL
tambahan di data asli dan menggandakan eksposur gap di stress test,
jadi cap tetap ketat.

1. **A 0.20 BTC core is never traded.** Buys are sized so the BTC balance
   never drops below 0.20 BTC. This bounds the worst case: even if every
   alt went to zero, 0.20 BTC plus the drawdown factor would remain.
2. **Strict dip-buy only, 20% of BTC holdings per buy** (the protocol minimum).
   An asset is bought only when its close is **more than 2% below its
   20-candle average** and it has **turned up** — either bounced at least
   **1%** off its 20-candle low, or risen above its 5-candle average.
   Why the 20-candle average: the dip must be measured against a slow
   average. Against a 5-candle average the dip and the bounce almost
   never overlap (measured: 0 of 284 candles per asset on our test
   stream), because a price 1% below its 5-average is almost always
   making a new low, while a price that has bounced is already above its
   5-average. Against the 20-average the same data gives 14–18 buy
   windows per asset: the average stays high for ~20 candles after a
   bottom, so a bounce can happen while the price is still >1% below it.
3. **At most 1 open alt position at once**, and total alt value under
   **30% of the portfolio**. No all-in, no pyramiding into the same asset
   (an asset is only bought when flat).
4. **Take profit +3%** on the alt/BTC ratio versus the entry ratio;
   **stop-loss −2.5%** versus the entry ratio. After any exit, that asset
   cannot be bought again for 3 of its own candles. (v4: TP +2% → +3% —
   satu-satunya perubahan dari v3, dan yang menambah skor: pemenang
   dibiarkan jalan sedikit lebih lama.)
5. **Drawdown brake.** If the portfolio value falls more than **3%** from
   its peak, the bot sells all alts back to BTC (100% on the next line of
   each held asset) and stops buying for **30 input lines** or until the
   portfolio recovers to ≥98% of peak, whichever comes first. The
   30-line cooldown is what releases the brake: once fully in BTC the
   portfolio value cannot recover on its own, so a pure "recover to 98%"
   rule would lock the bot out forever.
6. **Safety trade.** If no fill has happened by step 240 (720 input
   lines, 48 candles left), the bot buys 20% on the first line whose
   asset is below its 20-candle average. The bounty requires at least 1
   filled trade; on real data the dip gate fired 0 times in 2 of 3
   windows, so without this the entry can be disqualified with a paper
   score of exactly 1.000000. Normal TP/SL/brake still apply to the
   position. Measured cost on real data: ~0.65–0.79% of score in flat
   windows — cheap insurance against a zero.

## Determinism

- No randomness, no clock, no network, no environment input. Every
  decision is a pure function of the candles seen so far.
- All money math is **BigInt in pBTC** (alt holdings are tracked in
  pAlt, 1 alt = 10¹² pAlt), so there is no floating-point drift between
  runs. Two runs on the same stream are byte-identical (verified by
  `test-stream.mjs`).
- Nothing but decisions is written to stdout. Malformed lines and
  unknown assets are answered with `{"action":"hold"}` so the
  one-input-one-output contract is never broken.

## Fill model — KOREKSI 8 Des 2026 (mesin resmi dari kit, bukan asumsi)

Sumber: `sim/btc-ledger/ledger.ts` + `sim/btc-ledger/engine.ts` dari
`harness-src.tar.gz` kit resmi (sha256 terverifikasi vs `kit.json`),
di-port eksak ke `grade-official.mjs`. Yang dulu ditulis di sini
(fill di close) SALAH; yang benar:
- Order yang diputuskan di satu baris **terisi di open candle BERIKUTNYA**
  dari aset itu (langkah berikut), sebelum baris pertama langkah itu
  dikirim, sesuai urutan keputusan. Order di langkah terakhir ditolak
  (`after_end`); aset yang tak ada candle di langkah berikut ditolak
  (`no_candle`).
- Buy: spend = floor(E × pct / 100) dari total holdings E; qty =
  floor(floor(spend × 9970/10000) × 10¹² / open). Saldo BTC berkurang
  sebesar spend **saat fill**, bukan saat keputusan.
- Sell: qty dari floor(E × pct / 100) di close terakhir (atau seluruh
  posisi); proceeds = floor(value(qty, open) × 9970/10000).
- Akhir: semua posisi dijual di close terakhir dengan fee 0,3% yang
  sama, per posisi dibulatkan ke bawah → F final.
- Kurva ekuitas per LANGKAH (288 titik + F), bukan per baris; skor =
  floor(F × e_w / peak_w) dengan w langkah drawdown terburuk.
- Bot ini tetap memodelkan fill-nya sendiri di close (model internal
  di `main.ts` belum diubah) — TAPI keputusan-keputusannya sudah
  divalidasi ulang di mesin resmi: **0 rejection di 7 jendela**
  (DEV + W0–W5), karena bot ini jarang trading dan tak pernah punya
  order pending yang bertabrakan. Model yang salah tidak termanifestasi
  pada frekuensi trade v4; pada bot yang sering trading (mis. rotasi
  momentum) divergensi ini nyata — salah satu alasan rotasi ditolak
  (lihat "Koreksi mesin resmi" di bawah).

## Validasi data asli (8 Des 2026) — yang memilih v4

Sumber: Binance public data API `data-api.binance.vision/api/v3/klines`
(15m, 288 candle per jendela). `api.binance.com` menolak dari lokasi VM
ini, jadi dipakai mirror Vision-nya (harga close dicek silang vs
`api.binance.us`: sama). ETHBTC dan SOLBTC pair langsung. **RAYBTC tidak
ada pair spot-nya di Binance** (Vision dan .us sama-sama `-1121 Invalid
symbol`; Coinbase tidak punya produk RAY-BTC; Bybit diblokir geo) — jadi
RAY memakai proxy yang didokumentasikan: RAYUSDT / BTCUSDT dari endpoint
dan timestamp yang sama. Detail + file mentah: `data/SOURCES.md`,
`data/real-klines-*.json`, harness `validate-real.mjs`
(`node make-variants.mjs && node validate-real.mjs`).

Jendela (tidak tumpang tindih, 72 jam seperti scoring window live):
- W0: 23–26 Nov 2026 (rasio: ETH −0,63%, SOL +0,89%, RAY proxy +1,83%)
- W1: 26–29 Nov 2026 (rasio: ETH −0,82%, SOL +1,73%, RAY proxy −1,24%)
- W2: 30 Nov–3 Des 2026 (ETH +1,15%, SOL +0,51%, RAY proxy +3,61%)
- W3: 4 Des 12:00Z–7 Des 12:00Z (ETH +1,46%, SOL +0,80%, RAY proxy +4,21%;
  BTC/USD jatuh −7,3% di jendela ini, tapi rasio alt/BTC naik)

Varian yang diuji (semua deterministik 2x, fee 0,3%, skor pBTC):
- A = v2 dip-buy (baseline). B = trend-following saja (beli hanya di atas
  SMA20+SMA5 dan naik, tanpa dip). C = ketat (dip >2%, bounce >=1%,
  TP +2%, SL −2,5%, maks 1 posisi, alt <30%, brake 3%). D = A + safety
  trade. E = C + safety trade (ini v3). F = B + exit cepat (TP +1,5%,
  SL −2%, brake 3%) + safety trade. G = C + TP +3%, maks 2 posisi,
  alt <45% + safety trade. H = C + TP +3% saja + safety trade (ini v4).

| Varian | W0 skor / trades | W1 skor / trades | W2 skor / trades | W3 skor / trades | Menang* |
|---|---|---|---|---|---|
| A (v2) | 0,979561 / 4 | 1,000000 / 0† | 0,996060 / 1 | 0,996581 / 8 | 0 |
| B (trend) | 0,986076 / 8 | 0,987344 / 2 | **1,000582** / 6 | 0,972310 / 18 | 1 |
| C (ketat) | 1,000000 / 0† | 1,000000 / 0† | 1,000000 / 0† | 1,007768 / 6 | 0 |
| D (A+safety) | 0,979561 / 4 | 0,993516 / 1 | 0,988112 / 1 | 0,996581 / 8 | 1 |
| E (v3) | 0,999261 / 2 | 0,993516 / 1 | 0,988112 / 1 | 1,007768 / 6 | 1 |
| F (trend cepat) | 0,986065 / 18 | 0,976456 / 8 | 0,996232 / 6 | 0,965403 / 32 | 0 |
| G (C+TP3%+cap longgar) | **1,002761** / 2 | 0,993516 / 1 | 0,988112 / 1 | **1,011297** / 6 | **3** |
| H (v4: C+TP3% saja) | **1,002761** / 2 | 0,993516 / 1 | 0,988112 / 1 | **1,011297** / 6 | **3** |

\* Menang = skor terbaik di jendela itu **di antara varian yang trading
(>0 trade)**. † 0 trade = gugur dari syarat minimal 1 filled trade,
berapa pun skor kertasnya. G dan H menang bersama 3 dari 4 jendela
(W0, W1 seri, W3) — skor keduanya IDENTIK di semua jendela, jadi
relaksasi cap G (2 posisi / alt <45%) terbukti tidak memberi apa-apa:
di W0–W3 G tidak pernah memegang 2 posisi sekaligus. H dipilih sebagai
v4 karena cap ketatnya lebih aman (lihat stress test di bawah).
Rata-rata skor 4 jendela: H/G 0,998922 vs E 0,997164 vs B 0,986578 —
edge-nya kecil (+0,18% vs v3) tapi konsisten: H tidak pernah kalah
dari E di jendela mana pun.

Yang juga dipelajari dari tabel ini:
- B (trend-following) menang W2 tapi terburuk di W3 (0,972310, 18 trade,
  3 stop-loss): momentum overtrade dan kena whipsaw saat volatil.
  F (trend + exit lebih cepat) lebih buruk lagi: W3 0,965403 dengan
  32 trade, 6 stop-loss — exit cepat tidak menyelamatkan trend,
  malah menambah churn. Keduanya ditolak.
- Safety trade mengorbankan ~0,65% (W1) dan ~0,79% (W2, vs buy alami A
  di langkah 270) dari skor — tapi membeli validitas entry. Tanpa itu,
  jendela datar = gugur.
- Semua varian berkumpul di sekitar 1,0 (hold-BTC). Leader live
  1,429T tidak terjangkau oleh varian apa pun di rezim ini — klaim menang
  tetap tidak ada. Bot ini adalah entry yang valid dan tidak rugi besar,
  bukan kandidat juara.

## KOREKSI 8 Des 2026 — validasi ulang di mesin resmi + edge-hunt: tidak ada edge lain

Harness lama (`validate-real.mjs` / `test-stream.mjs`) menskor dengan
fill di close, drawdown per baris, tanpa fee penjualan penutup, dan
volume angka 0 — semuanya SALAH menurut kit resmi. Tabel di atas
("Validasi data asli") memakai harness lama dan TIDAK lagi berlaku
sebagai skor; yang berlaku adalah tabel di bawah ini, dari
`grade-official.mjs` (port eksak `ledger.ts`, BigInt, tanpa float),
7 jendela: DEV (dataset dev resmi kit, practice window 1–4 Des) +
W0–W5 (Binance; W4 20–23 Nov dan W5 17–20 Nov baru diambil untuk
edge-hunt ini).

Skor resmi (BTC) — DEV / W0 / W1 / W2 / W3 / W4 / W5 / rata-rata:
- v4 `main.ts`: 1,0002 / 1,0028 / 0,9929 / 0,9873 / 1,0115 / 0,9964 / 0,9967 / **0,9983** (trade 1, 2, 1, 1, 6, 1, 1; 0 rejection)
- v3 (varian E): 1,0027 / 0,9993 / 0,9929 / 0,9873 / 1,0074 / 0,9964 / 0,9967 / **0,9975**
- B (trend): 1,0132 / 0,9810 / 0,9860 / 0,9996 / 0,9648 / 0,9646 / 0,9975 / **0,9867**
- momentum (baseline kit): 0,6209 / 0,6214 / 0,6219 / 0,6386 / 0,5937 / 0,5943 / 0,6047 / **0,6136** (395–440 trade, DD ~21% — baseline resmi menghancurkan diri sendiri lewat fee di SEMUA jendela)
- hold BTC: 1,0000 di semua jendela (0 trade = gugur)

Edge yang dicoba dan GAGAL (kandidat kausal, deterministik, BigInt;
skrip `edge-test.mjs` + `edge-test2.mjs`, hasil di
`output/edge-official.json` dan `output/edge-official2.json`):
- C1 rotasi momentum cross-sectional (return-N tertinggi, 100%/50%,
  ambang 0/+1%, N=10/20) + shock-exit 3%: rata-rata 0,73–0,85 — rotasi
  membeli mahal menjual murah di rezim ini (24–101 trade, DD 6–18%).
- C1e rotasi z-momentum N40 (z>0,8, gap>0,5, SMA40): rata-rata 0,7854,
  menang >1% di 0/7 jendela, rugi terburuk −26% vs v4. Keluarga rotasi
  MATI sebagai edge — prinsip leader ("cross-sectional momentum") hanya
  menang lewat DP-fitting offline di practice window, bukan sebagai
  aturan kausal yang menggeneralisasi.
- C2 breakout RAY + trailing stop 3% (100%/50%): rata-rata 0,9463 / 0,9692.
- C3 beli-dini 100% aset terkuat langkah 10 + shock 4%: rata-rata 0,9811
  (DEV 1,0652 — menang besar di jendela tren — tapi kalah di semua
  jendela lain; EV negatif karena jendela tren hanya 1 dari 7).
- C4 tiket-tren dini 20% langkah 15 (ret10 > +2%) + keluar ala v4:
  rata-rata 0,9949 (−0,33% vs v4), menang >1% di 1/7 jendela (W2),
  rugi terburuk −2,86% (W3). Tiket tidak pernah terpicu di DEV
  (ret10 tren halus < +2%).

Vonis (aturan bukti: kalahkan v4 rata-rata >1% di ≥2 jendela DAN tanpa
rugi besar di jendela lain): TIDAK ADA kandidat yang lolos. `main.ts`
TETAP v4, tidak diubah. Bot ini entry valid berisiko rendah, bukan
kandidat juara — sama seperti kesimpulan sebelumnya, kini dengan
7 jendela dan mesin yang benar.

Skor identik top-6 di practice window (pertanyaan parent 8 Des 05:26 WIB):
bukan cap scoring dan bukan template momentum (baseline momentum skor
0,62). DP max-F foresight atas dataset dev PUBLIK mencapai F 1,437272
BTC dan skor 1,429190 — hanya 0,024% di bawah skor leader 1,429529
(24 round trip, mayoritas RAY, 2–19 langkah per posisi; skrip
`analyze-dev.mjs`, `hill-climb.mjs`, `beam-score.mjs`). Hill-climbing
dari jalur itu + hapus/tukar tiap round trip tidak menemukan perbaikan.
Penjelasan paling kuat: keenam entry menjalankan DP pengoptimal skor
("Minimax DP", sesuai nama entry leader) atas data practice yang publik
dan konvergen ke optimum yang sama. Skor practice TIDAK memprediksi
final — jendela final 11–14 Des belum diketahui, dan aturan yang
di-fitting ke 1–4 Des tidak mentransfer. Tidak ada struktur scoring
yang bisa dieksploitasi; yang bisa direplikasi hanya prinsipnya, dan
prinsip itu sudah diuji di atas dan gagal menggeneralisasi.

## Honest test results (synthetic data — NOT the market)

Tested with `node test-stream.mjs` (v4, setelah varian H diterapkan):
a synthetic 288-candle stream per asset (anchors $46,100 / $42,076 low /
$42,800, plus deterministic ±1% per-candle noise), scored with the 0.3% fee.

- **Main stream:** 864 inputs → 864 outputs, deterministic (2 runs
  byte-identical), 4 filled trades (2 buys, 2 sells, keduanya RAY).
  Final **0.999830 BTC**, worst drawdown **1.07%**, score **0.989135 BTC
  = 989,135,145,561 pBTC**. Sedikit lebih baik dari v3 di stream yang sama
  (final 0,996326 BTC, DD 1,07%, skor 0,985669 BTC) — TP +3% membiarkan
  sell kedua jalan lebih lama (langkah 256 vs 251) — tapi tetap sedikit
  di bawah hold-BTC 1,0 di stream sintetis ini.
- **Stress stream** (ratios gap −35% in one step while holding alts):
  ETH dibeli di V-dip langkah 149, gap langkah 152, brake menjual ETH
  saat drawdown 5,91%. Final **0.945025 BTC** (> 0.85), worst drawdown
  5,96%, skor 888,738,503,397 pBTC. Praktis sama dengan v3 (final
  0,945986 BTC, DD 5,86%) — cap 1 posisi yang dipertahankan membuat
  eksposur gap tetap satu aset. (Catatan: varian G yang sempat dicoba
  dengan cap 2 posisi jauh lebih buruk di sini — final 0,901759 BTC,
  DD 10,61% — karena gap menghantam 2 posisi sekaligus. Itulah alasan
  G ditolak dan H yang dipromosikan.)
- The live leader is **@tungnguyen84 at 1,429,528,558,583 pBTC**.
  This bot, as tested, is **far from competitive** — it is a
  protocol-correct, validity-safe baseline, not a winning claim.
  Do not mistake a passing test harness for an edge: the strategy
  needs validation on real market data (or a rethink) before anyone
  should expect it to win. Validasi data asli di atas sudah dilakukan
  — dan hasilnya: tidak ada edge yang ditemukan, hanya entry yang aman.

## What this bot does NOT do

- No leverage, no shorting, no BTC/USD view (the protocol only sends
  alt/BTC ratios — there is no BTC price feed to read).
- No prediction of direction beyond "the ratio is stretched below its
  20-candle mean and has just turned up".
- No adaptation to the scoring window's actual volatility: the
  thresholds above are fixed constants, chosen by comparing 5 variants
  across 3 real-data windows (not fitted to any single window), and the
  winning variant won by ties — the differences between variants are
  within noise. No edge is claimed.
