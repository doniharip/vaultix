# PRD Vaultix: Escrow Freelance dengan Perlindungan Kurs

| | |
|---|---|
| Status | Tahap 1 sampai 4 selesai di blockchain lokal. Tahap 5 (persiapan deploy dan Base Sepolia) belum dikerjakan |
| Versi | 0.3 |
| Tanggal | 25 Desember 2026 |
| Prioritas | 1. Smart contract, 2. Backend, 3. Website |
| Lingkungan | Testnet, tanpa uang asli |

## 1. Ringkasan

Vaultix adalah escrow untuk freelancer Indonesia yang dibayar klien luar negeri dengan USDC. Pembayaran klien dikunci di smart contract sampai pekerjaan selesai.

Karena biaya hidup freelancer memakai rupiah, turunnya kurs USDC bisa mengurangi hasil kerjanya. Freelancer boleh membeli **opsi**, yaitu hak menukar USDC ke rupiah di kurs yang sudah dikunci. Penjual opsi menerima premi dan mengunci rupiahnya di kontrak sejak awal.

**Tujuan**
- Tidak ada pihak, termasuk admin, yang bisa mengambil dana di luar aturan kontrak.
- Freelancer terlindungi saat kurs turun dan tetap untung saat kurs naik.
- Setiap order dan opsi pasti punya jalan keluar, walaupun salah satu pihak menghilang.
- Masalah di kontrak opsi tidak pernah menahan pembayaran jasa.

**Di luar cakupan versi ini**
- Mainnet, uang asli, dan penarikan ke rekening bank
- Pembayaran bertahap (milestone)
- Satu opsi yang ditanggung beberapa penjual, dan jual beli ulang opsi
- Chat internal dan database

## 2. Keputusan

### 2.1 Sudah dibahas

| # | Keputusan |
|---|---|
| K1 | Ada tiga pengguna: klien, freelancer, dan penjual opsi. Opsi bersifat pilihan, bukan kewajiban |
| K2 | Penjual mengunci seluruh rupiah di awal, jadi tidak ada jaminan terpisah dan tidak butuh oracle |
| K3 | Jaminan freelancer dihapus, karena klien tidak menyerahkan akun |
| K4 | Lama kerja dan lama opsi adalah input terpisah. Opsi minimal berakhir 3 hari setelah tenggat |
| K5 | Tenggat hanya bisa diperpanjang sampai akhir opsi dikurangi 3 hari |
| K6 | Pekerjaan tidak dikirim atau freelancer menyerah: refund penuh tanpa arbiter |
| K7 | Arbiter hanya untuk pekerjaan yang **sudah dikirim lalu ditolak** klien |
| K8 | Refund penuh mengakhiri opsi. Rupiah kembali ke penjual dan premi tetap miliknya |
| K9 | Yang bisa ditukar hanya sebesar USDC yang benar-benar diterima freelancer dari order itu |
| K10 | Lama kerja maksimum naik dari 30 menjadi 90 hari |

### 2.2 Baru, perlu dicek

| # | Keputusan | Alasan |
|---|---|---|
| B1 | Freelancer memasang permintaan opsi beserta preminya, lalu penjual menerima | Uang penjual tidak menganggur sebelum ada pembeli, dan premi tidak perlu dihitung kontrak |
| B2 | Jika arbiter diam 7 hari, dana dibagi **50:50** | Sebelumnya kembali ke klien. Dengan aturan itu, klien bisa mendapat hasil kerja gratis hanya karena arbiter diam |
| B3 | Klien, freelancer, dan arbiter tidak boleh menjadi penjual opsi pada order yang sama | Klien yang menjadi penjual akan untung jika menahan pembayaran |
| B4 | Platform tidak mengambil fee dari premi | Menjaga versi pertama tetap sederhana |
| B5 | Nilai yang dilindungi adalah harga setelah fee | Dari order 1.000 USDC, freelancer menerima 950 USDC |

## 3. Peran

| Peran | Wewenang |
|---|---|
| Freelancer | Membuat order, mengirim pekerjaan, meminta perpanjangan, mengembalikan dana, membeli dan memakai opsi |
| Klien | Mendanai, menerima atau menolak hasil, menyetujui perpanjangan, mengambil refund, memberi rating |
| Penjual opsi | Mengunci rupiah, menerima premi, mengambil kembali rupiah yang tidak terpakai |
| Arbiter | Membagi dana order sengketa **hanya** antara freelancer dan klien |
| Owner | Mengatur fee order baru, mengganti arbiter dan treasury, menghentikan order dan opsi baru |
| Treasury | Menerima fee |
| Keeper | Bot backend yang menjalankan fungsi batas waktu, tanpa wewenang khusus |

Owner, arbiter, dan treasury dipegang penyedia website dengan tiga wallet berbeda. Untuk demo, penyedia website juga menyediakan wallet penjual opsi.

## 4. Alur utama

1. Klien dan freelancer bernegosiasi di luar Vaultix.
2. Freelancer menulis kesepakatan di website (pekerjaan, hasil, harga, lama kerja, wallet klien), lalu membuat order on-chain. Tidak ada setoran dari freelancer.
3. Klien memeriksa syarat dan menyetor USDC. Tenggat mulai berjalan.
4. **Pilihan:** freelancer memasang permintaan opsi dan menyetor premi. Penjual menerima dengan mengunci rupiah, lalu opsi aktif.
5. Freelancer mengirim pekerjaan paling lambat saat tenggat.
6. Klien punya 48 jam untuk menerima atau menolak. Jika diam, dana cair ke freelancer.
7. Freelancer menerima USDC. Selama opsi berlaku, ia boleh menukarnya di kurs opsi atau membiarkannya.
8. Penjual mengambil rupiah yang tidak dipakai setelah opsi berakhir.

| Kondisi | Hasil |
|---|---|
| Tidak dikirim sampai tenggat | Klien bisa langsung mengambil refund penuh |
| Freelancer menyerah | Freelancer mengembalikan dana, refund penuh |
| Dikirim, klien menerima atau diam 48 jam | Dana cair ke freelancer |
| Dikirim, klien menolak | Negosiasi, lalu arbiter jika buntu |

Setelah hasil ditolak, freelancer boleh merevisi di masa negosiasi. Jika klien puas, keduanya menyepakati pembagian 100% untuk freelancer.

## 5. Kontrak escrow

### 5.1 Parameter

| Parameter | Nilai | Bisa diubah? |
|---|---|---|
| Token | MockUSDC, 6 desimal | Tidak |
| Harga minimum | 1 USDC | Tidak |
| Fee platform | 5% | Ya, maksimum 10%, hanya untuk order baru |
| Lama kerja | 1 jam sampai 90 hari | Tidak |
| Masa penawaran | 48 jam | Tidak |
| Masa pemeriksaan hasil | 48 jam | Tidak |
| Masa pilihan klien setelah tenggat | 48 jam | Tidak |
| Masa negosiasi sengketa | 48 jam, 0 di blockchain lokal | Hanya saat deploy, maksimum 48 jam |
| Masa keputusan arbiter | 7 hari setelah negosiasi | Tidak |
| Masa rating susulan | 14 hari setelah order berakhir | Tidak |

### 5.2 Status

```mermaid
stateDiagram-v2
    [*] --> Created: createOrder
    Created --> Cancelled: cancelOrder
    Created --> Active: fundOrder
    Active --> Submitted: submitWork
    Active --> Completed: confirmCompletion
    Active --> Refunded: claimRefund / refundClient
    Submitted --> Completed: confirmCompletion / claimAfterReview
    Submitted --> Refunded: refundClient
    Submitted --> Disputed: rejectWork
    Disputed --> Refunded: refundClient
    Disputed --> Settled: acceptSettlement
    Disputed --> Resolved: resolveDispute / resolveByTimeout
```

### 5.3 Fungsi

Aksi masih sah tepat pada detik batas waktu (`<=`). Tahap berikutnya terbuka setelahnya (`>`).

| Fungsi | Pemanggil | Syarat | Hasil |
|---|---|---|---|
| `createOrder(client, price, duration, termsHash)` | Freelancer | Parameter valid, hash belum dipakai | Fee dikunci |
| `cancelOrder(id)` | Freelancer | `Created` | Penawaran dibatalkan |
| `fundOrder(id, termsHash)` | Klien | `Created`, belum kedaluwarsa, hash cocok | Harga masuk, tenggat dihitung |
| `requestExtension(id, newDeadline)` | Freelancer | `Active`, sampai tenggat, dalam batas opsi | Permintaan tercatat |
| `extendDeadline(id, newDeadline)` | Klien | `Active`, sampai tenggat + 48 jam, dalam batas opsi, maksimum 90 hari dari sekarang | Tenggat bertambah |
| `submitWork(id, proofHash)` | Freelancer | `Active`, sampai tenggat | Masa pemeriksaan dimulai |
| `confirmCompletion(id, stars)` | Klien | `Active` atau `Submitted` | Cair ke freelancer, rating tercatat |
| `claimAfterReview(id)` | Siapa pun | `Submitted`, setelah masa pemeriksaan | Cair ke freelancer |
| `claimRefund(id)` | Klien setelah tenggat, siapa pun setelah tenggat + 48 jam | `Active` | Refund penuh |
| `refundClient(id)` | Freelancer | `Active`, `Submitted`, atau `Disputed` | Refund penuh |
| `rejectWork(id, evidenceHash)` | Klien | `Submitted`, selama masa pemeriksaan | Sengketa dibuka |
| `proposeSettlement(id, priceToFreelancer)` | Klien atau freelancer | `Disputed` | Usulan baru menggantikan yang lama |
| `acceptSettlement(id, priceToFreelancer)` | Pihak yang tidak mengusulkan | Angka sama dengan usulan aktif | Dana dibagi |
| `resolveDispute(id, priceToFreelancer, reasonHash)` | Arbiter | Setelah negosiasi, sampai 7 hari berikutnya | Dana dibagi |
| `resolveByTimeout(id)` | Siapa pun | Setelah batas arbiter | Dana dibagi 50:50 |
| `rateOrder(id, stars)` | Klien | Order didanai dan berakhir, belum dirating, maksimum 14 hari | Rating tercatat |

`extendDeadline` tidak wajib didahului permintaan. Klien boleh memberi waktu tambahan sendiri, tetapi tetap mengikuti batas opsi supaya perlindungan freelancer tidak habis sebelum dibayar.

### 5.4 Pembagian dana

```text
fee        = priceToFreelancer * feeBps / 10_000     (0 untuk keputusan atau timeout arbiter)
freelancer = priceToFreelancer - fee
klien      = price - priceToFreelancer
```

Contoh harga 1.000 USDC:

| Kejadian | Freelancer | Klien | Platform |
|---|---:|---:|---:|
| Selesai normal atau klien diam | 950 | 0 | 50 |
| Tidak dikirim atau freelancer menyerah | 0 | 1.000 | 0 |
| Damai, 60% untuk freelancer | 570 | 400 | 30 |
| Arbiter memutuskan 60% | 600 | 400 | 0 |
| Arbiter tidak merespons | 500 | 500 | 0 |

Kontrak menyimpan jumlah akhir yang diterima freelancer supaya bisa dibaca kontrak opsi.

## 6. Kontrak opsi

### 6.1 Cara kerja

Order 1.000 USDC, kurs opsi Rp16.000, premi 20 USDC. Nilai yang dilindungi 950 USDC, jadi penjual mengunci **Rp15.200.000**.

| Kurs pasar | Pilihan terbaik freelancer | Freelancer mendapat | Penjual mendapat |
|---|---|---:|---|
| Rp15.000 | Pakai opsi | Rp15.200.000 (di pasar Rp14.250.000) | 950 USDC + premi |
| Rp17.000 | Jual di pasar | Rp16.150.000 | Rp15.200.000 kembali + premi |

Angka freelancer belum dikurangi premi. Kontrak tidak membaca kurs pasar, karena freelancer sendiri yang memutuskan.

### 6.2 Parameter

| Parameter | Nilai |
|---|---|
| Token rupiah | MockIDR, 2 desimal, 1 token = Rp1 |
| Kurs opsi | Rupiah bulat per 1 USDC, diisi freelancer |
| Premi | USDC, diisi freelancer, lebih dari 0 |
| Akhir opsi minimum | Tenggat + 3 hari (2 hari pemeriksaan + 1 hari menukar) |
| Akhir opsi maksimum | 120 hari sejak permintaan dibuat |
| Jumlah opsi | Satu opsi aktif per order, satu penjual |

### 6.3 Status dan fungsi

```mermaid
stateDiagram-v2
    [*] --> Requested: requestOption
    Requested --> Cancelled: cancelRequest
    Requested --> Active: acceptOption
    Active --> Exercised: exercise
    Active --> Released: release
```

| Fungsi | Pemanggil | Syarat | Hasil |
|---|---|---|---|
| `requestOption(orderId, strike, premium, expiry)` | Freelancer | Order `Active`, `expiry` memenuhi batas, belum ada opsi | Premi dititipkan |
| `cancelRequest(orderId)` | Freelancer | `Requested` | Premi kembali 100% |
| `acceptOption(orderId, strike, premium, expiry)` | Penjual | `Requested`, order masih `Active`, sebelum tenggat, angka cocok, `expiry` masih memenuhi batas | Rupiah dikunci, premi langsung ke penjual |
| `exercise(orderId, usdcAmount)` | Freelancer | `Active`, order berakhir, belum lewat `expiry`, jumlah tidak melebihi batas | USDC ke penjual, rupiah ke freelancer, sisa rupiah kembali ke penjual |
| `release(orderId)` | Siapa pun | Opsi lewat `expiry`, atau order berakhir tanpa USDC untuk freelancer | Semua rupiah kembali ke penjual |
| `releaseExcess(orderId)` | Siapa pun | Order berakhir dan freelancer menerima kurang dari nilai yang dilindungi | Kelebihan rupiah kembali ke penjual |
| `requestExpiry(orderId, newExpiry, extraPremium)` | Freelancer | Opsi dan order `Active` | Premi tambahan dititipkan |
| `cancelExpiry(orderId)` | Freelancer | Permintaan belum diterima | Premi tambahan kembali |
| `acceptExpiry(orderId, newExpiry, extraPremium)` | Penjual | Order `Active`, opsi belum berakhir, angka cocok | Opsi diperpanjang, premi ke penjual |

- Opsi hanya bisa dipakai satu kali, boleh sebagian. Sisanya langsung kembali ke penjual.
- Jika order berakhir sebelum permintaan diterima, freelancer mengambil preminya lewat `cancelRequest` atau `cancelExpiry`.
- Rupiah untuk freelancer dibulatkan ke bawah. Rupiah yang dikunci dibulatkan ke atas.

### 6.4 Batas penukaran

```text
batas tukar = nilai terkecil dari (USDC yang diterima freelancer, nilai yang dilindungi)
```

| Kejadian (order 1.000 USDC, kurs opsi Rp16.000) | Batas tukar | Rupiah tersedia | Langsung kembali ke penjual |
|---|---:|---:|---:|
| Selesai normal | 950 USDC | Rp15.200.000 | 0 |
| Damai 60% | 570 USDC | Rp9.120.000 | Rp6.080.000 |
| Arbiter 60% | 600 USDC | Rp9.600.000 | Rp5.600.000 |
| Refund penuh | 0 | 0 | Rp15.200.000 |

Premi tidak kembali pada semua kejadian di atas. Tanpa batas ini, freelancer yang pekerjaannya gagal bisa membeli USDC murah di pasar lalu menukarnya di kurs opsi.

### 6.5 Waktu kerja dan waktu opsi

```text
akhir opsi minimum = tenggat + 3 hari
tenggat maksimum   = akhir opsi - 3 hari
```

Contoh lama kerja 14 hari, dihitung sejak klien menyetor:

| Akhir opsi | Tenggat paling jauh | Ruang perpanjangan |
|---|---|---|
| Hari ke-17 (minimum) | Hari ke-14 | 0 hari |
| Hari ke-20 | Hari ke-17 | 3 hari |
| Hari ke-28 (disarankan) | Hari ke-25 | 11 hari |
| Tanpa opsi | Tidak dibatasi opsi | Sesuai persetujuan klien |

- Jika butuh lebih lama, opsi harus diperpanjang dulu dengan persetujuan penjual.
- Sengketa **tidak** memperpanjang opsi. Prosesnya bisa sampai 9 hari, jadi website menyarankan tambahan 14 hari dan memberi peringatan jika pilihan pengguna tidak cukup untuk sengketa.

### 6.6 Hubungan dengan escrow

- Kontrak opsi membaca status, tenggat, dan jumlah akhir dari escrow.
- Escrow membaca akhir opsi **hanya** saat perpanjangan tenggat. Pencairan, refund, dan sengketa tidak pernah memanggil kontrak opsi.
- Alamat kontrak opsi dipasang owner satu kali setelah deploy dan tidak bisa diganti.

## 7. Kewenangan owner dan keamanan

Owner bisa mengubah fee order baru, mengganti arbiter dan treasury, serta menghentikan `createOrder`, `fundOrder`, `requestOption`, dan `acceptOption`. Owner tidak bisa menarik dana, mengubah order atau opsi yang sudah dibuat, atau menghentikan jalan keluar dana.

- Solidity 0.8.x dan OpenZeppelin: `SafeERC20`, `ReentrancyGuard`, `Ownable2Step`, `Pausable`
- Status diubah sebelum token dikirim
- Semua perubahan status mengeluarkan event
- Kontak, bukti, dan teks kesepakatan tidak disimpan on-chain

**Invarian**
1. Freelancer + klien + fee = harga, untuk setiap order didanai yang sudah berakhir.
2. Rupiah ke freelancer + rupiah ke penjual = rupiah yang dikunci.
3. Saldo tiap kontrak tidak kurang dari total dana yang masih berjalan.
4. Setiap order dan opsi hanya dibayar satu kali.
5. Selama opsi `Active` dan order `Active`, akhir opsi minimal tenggat + 3 hari.
6. Setiap status yang belum final punya jalan keluar tanpa bergantung pada admin.

## 8. Backend

Blockchain tetap menjadi sumber kebenaran untuk uang dan status. Backend tidak memegang private key pengguna.

| Modul | Perubahan dari versi sekarang |
|---|---|
| Autentikasi | Tetap |
| Profil | Game diganti keahlian dan portofolio. Tambah peran penjual opsi |
| Kesepakatan | Game dan jaminan dihapus. Tambah jenis pekerjaan dan hasil yang diserahkan |
| Indexer | Membaca event dari dua kontrak |
| Keeper | `claimAfterReview`, `claimRefund`, `resolveByTimeout`, `release`, `releaseExcess` |
| Rating | Hanya untuk freelancer |
| Bukti | Hasil kerja dan alasan penolakan, hanya untuk kedua pihak dan arbiter |
| Notifikasi | Tambah permintaan opsi, opsi aktif, opsi hampir habis, dan permintaan perpanjangan |
| Kurs | Angka informasi untuk website. Diambil dari kurs harian USD. Tidak pernah dipakai kontrak |

API daftar freelancer: `GET /freelancers`. API opsi dan kurs: `GET /options` (permintaan terbuka untuk penjual), `GET /options/mine`, dan `GET /rate`. `GET /status` memberi tahu blok terakhir yang sudah disalin backend. Penjual hanya melihat nilai, kurs, premi, tenggat, dan rating freelancer, bukan isi kesepakatan.

Data disimpan di PostgreSQL. Di komputer sendiri PostgreSQL berjalan di dalam Node.js (PGlite), di testnet memakai server lewat `DATABASE_URL`. Salinan order dan opsi bisa dibaca ulang dari blockchain, sedangkan profil, perjanjian, bukti, dan ulasan hanya ada di database.

## 9. Website

Berbahasa Inggris dan mengikuti `ui.md`. Istilah yang dipakai: *freelancer*, *client*, *option seller*, *premium*, *locked rate*.

**Landing page:** hero kubus, latar belakang, solusi, dan simulasi untuk lima alur: selesai saat kurs turun, selesai saat kurs naik, perpanjangan, refund, dan sengketa.

**Demo per peran (`/demo`):** simulasi di browser tanpa wallet, backend, atau blockchain. Pengunjung memilih satu peran dan hanya mengerjakan tugas peran itu. Pihak lain berjalan otomatis, dan aturan serta angkanya sama dengan kontrak.

| Peran | Langkah |
|---|---|
| Freelancer | Buat order, bayar premi atau lewati, kirim hasil, terima uang atau sengketa, swap atau simpan USDC |
| Klien | Pilih freelancer, berikan alamat wallet, deposit, periksa hasil, terima atau sengketa |
| Penjual opsi | Siapkan rupiah, terima atau lewati permintaan, tunggu pekerjaan selesai, lihat arah kurs |
| Arbiter | Buka sengketa, baca kedua pihak, bagi dana |

**Aplikasi (`/app`):** aplikasi utuh yang memakai kontrak sungguhan. Penggunanya selalu orang yang connect MetaMask sendiri, tanpa akun contoh dan tanpa peran demo, baik di lokal maupun di testnet.

- **Jaringan:** Testnet (Base Sepolia) aktif. Mainnet terlihat tapi terkunci sampai kontraknya di-deploy.
- **MetaMask:** tautan pemasangan, pindah atau tambah jaringan otomatis, status setiap langkah, dan pesan jelas saat ditolak atau ETH kurang.
- **Pengguna baru:** panduan empat langkah, yaitu hubungkan wallet, ambil ETH uji coba, ambil token uji coba, dan isi profil.
- **Bukti:** setiap transaksi, wallet, dan kontrak ditautkan ke BaseScan.
- **Kurs pasar:** kurs harian USD dari Bank Sentral Eropa lewat Frankfurter, hanya untuk tampilan.

| Halaman `/app` | Isi |
|---|---|
| Daftar dan profil freelancer | Keahlian, rating, riwayat, kontak |
| Buat order | Kesepakatan, harga, lama kerja |
| Detail order | Status, hitung mundur, tombol sesuai peran, bagian opsi |
| Pasar opsi | Permintaan terbuka, opsi milik penjual, tombol terima dan ambil kembali |
| Akun | Profil, ambil MockUSDC dan MockIDR |
| Arbiter | Sengketa, bukti, form pembagian dana |

**Form opsi:** kurs yang dikunci, premi, dan lama opsi. Lama opsi terisi otomatis dengan nilai minimum dan tidak bisa dikurangi. Ada pilihan Minimal (+3 hari), Aman (+14 hari), dan Atur sendiri.

Peringatan yang wajib ada:
- Premi tidak kembali setelah opsi aktif, termasuk jika order di-refund.
- Batas perpanjangan tenggat dari lama opsi yang dipilih.
- Opsi bisa habis selama sengketa.
- Untuk penjual: rupiah terkunci sampai opsi berakhir, dan kerugian bisa lebih besar dari premi.

## 10. Pengujian

- Setiap transisi status, pemanggil yang ditolak, dan waktu tepat di setiap batas
- Semua angka di bagian 5.4, 6.1, 6.4, dan 6.5
- Fuzz test untuk harga, fee, kurs, dan pembagian dana, serta invariant test untuk bagian 7
- Reentrancy, dan pencairan escrow tetap berjalan saat kontrak opsi rusak
- Alur menyeluruh di Anvil: opsi dipakai, opsi tidak dipakai, tanpa opsi, perpanjangan, refund, damai, arbiter, dan timeout arbiter

Kriteria selesai: semua test lulus, branch coverage kedua kontrak minimal 95%, dan alur normal berhasil di Base Sepolia.

## 11. Tahap pengerjaan

| Tahap | Hasil |
|---|---|
| 1. Escrow | Ubah istilah, hapus jaminan, aturan refund dan sengketa baru, test |
| 2. Opsi | Kontrak opsi, MockIDR, batas perpanjangan, test |
| 3. Backend | Data contoh, dua kontrak, keeper, API opsi dan kurs |
| 4. Website | Demo, pasar opsi, landing page, dan simulasi |
| 5. Persiapan deploy | Data ke file, penyesuaian hosting, panduan, Base Sepolia |
| 6. Nanti | Milestone, opsi dengan beberapa penjual |

## 12. Risiko

| Risiko | Penanganan | Yang masih tersisa |
|---|---|---|
| Tidak ada penjual opsi | Freelancer bisa menaikkan premi atau membatalkan permintaan | Belum tentu ada yang mau. Di demo, penjual disediakan penyedia website |
| Nilai stablecoin rupiah tidak stabil | Testnet memakai token tiruan | Versi asli bergantung pada penerbit token |
| Opsi habis saat sengketa | Peringatan dan saran tambahan 14 hari | Freelancer bisa kehilangan perlindungan |
| Klien menolak hasil yang bagus | Negosiasi, bukti, arbiter | Dana tertahan sementara |
| Klien diam padahal hasil buruk | Notifikasi dan masa pemeriksaan 48 jam | Klien yang tidak aktif bisa rugi |
| Arbiter terpusat | Hanya membagi dana antar pihak, fee 0, alasan dicatat | Pengguna harus percaya pada admin |
| Rating palsu dengan dua wallet | Hanya dari order yang didanai, terkena fee | Tetap mungkin, hanya lebih mahal |

Sebelum memakai uang asli, proyek ini perlu audit kontrak dan **konsultasi hukum**, terutama soal kewajiban rupiah untuk transaksi dalam negeri, aset kripto, dan izin produk derivatif.

## 13. Persetujuan

- [ ] Alur utama dan aturan refund serta sengketa
- [ ] Aturan opsi dan batas perpanjangan
- [ ] Keputusan baru B1 sampai B5
- [ ] Urutan pengerjaan
