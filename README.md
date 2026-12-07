# btc-ledger-50 — REBUILD v4 (STREAMING, varian H)

[![BTC Ledger — make.fun](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) [![Rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/woodpicker112/btc-ledger-50/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) [![Reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/woodpicker112/btc-ledger-50/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

**Status: entry for make.fun, submitted as @white-knight. Approved by Bos 8 Des 2026 06:06 WIB. Gratis, fee $0. Valid low-risk entry, NOT a winning claim.**

- Bounty: **BTC Ledger: Trade 3 Assets, Keep the Most BTC**
- Halaman: https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4 (dibaca live 8 Des 2026 17:50 UTC)
- Hadiah total: **$50** — 3 tempat: **1st $30, 2nd $14, 3rd $6**. Fee masuk **$0**.
- Tutup: **11 Des 2026 12:00 UTC / 19:00 WIB**. Scoring: **11 Des 12:15Z – 14 Des 12:00Z** (72 jam, 288 candle 15-menit per aset).
- Leader live: **@tungnguyen84 — 1.429.528.558.583 pBTC** (~1,429 BTC). Top lama 1,209T sudah kalah.
- Catatan: house bot di tempat berbayar menahan hadiah itu (tidak dibayar).
- make.fun: @white-knight
- GitHub: woodpicker112
- Payout wallet (publik): `58vggqmB5vfMqEViwHmvN3i5XZHAWPdEsgrH3dz8Wxju`
  - Alamat publik Solana, 44 karakter base58 / 32 byte (terverifikasi). Ini BUKAN private key — jangan pernah minta/pakai private key.

## Protokol live (yang dipakai bot ini)
- Input: stdin, satu JSON per baris sampai EOF — satu candle close per aset: `{"asset":"ETH","t":<close ms epoch>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}`. Harga string integer dalam pBTC per unit. Hanya ETH, SOL, RAY yang dinilai (bukan 14 aset).
- Output: tepat satu keputusan per baris input, satu JSON per baris ke stdout: `{"action":"hold"}` / `{"action":"buy","pct":N}` / `{"action":"sell","pct":N}`, N bilangan bulat 20-100 (persen dari total holdings E: saldo BTC + semua posisi dinilai di close terakhir — lihat STRATEGY.md).
- Skor: **pBTC = final BTC × (1 − worst drawdown)**, floor ke pBTC. Start 1 BTC. Minimal 1 trade terisi. Setiap entry dijalankan 2x dan harus memberi keputusan identik (deterministik). Fee fill 0,3%.
- Deliverables submit: repo GitHub publik satu commit, transcript sesi agent yang membangunnya (wajib), STRATEGY.md di root repo. TIDAK ada nama file main.ts wajib di halaman.

## Strategi v4 — ketat + safety trade + TP +3% (penjelasan lengkap di STRATEGY.md)
Dipilih dari validasi 8 varian di 4 jendela data asli Binance (lihat bawah).
Konservatif, survival-first — skor menghukum drawdown sama kerasnya dengan menghargai akumulasi:
1. **Core 0,20 BTC tidak pernah di-trade.**
2. **Dip-buy ketat 20% dari BTC holdings** (minimum protokol) saat rasio alt/BTC >2% di bawah rata-rata 20 candle DAN sudah berbalik naik (mantul ≥1% dari low 20 candle, atau naik di atas rata-rata 5 candle). Maksimal 1 posisi alt terbuka, total alt <30% portfolio.
3. **Take profit +3%** pada rasio, **stop-loss −2,5%** dari rasio entry. Cooldown 3 candle per aset setelah exit. (v4: TP +2% → +3% — satu-satunya perubahan dari v3.)
4. **Drawdown brake 3%:** portfolio turun >3% dari peak → jual semua alt ke BTC dan berhenti beli selama 30 baris input (atau sampai pulih ke ≥98% peak). Cooldown-lah yang melepas brake, karena kalau sudah full BTC nilai portfolio tidak bisa pulih sendiri.
5. **Safety trade:** kalau belum ada 1 fill pun sampai langkah 240 (720 baris), beli 20% pada baris pertama yang asetnya di bawah SMA20-nya — syarat minimal 1 trade terpenuhi apa pun rezimnya. Biaya terukur di data asli: ~0,65–0,79% skor di jendela datar.

## Hasil validasi — DATA ASLI (8 Des 2026, `node validate-real.mjs`)
Sumber: Binance public data API `data-api.binance.vision/api/v3/klines`
(15m; `api.binance.com` diblokir dari VM ini). ETHBTC/SOLBTC pair langsung;
**RAYBTC tidak ada pair-nya di Binance** — RAY pakai proxy RAYUSDT/BTCUSDT
yang didokumentasikan (lihat `data/SOURCES.md`). 4 jendela 288 candle
(72 jam): W0 23–26 Nov, W1 26–29 Nov, W2 30 Nov–3 Des, W3 4–7 Des 12:00Z.
Rata-rata skor hold-BTC (0 trade) = 1,000000 sebagai pembanding.

| Varian | W0 | W1 | W2 | W3 | Menang* |
|---|---|---|---|---|---|
| A (v2 dip-buy) | 0,979561 / 4 | 1,000000 / 0 trade† | 0,996060 / 1 | 0,996581 / 8 | 0 |
| B (trend saja) | 0,986076 / 8 | 0,987344 / 2 | **1,000582** / 6 | 0,972310 / 18 | 1 |
| C (ketat) | 1,000000 / 0 trade† | 1,000000 / 0 trade† | 1,000000 / 0 trade† | 1,007768 / 6 | 0 |
| D (A+safety) | 0,979561 / 4 | 0,993516 / 1 | 0,988112 / 1 | 0,996581 / 8 | 1 |
| E (v3: C+safety) | 0,999261 / 2 | 0,993516 / 1 | 0,988112 / 1 | 1,007768 / 6 | 1 |
| F (trend+exit cepat) | 0,986065 / 18 | 0,976456 / 8 | 0,996232 / 6 | 0,965403 / 32 | 0 |
| G (C+TP3%+cap longgar) | **1,002761** / 2 | 0,993516 / 1 | 0,988112 / 1 | **1,011297** / 6 | **3** |
| **H (v4: C+TP3% saja) — DIPILIH** | **1,002761** / 2 | 0,993516 / 1 | 0,988112 / 1 | **1,011297** / 6 | **3** |

\* Menang = skor terbaik di antara varian yang trading (>0 trade).
† 0 trade = gugur dari syarat minimal 1 filled trade, walau skor kertas 1,000000.
H menang 3 dari 4 jendela (seri dengan G — skor IDENTIK di semua jendela,
jadi relaksasi cap G tidak memberi apa-apa) dan tidak pernah kalah dari E
di jendela mana pun. Rata-rata 4 jendela: H 0,998922 vs E 0,997164.
F ditolak: trend + exit cepat lebih buruk (W3 0,965403, 32 trade, 6 SL).
Semua varian berkumpul di sekitar 1,0; leader 1,429T tidak terjangkau di
rezim ini. Bot ini entry yang valid dan tidak rugi besar, bukan klaim menang.

## Hasil test sintetis — v4 (`node test-stream.mjs`)
Stream sintetis 288 candle per aset (jangkar $46.100 / low $42.076 / $42.800
+ noise deterministik ±1%), fee 0,3%.

**Skenario main (864 baris in → 864 out, deterministik 2x run identik):**
- 4 filled trade (2 buy, 2 sell, keduanya RAY). Final **0,999830 BTC**,
  worst drawdown **1,07%**, skor **0,989135 BTC = 989.135.145.561 pBTC**.
- Sedikit lebih baik dari v3 di stream yang sama (final 0,996326 BTC,
  skor 0,985669 BTC) — TP +3% membiarkan sell kedua jalan lebih lama —
  tapi tetap sedikit di bawah hold-BTC 1,0 di stream sintetis ini.

**Skenario stress (rasio gap −35% dalam 1 langkah saat pegang alt):**
- Brake jalan: ETH dibeli langkah 149, gap 152, brake jual saat drawdown
  5,91%. Final **0,945025 BTC** (>0,85), worst drawdown 5,96%,
  skor 888.738.503.397 pBTC (v3: final 0,945986 BTC, DD 5,86% —
  praktis sama). Varian G yang sempat dicoba (cap 2 posisi) jauh lebih
  buruk di sini (final 0,901759 BTC, DD 10,61%) — gap menghantam 2 posisi
  sekaligus. Itulah alasan G ditolak dan H dipromosikan sebagai v4.

## Yang berubah dari v1 (dan kenapa)
- **v1 adalah batch backtest, BUKAN streaming.** v1 membaca array harga dari dalam file dan menulis `output/`; protokol live minta baca stdin per baris dan jawab per baris. v1 tidak bisa di-submit apa adanya — skornya nol.
- **v1 tidak punya RAY.** v1 hanya ETH+SOL; protokol live menilai ETH, SOL, RAY.
- **v1 buy 10% per trade — tidak legal di protokol** (pct minimum 20). v2 buy 20%.
- **v1 pakai feed BTC/USD untuk gate tren — feed itu tidak ada di protokol.** Protokol hanya mengirim rasio alt/BTC. Gate tren v2 diganti ke rasio itu sendiri (mantul dari low / di atas SMA5).
- **Dua bug gate yang ketemu lewat test (dicatat di LEARNINGS-tim2.md):**
  1. Low sepanjang sejarah membuat gate bounce selalu lolos → bot beli saat harga masih jatuh (skor 0,965T). Diperbaiki: low 20 candle terakhir.
  2. Dip vs SMA5 + bounce hampir tidak pernah overlap di satu seri (0 dari 284 candle per aset) — harga 1% di bawah SMA5 hampir selalu sedang membuat low baru. Diperbaiki: dip vs SMA20 (14–18 jendela buy per aset).
- **Harness v1 juga lemah:** data terlalu halus (±0,4%) sampai bot 0 trade, dan stress test "lolos" tanpa brake pernah bekerja (bot flat saat gap). v2: noise ±1% berbasis hash (deterministik, tanpa `Math.random`), stress dibuat dengan V-dip tajam + fase pra-gap yang tenang supaya brake benar-benar diuji oleh gap.

## Pelajaran selama rebuild (juga dicatat di LEARNINGS-tim2.md)
- Verifikasi live bukan formalitas — format input/output sebenarnya bisa beda total dari tebakan draft, dan submit format yang salah skornya nol.
- Gate yang diukur pada DUA seri berbeda (v1: rasio untuk dip, BTC-USD untuk tren) tidak bisa dipindah mentah-mentah ke SATU seri — kombinasinya bisa mustahil (0 overlap) atau malah longgar ke arah yang salah.
- Test yang "lolos" tanpa pernah mengeksekusi jalur yang diklaimnya (brake tidak pernah trip) adalah test palsu — buktikan lewat kondisi yang tercatat saat kejadiannya (sell saat drawdown >5%), bukan sekadar "ada sell setelah gap".
- Jangan tuning strategi ke data sintetis sendiri — itu overfitting ke imajinasi. Angka rugi di atas dilaporkan apa adanya; perbaikan strategi harus divalidasi di data pasar asli, bukan di path buatan.

## File
- `main.ts` — bot streaming stdin/stdout (v4: varian H). Node 22+, stdlib saja (`node:readline`, `node:assert`), tanpa dependensi. Semua uang dihitung BigInt dalam pBTC (deterministik, tanpa `Date.now` / `Math.random`).
- `test-stream.mjs` — harness: bangun stream sintetis 288 candle × 3 aset, jalankan bot 2x via stdin, cek 1 output per input, pct 20-100, deterministik, ≥1 trade, hitung skor dengan fee 0,3%, plus skenario stress. Menulis `output/test-result.json` dan `output/entry.txt`. Exit non-zero kalau ada cek yang gagal.
- `fetch-real-data.mjs` — ambil klines 15m asli dari Binance Vision (ETHBTC, SOLBTC langsung; RAYUSDT+BTCUSDT untuk proxy RAY) ke `data/`, lengkap dengan `data/SOURCES.md` + `data/manifest.json`. Verifikasi: tepat 288 candle berurutan tanpa gap per file.
- `make-variants.mjs` — hasilkan 8 varian (A–H) dari `variants/main-v2.ts` yang dibekukan dengan penggantian yang diperiksa ketat; `validate-real.mjs` — jalankan tiap varian di 4 jendela data asli, skor dengan fee 0,3%, tentukan pemenang dengan aturan ≥3 dari 4 jendela (0 trade tidak bisa menang). Menulis `output/validate-real.json`.
- `variants/variant-a.ts` … `variant-h.ts` — varian yang diuji (hanya untuk validasi; yang di-submit adalah `main.ts`).
- `data/real-klines-*.json` — klines mentah Binance apa adanya (16 file: 4 simbol × 4 jendela).
- `STRATEGY.md` — penjelasan strategi (deliverable wajib untuk submit).
- `README.md` — file ini.
- `entry.txt` — isi entry singkat (fakta live + skor validasi data asli + sintetis).
- `output/test-result.json`, `output/entry.txt`, `output/validate-real.json` — hasil run terakhir.

## Cara uji
```bash
node test-stream.mjs
# inputs: 864, outputs: 864
# buys: 2, sells: 2, holds: 860
# deterministic: true
# main: final 0.999830 BTC, worst drawdown 1.07%, score 0.989135 BTC = 989,135,145,561 pBTC, filled trades 4
# stress: brake sold ETH at line 456 (drawdown 5.91%), final 0.945025 BTC, worst drawdown 5.96%, score 888,738,503,397 pBTC

node fetch-real-data.mjs   # ambil ulang klines asli (butuh internet)
node make-variants.mjs && node validate-real.mjs
# W0: H/G 1.002761 terbaik | W1: D/E/G/H seri 0.993516 | W2: B 1.000582 terbaik, H 0.988112 | W3: H/G 1.011297 terbaik
# Menang per jendela: {"A":0,"B":1,"C":0,"D":1,"E":1,"F":0,"G":3,"H":3} — Varian G menang di 3 dari 4 jendela.
```

## Submit
1. Repo GitHub publik baru (satu commit) berisi `main.ts`, `STRATEGY.md`, `README.md`, `test-stream.mjs` (+ hasil test): `woodpicker112/btc-ledger-50`.
2. Transcript sesi agent yang membangun bot ini dilampirkan sebagai bundle (wajib) — dibuat top-level agent dengan kit CLI `bundle`, karena kit rule: subagent tidak bundle/submit.
3. Status: wallet payout Bos `58vg...` di-pin lewat delegasi (8 Des 06:02 WIB, sampai 7 Mar 2027) dan login agent kit Connected sebagai @white-knight (keypair agent `H7CADfL5YrsuE3kgNV6he97dUm4XscjaXRKN7m8VJYth`).
4. Hasil validasi: bot v4 lolos protokol, tidak pernah 0 trade di 4 jendela data asli, tapi skornya berkumpul di sekitar 1,0 dan jauh dari leader 1,429T (skor terbaik di data asli 1,011297). Submit apa adanya (gratis, fee $0) atas persetujuan Bos 8 Des 06:06 WIB — sebagai entry valid berisiko rendah, BUKAN klaim juara.
5. Submit GRATIS (fee $0) — jangan bayar apa pun, tidak ada fee di bounty ini. Tanpa taruhan, tanpa izin "Bet on markets".
