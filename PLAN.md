# Pilah: plan (Arbiter Hacks V1, Theme track "Rethinking Waste")

Deadline: 21 Dec 2026, 12:00 WIB. Internal freeze: 19 Dec (2 days for video, write-up, fixes).
Rubric (Theme): impact 35, technical execution 25, feasibility 20, presentation 20. Judge notes: research/JUDGES.md.

## Problem (numbers must stay sourced)
- Indonesia generated about 33.8 million tonnes of waste in 2024 (SIPSN, as reported by Databoks); food waste about 39%, plastic about 19.6%.
- About 17,000 bank sampah units in 2023 (KLHK, Rakornas Bank Sampah 2024); government target 83,451 by 2029.
- Permen LHK 14/2021 requires each unit to record waste type and volume (Pasal 12) and to report to its local government at least every 6 months (Pasal 15). Most units do this on paper.
- What breaks recycling value at a unit: unsorted or dirty deposits (contamination) and records nobody can audit.

## Product
Pilah is an offline-first web app (PWA) for a bank sampah unit and its members.
1. Scan (member or operator): camera, on-device detector, each item labelled in Bahasa with its bank sampah category, price per kg from the unit's own price list, and one preparation tip (rinse, remove cap, flatten). Residu and B3 items are flagged "jangan disetor". Low confidence: "Tanya Pilah" sends the photo to a vision LLM through a rate-limited endpoint.
2. Setoran (operator): pick member, weigh per category, photo of the deposit, Pilah flags contaminants, operator confirms rejected kg, payout from the price list, receipt to share on WhatsApp.
3. Buku tabungan: append-only, hash-chained ledger. Balance is derived from entries, never edited. Tamper check verifies the chain.
4. Laporan: monthly dashboard and a 6-month report for the local government (Pasal 15), print to PDF and CSV.
5. Impact metric: contamination rate = rejected kg / deposited kg, per member and per month, plus kg diverted per category.

## Model
- Detector: YOLO11n fine-tuned on TACO (1,500 images, annotations CC BY 4.0) with classes regrouped into a bank sampah taxonomy. Exported to ONNX, run in the browser with onnxruntime-web (WebGPU, WASM fallback).
- Report per-class AP on a held-out split, model size, and latency on a low-end phone. Show failure cases.
- Gaps stated honestly: TACO is outdoor litter, has almost no food waste or batteries. Organic and B3 rely on manual category plus "Tanya Pilah".

## Stack
Vite, React, TypeScript, Dexie (IndexedDB), onnxruntime-web, Workbox PWA. One serverless function for "Tanya Pilah" (Gemini, key server-side). Deploy on Vercel. License AGPL-3.0 (Ultralytics).

## Ledger design
- Entry: {id (uuid v7), unit_id, device_id, seq, ts, type, payload, prev_hash, hash}; hash = SHA-256(canonical JSON without hash).
- Types: member_add, price_set, deposit, reject, withdraw, correction (corrections reference the entry they fix; nothing is deleted).
- Merge of two devices' logs: union by id (idempotent), order by (ts, device_id, seq); each device chain verified on its own.

## Timeline
- 8 Dec: research, plan, data download, scaffold.
- 9 Dec: train v1 (after YouTube renders finish), ledger core + tests.
- 10 Dec: scan screen with live detector, taxonomy, price list.
- 11 Dec: setoran flow, receipts, contamination check.
- 12 Dec: reports (monthly, 6-month Pasal 15), dashboard.
- 13 Dec: Tanya Pilah endpoint, PWA offline, deploy.
- 14 to 16 Dec: train v2 (augmentations), polish UI on phones, eval page, README.
- 17 to 18 Dec: audit vs rubric, fix, demo data labelled as demo.
- 19 Dec: demo video with narration (ask user before rendering), Devpost write-up, theme paragraph.
- 20 Dec: buffer. Submit by 20 Dec night.
