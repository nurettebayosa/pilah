# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Delegated: Vite + React + TypeScript PWA, Dexie (IndexedDB) for the offline ledger, onnxruntime-web for the on-device detector, one serverless function on Vercel for the vision-LLM fallback. Chosen because it runs offline on cheap Android phones with no install and no server cost.

## Users
- Primary: the petugas (operator) of a bank sampah unit (BSU, at RT/RW or kelurahan level). Records members' deposits per waste category, weighs them, pays out, and reports to the local government. Confirmed by the user as the first-screen focus.
- Secondary: nasabah (member households) who scan items to learn which category they belong to, what they are worth, and how to prepare them.
- Evaluators: Arbiter Hacks V1 judges (Theme track "Rethinking Waste"), mostly engineers from banks, payments, databases and hardware companies.

## Product Purpose
Help a bank sampah unit receive cleaner, better-sorted deposits and keep records anyone can audit. Success: a lower contamination rate (rejected kg / deposited kg) per member over time, and records plus a 6-month report the unit can hand to its local government without paperwork.

## Positioning
Pilah pairs an on-device waste detector with a hash-chained savings ledger built for the rules Indonesian waste banks already work under (Permen LHK 14/2021: record type and volume, report every 6 months). It works fully offline on one shared phone.

## Operating Context
- Deposit day at a small post (pos RW, a garage, a school), often outdoors in daylight, a queue of residents, one phone shared by operators, hanging or platform scale, notebook ledger today.
- Prices per kg differ by unit and change often; each unit sets its own list.
- Internet is unreliable; data must survive offline and merge between phones without double counting.

## Capabilities and Constraints
- Detector: YOLO11n fine-tuned on TACO (outdoor litter photos), 13 regrouped classes. Weak on food waste and batteries (almost no TACO data): those rely on manual category plus the vision-LLM fallback.
- Ledger entries are never edited or deleted; corrections are new entries.
- Money in integer rupiah, weight in integer grams.
- Open decision: cloud sync between units and the induk (BSI) is out of scope for the hackathon; file/QR export-import merge is in scope.

## Evidence on Hand
- No real partner unit (confirmed). All sample data is demo data and must be labelled "data demo" on screen. Never present it as a real unit's records.
- Public sources: SIPSN 2024 national figures, KLHK bank sampah counts, Permen LHK 14/2021 text (research/), example prices with links (taxonomy.json).
- Model metrics come only from the held-out TACO test split; no field accuracy claims.

## Product Principles
1. Every rupiah traceable: balances are derived from the ledger, never typed in.
2. Works on the worst phone in the queue: offline, fast, readable in sunlight.
3. Teach at the moment of sorting: one clear instruction per item, not a lecture.
4. Honest numbers: show model confidence and failure modes; no invented impact.

## Accessibility & Inclusion
Operators can be older adults with low digital literacy: large tap targets (at least 48 px), plain everyday Indonesian, numbers in Indonesian format (Rp 12.500, 1,25 kg), state never by colour alone, usable one-handed and in bright daylight.
