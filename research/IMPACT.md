# Why Pilah: the evidence

Pilah has not been tested with a real bank sampah yet. This file collects what published sources say about the problems Pilah is built for, so every claim in the README, the video and the Devpost page can be traced back to a source. Quotes are kept in the original Bahasa Indonesia with an English translation. Checked 8 December 2026.

## 1. The scale

| Claim | Number | Source |
|---|---|---|
| Waste generated in Indonesia | 24.8 million tonnes a year, 65.45% (about 16.3 Mt) not handled properly | SIPSN 2025 figures, reported in Kompas Lestari, 26 Feb 2026 ([link](https://lestari.kompas.com/read/2026/02/26/150034186/perlu-strategi-terpadu-atasi-65-persen-sampah-nasional-yang-belum-terkelola)) |
| Bank sampah already running | 371 bank sampah induk and 24,893 bank sampah unit, with 892,456 active members in 447 districts (SIBSN, Feb 2025) | Metro TV, 5 Mar 2025 ([link](https://www.metrotvnews.com/read/KvJCLOgG-pemerintah-targetkan-bangun-83-451-bank-sampah-hingga-2029)) |
| Government target | 83,451 new bank sampah between 2025 and 2029 (Minister of Environment Hanif Faisol Nurofiq) | same Metro TV article |
| Many units go quiet | Jakarta: 2,287 bank sampah in 1,878 RW, only 1,435 active; the province plans to revive 852 and open 870 new ones | Kompas Lestari, 22 Mar 2025 ([link](https://lestari.kompas.com/read/2025/03/22/120400186/pemprov-jakarta-bakal-bentuk-satu-bank-sampah-di-setiap-rw-?page=all)) |

What this means for Pilah: the market is about 25,000 existing units plus tens of thousands planned, and a large share of the existing ones are inactive. The source does not say why Jakarta's units stopped, so Pilah does not claim to know.

## 2. Members do not sort

**Irmawartini, Mulyati & Pujiono (2023).** "Pengelolaan Sampah dari Hulu ke Hilir di Kota Bandung." *Jurnal Kesehatan Lingkungan Indonesia* 22(2), 229–236. [doi:10.14710/jkli.22.2.229-236](https://doi.org/10.14710/jkli.22.2.229-236). Household survey in Bandung.

> "Tahap pemilahan dan pengurangan baru 30,2 % responden yang sudah melakukan pemilahan sampah."
> *Only 30.2% of respondents sort their waste.*

> "sampah yang sudah dipilah di tingkat rumah tangga akan tercampur kembali pada proses pengumpulan."
> *Waste sorted at home gets mixed again during collection.*

**Sulistiyani (2025).** "Bank Sampah Maju Lestari Menjadi Solusi Alternatif Pemberdayaan Pengelolaan Sampah Mandiri: Studi Kasus Trah Nuryo Setiko di Kalurahan Sendangtirto, Berbah, Sleman." *Jurnal Parikesit* (UGM) 3(1), May 2025. [doi:10.22146/parikesit.v3i1.17788](https://doi.org/10.22146/parikesit.v3i1.17788).

> "Pengurus sering berhadapan dengan karakter Masyarakat yang tidak mau memilah sampah."
> *Managers often deal with residents who won't sort their waste.*

## 3. The books are kept by hand, and members cannot check them

**Yulianto, Setyawan & Suhendi (2025).** "Pendampingan Pembukuan Bank Sampah … RW 3 Kelurahan Mangunharjo, Kecamatan Tembalang, Kota Semarang." *Jurnal Abdi Insani* 12(12), 6955–6964, Dec 2025. [doi:10.29303/abdiinsani.v12i12.3302](https://doi.org/10.29303/abdiinsani.v12i12.3302). CC BY-SA.

> "Transaksi antara nasabah dan pengelola sering kali hanya dicatat secara manual tanpa format baku, dan tidak semua nasabah memiliki buku tabungan sebagai bukti transaksi."
> *Deposits are often written down by hand with no standard format, and not every member has a passbook as proof.*

> "… tidak memiliki buku induk yang memuat seluruh transaksi, dan sebagian besar nasabah tidak memiliki buku tabungan pribadi."
> *… there is no master ledger of all transactions, and most members have no passbook of their own.*

> "… dapat menurunkan kepercayaan masyarakat … belum terpenuhinya prinsip transparansi serta akuntabilitas."
> *… this can lower public trust … the principles of transparency and accountability are not yet met.*

**Lestari, Marhalim, Juhardi & Pahrizal (2026).** "Development of A Bookkeeping and Financial Reporting System for A Waste Bank." *Jurnal Media Computer Science* 5(4), 1753–1760. Case study: Bank Sampah Kelurahan Kandang Limun, Bengkulu.

> "pencatatan keuangan masih dilakukan secara manual menggunakan buku tulis karena keterbatasan anggaran serta minimnya fasilitas seperti komputer dan jaringan internet."
> *Financial records are still kept by hand in an exercise book, because of a limited budget and no computer or internet connection.*

**Rozzi et al. (2026).** "Digitalisasi Transaksi Bank Sampah Bangkit Bersama." *Jurnal Dehasen Mengabdi* 5(3), 211–220. Bengkulu.

> "proses pencarian dan rekapitulasi data membutuhkan waktu lebih lama serta memiliki risiko terjadinya kesalahan pencatatan."
> *Looking up records and adding them up takes longer and risks recording mistakes.*

## 4. What existing apps already do

| App | What it does | What it leaves out | Source |
|---|---|---|---|
| Salin (Bengkulu) | Members photograph waste to sell it; transfer to a virtual account; Android | No receipt a member can check; no report for the district office | Antara, 6 Jun 2023 |
| Apps4SWAM (ITS, Kediri) | Digital records; members see their balance online | Needs a signal (the team listed poor signal as a problem); no checkable receipt; no district report | ITS news, 14 Nov 2023 |

Not checked: Griya Luhu and Simbanksampah (pages would not load). The comparison only covers what the cited articles describe, so Pilah says "the apps we could check" rather than "no app does this".

## 5. From finding to feature

| Finding | Pilah's answer |
|---|---|
| No computer and no internet at the unit (Lestari et al. 2026); apps that need a signal struggle (Apps4SWAM) | Runs on one cheap phone. Installs as a PWA and works fully offline after the first visit. Several phones merge by swapping a backup file, no server needed. |
| Most members have no passbook; trust suffers (Yulianto et al. 2025) | Every deposit gives the member a receipt with a QR code and a WhatsApp link. Anyone can check it offline: it is signed by the unit's phone, so an edited receipt fails. |
| Records can be changed or mis-added (Rozzi et al. 2026) | Append-only ledger, hash-chained per phone and signed with a key that cannot be copied out of the browser. Fixes are new entries, never edits. The report prints each phone's key fingerprint so a rebuilt book shows. |
| Only 30.2% of households sort (Irmawartini et al. 2023); members won't sort (Sulistiyani 2025) | Each receipt compares this deposit's rejected share with the member's own last three and gives one tip for the most common reason. Camera detection helps members name what they are holding. |
| Recaps take long by hand (Rozzi et al. 2026) | The monthly and 6-month report (Permen LHK 14/2021) is built from the ledger in one tap and printed. |

## 6. Excluded on purpose

- "141 ribu ton sampah per hari" (Bisnis, 10 Jun 2026): the page returned 403, the number could not be checked. Not used.
- UPI *Tekmulogi* article: 403. Not used.
- Any claim about why Jakarta's bank sampah went inactive: no source gives reasons.
- Any figure about how much Pilah raises income or sorting rates: Pilah has no field data yet. The video and Devpost say so plainly and name the metric a pilot would track (rejected share per member, month on month).

## 7. If a unit answers

An optional message for the team to send to one or two bank sampah from a personal account is in `DM_BANK_SAMPAH.md`. Any reply is quoted only with the sender's permission, and with the unit's name only if they agree.
