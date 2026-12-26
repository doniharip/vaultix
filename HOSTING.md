# Panduan hosting Vaultix

| Bagian | Tempat | Biaya |
|---|---|---|
| Database PostgreSQL | [Neon](https://neon.com) | Gratis |
| Backend, indexer dan keeper | [Render](https://render.com) | Gratis, tidur setelah 15 menit tanpa pengunjung |
| Website | [Vercel](https://vercel.com) | Gratis |

Kontraknya sudah ada di Base Sepolia dan alamatnya sudah tersimpan di kode, jadi tidak perlu diisi.

**Jangan pernah menaruh connection string database atau private key di chat, GitHub, atau screenshot.** Isi hanya di halaman pengaturan Render.

Kerjakan berurutan, karena tiap langkah memakai hasil langkah sebelumnya.

## 1. Database di Neon

1. Daftar, lalu buat project baru bernama `vaultix`.
2. Pilih region **Singapore**, sama dengan backend.
3. Klik **Connect**, lalu salin connection string. Awalannya `postgresql://`.

Tabel dibuat sendiri oleh backend saat pertama kali menyala.

## 2. Backend di Render

1. Daftar dengan akun GitHub, lalu izinkan Render membaca repo `vaultix`.
2. Pilih **New**, **Blueprint**, lalu repo `vaultix`. Render membaca `render.yaml` dari repo.
3. Isi nilai yang diminta:

| Nama | Isi |
|---|---|
| `DATABASE_URL` | Connection string dari Neon |
| `WEB_ORIGIN` | `http://localhost:3000` untuk sementara, diganti di langkah 4 |
| `KEEPER_PRIVATE_KEY` | Private key wallet keeper. Boleh dikosongkan dulu, lihat langkah 5 |

4. Tunggu sampai statusnya **Live**, lalu salin alamatnya, misalnya `https://vaultix-backend.onrender.com`.
5. Buka alamat itu ditambah `/status`. Kalau muncul `{"block":...}`, backend dan database sudah tersambung. Angkanya `-1` hanya di awal, sebelum blok pertama selesai disalin.

## 3. Website di Vercel

1. Daftar dengan akun GitHub, pilih **Add New**, **Project**, lalu import repo `vaultix`.
2. Ubah **Root Directory** menjadi `application/web`.
3. Di **Environment Variables**, tambahkan `BACKEND_URL` berisi alamat Render dari langkah 2.
4. Klik **Deploy**, lalu salin alamat website, misalnya `https://vaultix.vercel.app`.

`BACKEND_URL` dibaca saat build. Kalau nilainya diganti, lakukan **Redeploy**.

## 4. Hubungkan website ke backend

1. Di Render, buka `vaultix-backend`, lalu **Environment**.
2. Ganti `WEB_ORIGIN` dengan alamat website dari langkah 3, lalu simpan. Backend menyala ulang sendiri.

Login hanya bisa dari alamat yang persis sama dengan `WEB_ORIGIN`. Alamat preview Vercel, yang berbeda di setiap deploy, tidak bisa dipakai untuk login.

## 5. Keeper

Keeper menjalankan batas waktu, misalnya membayar freelancer saat klien diam 48 jam. Tanpa keeper, tombolnya tetap ada di halaman order.

1. Kirim sekitar 0,001 ETH **Base Sepolia** ke wallet keeper.
2. Isi `KEEPER_PRIVATE_KEY` di Render. Pakai wallet khusus testnet, jangan wallet yang menyimpan aset asli.

## 6. Periksa hasilnya

- [ ] Homepage menampilkan **Check the contracts** dengan empat alamat
- [ ] `/app` memuat kurs dan tombol **Connect wallet**
- [ ] Login dengan MetaMask berhasil
- [ ] Profil yang disimpan masih ada setelah halaman dimuat ulang
- [ ] Satu order baru bisa dibuat dan didanai

## Yang perlu diketahui

- **Backend gratis tidur.** Setelah 15 menit sepi, pengunjung pertama menunggu sekitar satu menit. Homepage tetap langsung terbuka, dan `/app` menampilkan pemberitahuan.
- **Keeper ikut tidur.** `application/web/vercel.json` meminta Vercel membangunkan backend sekali sehari, jadi pembayaran otomatis bisa terlambat sampai sekitar sehari. Dana tetap aman di kontrak.
- **Jangan pasang layanan yang membuat backend terus menyala** selama memakai Neon gratis. Backend membaca database setiap 2 detik, jadi database ikut menyala dan jatah 100 CU-jam per bulan habis sebelum akhir bulan.
- **Data di komputer sendiri tidak ikut pindah.** Profil, isi kesepakatan, dan bukti dari `npm run dev:testnet` ada di `application/.data-testnet`. Order lama tetap ada di blockchain, tapi halamannya tidak bisa dibuka di website yang baru karena isi kesepakatannya tidak ada di sana.

## Jika ada masalah

| Gejala | Penyebab |
|---|---|
| Deploy Vercel gagal dengan `BACKEND_URL is required on Vercel` | Langkah 3 nomor 3 belum diisi |
| `Requests from this origin are not allowed` saat login | `WEB_ORIGIN` tidak sama dengan alamat website |
| Render gagal dengan `DATABASE_URL is required` | Connection string Neon belum diisi |
| Render gagal dengan `KEEPER_PRIVATE_KEY is not a valid private key` | Yang disalin bukan private key, misalnya alamat wallet atau seed phrase |
| `The backend cannot be reached` | Backend sedang bangun atau mati. Tunggu semenit, muat ulang, lalu lihat **Logs** di Render |
