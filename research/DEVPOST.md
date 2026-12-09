# Devpost write-up (draft)

Fill-ins marked `{…}` come from `app/public/models/pilah-yolo11n.json` and the deployed URL. Every number here is in research/IMPACT.md or measured in the repo. Written in first person; switch to "we" if the team grows.

**Tagline (≤ 200 chars):** A passbook for Indonesia's waste banks that runs on one cheap phone, offline, and gives every member a signed receipt they can check themselves.

---

## Inspiration

Indonesia produces 24.8 million tonnes of waste a year and 65% of it is not handled properly. One of the few things that works at street level is the *bank sampah*: a neighbourhood waste bank where residents bring sorted recyclables, an operator weighs them, and the value goes into the resident's savings. There are about 25,000 of them, with 890,000 active members, and the government wants 83,000 more by 2029. Many go quiet: of Jakarta's 2,287 units, only 1,435 are active.

Reading field reports from units in Semarang and Bengkulu, the same two problems kept coming up. The books are kept by hand in an exercise book, because there is no computer and no internet, and most members have no passbook, so they have to take the totals on trust. And most households still don't sort: one Bandung survey found only 30.2% do. A unit that can't show members where their money went, and can't tell them what went wrong with a deposit, struggles to keep them.

## What it does

Pilah replaces the exercise book with a phone. The number it is built to move is the share of each deposit that has to be turned away because it wasn't sorted: every receipt shows it to the member, and every monthly report shows it for the whole unit.

- **Deposit.** The operator picks the member, types the weight per category and anything that was turned away and why. Pilah prices it from the unit's own price list.
- **Receipt.** The member gets a numbered receipt with a QR code and a WhatsApp link. Anyone can open it, offline, and see whether it is genuine. On the unit's phone it also says whether the book still matches it.
- **Nudge.** Each receipt compares this deposit's rejected share with the member's own last three, and gives one tip for the most common reason things were turned away.
- **Scan.** The camera labels items with their category and a preparation tip, on the device. When it's unsure, "Ask Pilah" sends one photo to a vision model.
- **Report.** The monthly dashboard and the six-month report the regulation asks for (Permen LHK 14/2021, Pasal 15) come straight from the ledger, ready to print.
- **Several phones, no server.** Committee members can each record on their own phone and merge by swapping a backup file. Merging the same file twice never counts anything twice.

It works fully offline after the first visit, in Bahasa Indonesia and English. A unit needs nothing it doesn't already have: an Android phone with Chrome, the link, and its buying prices. There is no server to run and no monthly bill; the book stays on the phone, and backups are files the unit keeps.

## How I built it

**The ledger is built like a bank's.** Every deposit, payout, price change and correction is an append-only entry with integer grams and rupiah. Balances are always computed from entries, never stored. Each phone keeps its own hash chain (SHA-256 over canonical JSON, linked to the previous entry), and each phone signs every entry with an ECDSA P-256 key created non-extractable in WebCrypto. A merge is a union by entry id in a deterministic order; the same id with a different hash is a conflict and is never overwritten. So is a different entry in a slot the book already holds (same phone, same sequence number), which is what a phone restored from an old copy and then used again produces: that fork, and everything after it on that phone, is held back as a conflict. The merge runs in one storage transaction, so it lands whole or not at all.

**Receipts are self-verifying.** A receipt packs the entry, its signature and the public key, deflates them and puts them in the URL fragment, so verifying it needs no server and sends nothing anywhere. A member's receipt can't be quietly changed later, because the unit can't re-sign a past record without the change showing up against the copy the member holds.

**Checkable without the app.** `tools/verify_receipt.py` re-implements the receipt check in about 100 lines of Python, and a self-test runs it against receipts the app produced, so judges, members or a district office can verify a receipt without trusting Pilah's own code.

**Tested like money.** Property tests (fast-check) throw random activity on 2–3 phones and random orders of stale, fresh and repeated backups at the merge, and check that every phone ends with the same book, every deposit counted once, and every chain still verifying. A forgery test rebuilds the hashes after an edit and checks that the signatures catch it. Verifying 10,000 entries takes about 1.7 s cold and 0.7 s warm on a laptop CPU.

**The detector runs on the phone.** YOLO11n fine-tuned on TACO (annotations CC BY 4.0), with TACO's 60 categories regrouped into 13 classes a waste bank actually prices. It's exported to ONNX, quantized to int8 and run in the browser with onnxruntime-web. Every choice was measured on the held-out test split (150 photos the model never saw): a 640-pixel input finds 1.4 points more than 416 (mAP@50 19.4% against 18.0%, int8) at 2.3 times the time per frame (180 ms against 77 ms on one laptop core), so the app uses 416; int8 cut the file from 10.6 MB to 4.4 MB at no measurable cost, which matters on a prepaid data plan. The checkpoint is chosen on the validation split, never on test scores. Serving the app cross-origin isolated lets the runtime use several CPU cores: about 130 ms per photo in the app on my laptop, online or offline. Getting threads to work offline took two fixes: serving the runtime unbundled (bundled, its worker threads crash on `document`) and handing the workers their script as a blob, because their own request bypasses the offline cache. The scores are modest, and the app says so: its "How Pilah works" page shows the AP for each class and what each one is most often mistaken for. Cans (48% AP) and plastic bottles (43%) work best; cigarette butts are tiny and almost never found. That is why the camera only suggests, the operator still decides and weighs, and "Ask Pilah" is one tap away. WebGPU turned out not to be the faster engine: on a Motorola Edge 60 Fusion the int8 model took 1.8 s a frame on WebGPU, because some quantized operators fall back to the CPU and every frame crosses between the two. So Pilah times both engines once per device on first load and keeps the faster one. On a phone: {PHONE_MS} ms per frame on {PHONE}. Judges can check this on their own phone: "How Pilah works" → Measure speed runs the shipped model 15 times on the device and reports the median.

**Offline first.** A PWA with a precached 580 KB shell. The detector runtime (6 MB over the wire) and the model (3.6 MB) are downloaded and cached only the first time Scan is opened, so a unit on a prepaid data plan pays for them only if it uses the camera. The app asks the browser to keep its storage, and reminds the unit to save a backup once a record has gone a week without one.

Stack: Vite, React, TypeScript, Dexie (IndexedDB), WebCrypto, onnxruntime-web, Ultralytics YOLO11, Vitest, fast-check, one Vercel function for "Ask Pilah".

## Challenges I ran into

- **What a signature can and can't prove.** My first threat model claimed more than it should. A hash chain alone can be rebuilt by anyone who can edit the storage; signatures fix that for anyone without the phone. But someone holding the unlocked phone can make it sign a rewrite. The honest answer is that the member's receipt and the other committee phones' backups are what catch that case, and the README says so.
- **Making verification fast enough for a cheap phone.** The first version was O(n²) and checked signatures one by one. Grouping by phone in one pass, hashing and verifying in parallel, and remembering signatures already checked brought a full re-check of 10,000 entries under two seconds.
- **A QR code a cheap camera can read.** The first receipt payload was too dense. Dropping the hash (it is recomputed from the content) and compressing got it under 950 characters at error-correction level L.
- **TACO is outdoor litter.** It has almost no food waste or batteries, and cigarette butts are tiny. Those classes score low, and the app says so instead of hiding it; organic and hazardous items rely on the operator and on "Ask Pilah".

## Accomplishments that I'm proud of

- A tamper lab in the demo that edits the phone's real storage, then rebuilds every hash, and shows exactly which layer catches each attack.
- Receipts that anyone can verify with no account, no server and no internet.
- The six-month report the regulation already asks for, generated from data that can't be quietly changed.

## What I learned

That the hard part of a ledger isn't the hashing, it's being precise about who could have changed what. And that for a unit with no computer, "works offline on a phone" is a requirement, not a feature.

## What's next for Pilah

- A pilot with one or two units, tracking one number: each member's rejected share, month on month.
- Training the detector on photos from real waste-bank deposits, which look nothing like roadside litter.
- An export for the bank sampah induk (the district-level bank) so units can hand over their reports without retyping.

## Built with

`react` `typescript` `vite` `indexeddb` `dexie` `webcrypto` `ecdsa` `onnxruntime-web` `yolo` `ultralytics` `pwa` `workbox` `vitest` `fast-check` `vercel` `gemini`

## Try it

- App: https://pilah-iota.vercel.app. Tap "Explore with demo data", then Reports → Ledger & backup for the tamper lab, and "How Pilah works" → Measure speed to time the detector on your own phone.
- Video: https://youtu.be/A7gWgoIZYCA
- Code: https://github.com/nurettebayosa/pilah
- Sources: research/IMPACT.md
