# Pilah

**A passbook for Indonesia's bank sampah that works on one cheap phone, offline, and gives every member a receipt they can check.**

![Four phone screens from the demo: a deposit receipt with a rejected line, a sorting tip and a QR code; Scan marking two cans on the phone in 389 ms; the ledger after the tamper lab rewrote 105 records, flagged red with the phone's signature not matching; the monthly report with a 3.4% rejected share](docs/screens.webp)

<sub>Receipt · Scan, on the phone · The tamper lab caught by the signatures · Monthly report. Real screens from the demo unit.</sub>

A bank sampah (waste bank) is a neighbourhood unit where residents deposit sorted recyclables, the operator weighs them, and the value goes into the member's savings. There are about 25,000 of them, with 890,000 active members, and the government wants 83,000 more by 2029. Most keep their books by hand in an exercise book. Many members have no passbook. Most households still do not sort. Sources for all of this are in [research/IMPACT.md](research/IMPACT.md).

Pilah replaces the exercise book with:

- **A signed ledger.** Every deposit, payout and price change is an entry. The entries are hash-chained, and each one is signed by the phone that wrote it. Nothing is edited or deleted; a mistake is fixed with a new correction entry.
- **A receipt the member keeps.** After each deposit the member gets a receipt with a QR code and a WhatsApp link. Anyone can open it, offline, and see whether it is genuine.
- **A nudge to sort better.** The receipt compares this deposit's rejected share with the member's own last three, and gives one tip for the most common reason things were turned away.
- **The report the law asks for.** Permen LHK 14/2021 Pasal 15 asks every unit to report to its district at least every six months. Pilah builds the monthly and six-month report from the ledger and prints it.
- **A camera that names what you hold.** An on-device detector labels items with their bank sampah category and a preparation tip. When it is unsure, "Ask Pilah" sends one photo to a vision model.

The interface is in Bahasa Indonesia and English and switches with one tap.

**Try it:** https://pilah-iota.vercel.app (tap "Explore with demo data") · **Video (2 min):** https://youtu.be/QJsnvtYuDC8

## For judges: try it in one minute

No account, no key. Works on a phone or a laptop.

1. Open https://pilah-iota.vercel.app and tap **Explore with demo data** (a fictional unit with 24 members, marked "Demo data" on every screen).
2. Go to **Reports → Ledger & backup** and tap **1. Change one receipt**. It adds 5 kg to an old record behind the app's back. The ledger status turns red and names the record.
3. Tap **Restore the original records**, then **2. Change, then rehash all**. The hashes now look right, and the signatures still catch it.
4. Open **Reports → 6-month** for the report the regulation asks for, built from the same ledger.

What it does not catch is listed in [What this catches, and what it does not](#what-this-catches-and-what-it-does-not).

## Why it is built this way

| What the sources say | What Pilah does |
|---|---|
| Units have no computer and no internet | One phone. Installs as a PWA; works fully offline after the first visit. Several phones merge by swapping a backup file, so no server is needed. |
| Most members have no passbook, and trust suffers | A signed receipt per deposit, shareable on WhatsApp, checkable by anyone |
| Hand-written records are slow to add up and easy to get wrong | Balances are computed from entries, never typed in. Reports are one tap. |
| Most households do not sort | Per-member feedback on every receipt, plus scan-to-name |

## How the trust works

Each phone generates an ECDSA P-256 key the first time it records something. The private half is created non-extractable inside WebCrypto, so the app itself cannot read it out. The public half is written into the phone's own chain as its first entry. Every later entry is signed over its SHA-256 hash.

`verify()` checks every chain on the phone whenever the ledger changes, including after a merge:

1. each entry's hash is recomputed from its content;
2. each entry points to the previous entry's hash on the same phone;
3. each chain starts with a signing key, and every later entry carries a valid signature from that phone's current key.

A receipt carries the entry, its signature and the public key, packed and compressed into the URL fragment, so the page that checks it never sends it anywhere. On a phone that holds the ledger, the check also says whether the receipt matches the book, is missing from it, or differs from it.

### Check a receipt without Pilah

Nobody has to trust the app to know whether a receipt is genuine. `tools/verify_receipt.py` is a second, independent implementation of the same check in about 100 lines of Python (needs the `cryptography` package, never goes online):

```sh
python tools/verify_receipt.py "https://…/#/cek/<code>"
```

It recomputes the entry's hash, verifies the ECDSA signature, and prints the key fingerprint to compare with the unit's printed report. `--selftest` runs it against receipts the app itself produced (`tools/fixtures/receipts.json`, regenerated with `PILAH_FIXTURES=1 npx vitest run receipt.fixtures`), including text with non-ASCII characters, so the two implementations can't drift apart unnoticed.

### What this catches, and what it does not

| Attack | Caught? |
|---|---|
| Someone edits an old deposit in the phone's storage | Yes: the hash no longer matches |
| They also recompute every hash after the edit, for example in a backup file on a computer | Yes: the signatures no longer match, and they cannot be redone without the key inside the recording phone |
| Someone with the unlocked phone rewrites a deposit and has the phone re-sign it | Not by the ledger alone, since the phone's own key signed it. It is caught in two other places: the member's receipt still holds the original signed record, so checking it on the unit's phone shows "differs", and both versions carry the same key's signature, which proves the unit signed both; and any backup on another committee phone refuses to merge the changed record as a conflict |
| Someone rebuilds the whole book under a new key | Members' old receipts carry the old key's fingerprint, and the printed report lists each phone's key fingerprint, so the district's copy from last time will not match |
| An operator writes down the wrong weight at the scale | No. Pilah records what it is told. The receipt at least lets the member see the weight the same day. |
| A lost phone with no backup | The data is gone. Once a record has gone a week without a backup, the deposit screen asks for one; the file merges into any committee phone. |

The demo unit has a lab (Reports → Ledger & backup) that runs the first two attacks on the phone's real storage and puts the records back afterwards.

An optional operator PIN (PBKDF2-SHA256, 210,000 iterations, salted) guards payouts, corrections, prices, merges and deleting the book. It stops a member or a passer-by from using an unlocked phone. It does not stop someone with developer tools on that phone; that case is covered by members' receipts and other phones' backups, as above.

### Tested

- Unit tests for the ledger, merge, receipts, nudges, reports, formatting and the detector's post-processing.
- Property tests (fast-check): any order of backups, stale or repeated, across 2–3 phones, always converges to the same book, counts every deposit once, and still verifies.
- A forgery test: rebuilding the chain's hashes after an edit is caught by the signatures.
- A fork test: a phone restored from an old copy that records again cannot slip its forked chain into another book; the merge holds it back whole, in one transaction.
- Accessibility: axe-core reports no violations on any screen, at phone and desktop sizes.
- Lighthouse on the live site, mobile profile (throttled 4G, slowed CPU): Performance 96, Accessibility 100, Best Practices 100, SEO 100; first paint 1.7 s, layout shift 0.03.
- Performance: verifying 10,000 entries takes about 1.7 s cold and 0.7 s warm on a laptop CPU (`PERF=1 npx vitest run perf`).

## Putting it in a real unit

What a waste bank needs to start, and what it costs:

- **A phone it already has.** Any Android phone with Chrome; no install from a store. The operator opens the link once with signal, taps "Add to home screen", types the unit's name and its buying prices, and sets a PIN. From then on it works without internet.
- **No server to run, no monthly bill.** Pilah is static files. The book lives on the phone; nothing is uploaded. Hosting it costs nothing on a free static host, and a unit, a district office or an NGO can host its own copy from this repository. The one server part, "Ask Pilah", is optional: without a key it simply says it is off, and with one it is limited to 6 photos a minute per address.
- **Data the unit owns.** Backups are ordinary files the unit saves and can send to itself or to another committee member on WhatsApp. Pilah reminds the operator when a week has passed without one. Merging a backup into another phone never counts anything twice.
- **Mobile data only for the camera.** The app itself is about 0.6 MB. The camera's runtime and model (about 10 MB) download only if someone opens Scan, once.
- **Fits the reporting units already owe.** The six-month report follows Permen LHK 14/2021, Pasal 15, so the paperwork the district asks for comes out of the same book.

A pilot would take one or two units for three months and track one number: each member's rejected share, month on month. The limits are listed honestly in [What this catches, and what it does not](#what-this-catches-and-what-it-does-not) and on the app's "How Pilah works" page.

## The detector

YOLO11n fine-tuned on [TACO](http://tacodataset.org) (annotations CC BY 4.0), with TACO's categories regrouped into 13 bank sampah classes. It runs in the browser with onnxruntime-web. The runtime and the model are cached the first time Scan is opened, not up front, so a unit on a data plan only downloads them if it uses the camera.

Measured on the held-out test split (150 photos never used for training or for picking the checkpoint) by `python tools/evaluate.py v1 512 int8`, which also writes the model card the app shows on "How Pilah works":

| Input | mAP@50 on validation (picks the size) | mAP@50 on test, float | mAP@50 on test, int8 | int8 time per frame, one laptop core |
|---|---|---|---|---|
| 416 px | 26.2% | 20.0% | 19.4% | 81 ms |
| **512 px (shipped)** | 28.8% | 23.9% | **23.8%** | **106 ms** |
| 640 px | 29.1% | 25.7% | 27.0% | 181 ms |

The int8 file is 4.4 MB (3.6 MB over the wire); the float one is 10.6 MB.

The model was trained at 640 px. The input size is picked on the validation split, like the checkpoint: 512 px scores within 0.3 points of 640 there at 1.3 times the time of 416 instead of 2.2, so the app uses 512; on a cheap phone the wait matters. int8 cost nothing measurable here (within the noise of 150 photos) and saves 6 MB of a prepaid data plan. In the browser, with the page cross-origin isolated so the runtime can use several cores, a frame takes about 160 ms on a laptop. WebGPU is not always the faster engine: on a Motorola Edge 60 Fusion the int8 model took 1.8 s a frame on WebGPU, because some of its quantized operators are not supported there and run on the CPU, so every frame crosses between the two. On a laptop it was 1,255 ms on WebGPU against 167 ms on the CPU. So on a device that offers WebGPU, Pilah times both engines once on first load, keeps the faster one and remembers the choice for that model build. You don't have to take any of this on trust: "How Pilah works" → **Measure speed** runs the shipped model 15 times on whatever device opens it and reports the median, the engine (WebGPU, or the CPU and its thread count) and the device.

These numbers are for the checkpoint after epoch 45 of 60, the best on the validation split (mAP@50 28.9% at 640 px); training ran to 60 epochs and later ones did not beat it. Picking checkpoints or input sizes on test scores would leak the test set into the choice, so the validation split decides both and the test split is only reported. Cans (57% AP) and plastic bottles (46%), the two classes a waste bank sees most, work best.

<details><summary>AP@50 per class (from the shipped model card, app/public/models/pilah-yolo11n.json)</summary>

| Class | AP@50 | Test boxes |
|---|---|---|
| Can / metal | 57.4% | 33 |
| Plastic bottle | 46.1% | 27 |
| Drink carton (milk/juice) | 31.6% | 9 |
| Plastic bag / film | 30.2% | 40 |
| Glass | 27.9% | 14 |
| Paper cup / tissue | 19.6% | 11 |
| Plastic cup | 19.5% | 15 |
| Styrofoam | 19.3% | 8 |
| Plastic cap | 17.7% | 29 |
| Sachet / multilayer pack | 14.9% | 27 |
| Other plastic (tubs, straws, cutlery) | 11.9% | 58 |
| Paper / cardboard | 11.4% | 27 |
| Cigarette butt | 2.5% | 70 |

</details>

Known gaps: TACO is mostly outdoor litter and has almost no food waste or batteries, so organic and hazardous items rely on the operator's choice and on "Ask Pilah".

## Run it

```sh
cd app
npm install
npm run dev          # http://localhost:5173
npx vitest run       # tests
npm run build        # production build with the service worker
```

"Ask Pilah" needs `GEMINI_API_KEY` set for the `api/ask` serverless function. Everything else runs without any key or server.

To rebuild the dataset and train the detector: `tools/fetch_taco.py`, then `tools/taco_to_yolo.py`, then `tools/train.py`.

## Built with

Vite, React, TypeScript, Dexie (IndexedDB), WebCrypto, onnxruntime-web, Ultralytics YOLO11, vite-plugin-pwa, fast-check, Vitest.

## Licence

AGPL-3.0, because the detector is trained with Ultralytics YOLO11. TACO annotations are CC BY 4.0.
