---
version: 1
slug: "app-src"
primary_target: "app/src"
related_targets: []
---

# Surface: Pilah operator app (app/src)

Mode: Operate. Audience: petugas bank sampah (first), nasabah (scan). Task: record a deposit in under a minute, show a verifiable receipt, produce the 6-month report. Constraints: offline, cheap Android, outdoor daylight, older users, Bahasa Indonesia, demo data labelled "Data demo".
User left the choice to Claude ("terserah kamu, kritisi dirimu sendiri"); the rolled direction was kept after self-critique.

## Direction contract
THESIS: Every deposit becomes one numbered nota: a red serial number (the ledger sequence) and a printed 8-character hash make each rupiah traceable. Refuses the category default of a white-and-leaf-green eco dashboard with recycling icons.
OWN-WORLD: Carbon-copy receipt book. Ground: white ply paper; each work area takes one ply tint at full width in its header band (Setor white, Nasabah pink ply, Laporan yellow ply, Scan stays camera-dark). Carbon blue is the ink for primary actions, links, rules and focus; numerator red appears only on serial numbers and on destructive confirmations. Flat colour, 1 px carbon rules, no texture, no gradient, no shadow beyond one elevation step for sheets. Type: the platform sans (Roboto on Android, system-ui elsewhere) with tabular figures everywhere money or weight appears; serial numbers in a monospace numerator face. The only ornament is the perforation: a dashed rule with punched notches at the edge of a nota.
STORY: The operator picks a member, enters kilograms per category, sees the rupiah total update, saves; the nota appears with its serial number and hash and can be shared to WhatsApp. Buku tabungan lists every nota and shows the chain as verified. Laporan shows monthly contamination and prints the 6-month report.
FIRST VIEWPORT: Phone 390x844: top bar with unit name, "Data demo" chip and chain status ("Buku utuh" with check icon, or "Ada yang berubah" in red). Body is Setor: member search field; weigh rows per category (label, Rp/kg, kg input with large minus/plus); a reject row for residu/B3; sticky footer with total Rp and the primary "Simpan setoran" button in carbon blue. Bottom navigation: Setor, Scan, Nasabah, Laporan. Tablet/desktop: left rail navigation, Setor form left, the latest nota and today's queue right.
FORM: Nota Rangkap (Indonesian carbon-copy receipt book), position 4 of 7 on the ordered list; seed:2b1371977f358dd8. Signature interaction: on save, the new nota slides up from the footer and tears along its perforation into the buku tabungan list, its red serial number ticking to the new value; reduced motion swaps it for a fade.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Raises kept from declined challengers
- From the dark developer console: corrections and withdrawals sit apart from Simpan and need a confirm step.
- From the tabbed manual: one full ply tint per work area so the operator always knows where they are.
- From the zoo guide map: flat colour only, readable in sunlight.
- From the split-flap board: the nota history stays a semantic, sortable, filterable table under any motion.
- From the character catalog: every waste category keeps fixed furniture: name, Rp/kg, one preparation tip.
