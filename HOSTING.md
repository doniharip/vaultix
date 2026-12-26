# Panduan hosting Vaultix

| Bagian | Tempat | Biaya |
|---|---|---|
| Website, backend, indexer dan keeper | [Vercel](https://vercel.com), paket Hobby | Gratis untuk proyek pribadi yang tidak komersial |
| Database PostgreSQL | [Neon](https://neon.com), paket Free | Gratis, tanpa kartu |

Semuanya cukup satu proyek di Vercel. Kontraknya sudah ada di Base Sepolia dan alamatnya sudah tersimpan di kode, jadi tidak perlu diisi.

**Jangan pernah menaruh connection string database atau private key di chat, GitHub, atau screenshot.** Isi hanya di halaman pengaturan Vercel.

## 1. Database di Neon

1. Daftar, lalu buat project baru bernama `vaultix`.
2. Pilih region **US East (N. Virginia)**, karena backend di Vercel secara bawaan juga berjalan di sana. Database yang jauh dari backend membuat setiap halaman lambat.
3. Klik **Connect**, biarkan **Connection pooling** menyala, lalu salin connection string. Awalannya `postgresql://`.

Tabel dibuat sendiri oleh backend saat pertama kali dibuka.

## 2. Website di Vercel

1. Daftar dengan akun GitHub, paket **Hobby**.
2. Pilih **Add New**, **Project**, lalu izinkan Vercel membaca repo `vaultix` saja dan klik **Import**.
3. Ubah **Root Directory** menjadi `application/web`. Kalau ada pilihan **Include files outside the root directory**, biarkan menyala, karena kode backend ada di luar folder itu.
4. Di **Environment Variables**, tambahkan:

| Nama | Isi |
|---|---|
| `DATABASE_URL` | Connection string dari Neon |
| `KEEPER_PRIVATE_KEY` | Private key wallet keeper. Boleh dilewati dulu, lihat langkah 3 |

5. Klik **Deploy**, lalu buka alamat website yang diberikan, misalnya `https://vaultix.vercel.app`.

Login hanya bisa dari alamat utama itu, bukan dari alamat preview yang berbeda di setiap deploy. Kalau nanti memakai domain sendiri dan login ditolak, isi `WEB_ORIGIN` dengan alamatnya, misalnya `https://vaultix.id`.

Setiap push ke `main` otomatis memperbarui website. Setelah mengubah Environment Variables, lakukan **Redeploy**.

## 3. Keeper

Keeper menjalankan batas waktu, misalnya membayar freelancer saat klien diam 48 jam. Tanpa keeper, tombolnya tetap ada di halaman order.

1. Kirim sekitar 0,001 ETH **Base Sepolia** ke wallet keeper.
2. Isi `KEEPER_PRIVATE_KEY` di Vercel, lalu **Redeploy**. Pakai wallet khusus testnet, jangan wallet yang menyimpan aset asli.

## 4. Periksa hasilnya

- [ ] Alamat website ditambah `/api/status` menampilkan `{"block":...}`
- [ ] Homepage menampilkan **Check the contracts** dengan empat alamat
- [ ] `/app` memuat kurs dan tombol **Connect wallet**
- [ ] Login dengan MetaMask berhasil
- [ ] Profil yang disimpan masih ada setelah halaman dimuat ulang
- [ ] Satu order baru bisa dibuat dan didanai

## Yang perlu diketahui

- **Tidak ada program yang terus menyala.** Blok baru dibaca dan keeper dijalankan saat ada yang membuka website, ditambah sekali sehari lewat jadwal di `application/web/vercel.json`. Kalau sepi, pembayaran otomatis bisa terlambat sampai sekitar sehari. Dana tetap aman di kontrak.
- **Kunjungan pertama setelah lama sepi** beberapa detik lebih lambat, karena database dan backend baru bangun.
- **Batas gratis.** Kalau batas pemakaian Vercel atau Neon terlewati, layanannya dijeda dan tidak ada tagihan. Pemakaian portofolio biasanya jauh di bawahnya.
- **Data di komputer sendiri tidak ikut pindah.** Profil, isi kesepakatan, dan bukti dari `npm run dev:testnet` ada di `application/.data-testnet`. Order lama tetap ada di blockchain, tapi halamannya tidak bisa dibuka di website yang baru karena isi kesepakatannya tidak ada di sana.

## Jika ada masalah

| Gejala | Penyebab |
|---|---|
| Deploy gagal dengan `DATABASE_URL is required on Vercel` | Langkah 2 nomor 4 belum diisi |
| Deploy gagal dengan `KEEPER_PRIVATE_KEY is not a valid private key` | Yang disalin bukan private key, misalnya alamat wallet atau seed phrase |
| Deploy gagal dengan `Can't resolve '../../../../backend/...'` | File di luar Root Directory tidak ikut, lihat langkah 2 nomor 3 |
| `The backend could not start` | `DATABASE_URL` salah, atau RPC sedang bermasalah. Penyebabnya ada di **Logs** di Vercel |
| `Requests from this origin are not allowed` saat login | Website dibuka dari alamat preview, bukan alamat utama |

## Menjalankan backend di server sendiri

Backend juga bisa berjalan sebagai program biasa yang membaca blockchain setiap 2 detik. Isi `application/backend/.env.example` di server itu, jalankan `npm start` di `application/backend`, lalu isi `BACKEND_URL` di Vercel dengan alamat HTTPS server tersebut.
