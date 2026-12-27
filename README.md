# Money+

Website pencatatan keuangan pribadi: dompet (tunai, rekening bank, dompet digital, investasi), pemasukan, pengeluaran, anggaran, tujuan tabungan, dana darurat, hutang, dan piutang.

Setiap dompet punya saldo awal sendiri, dan setiap catatan uang masuk atau keluar dari dompet tertentu. Saldo bisa dipindahkan antardompet, misalnya saat tarik tunai. Dompet yang tidak dicentang **Hitung di total saldo** tetap tercatat, tetapi tidak masuk total saldo di dashboard. Lewat pilihan **Dompet ini untuk**, isi sebuah dompet bisa langsung dihitung sebagai dana darurat atau tujuan tabungan tertentu. Tabungan, hutang, atau piutang yang sudah berjalan bisa dicatat dengan jumlah awalnya tanpa mengubah dompet. Pengguna lama otomatis mendapat "Dompet utama" berisi saldo awal lamanya, dan semua catatan lama masuk ke dompet itu. Login memakai **username dan kata sandi**, tanpa email. Setiap pengguna hanya bisa melihat datanya sendiri.

Kode disimpan di GitHub. Website, login, dan database berjalan di Cloudflare.

> Nama menu di Cloudflare kadang berubah. Kalau tidak persis sama, cari yang artinya serupa.

## 1. Unggah ke GitHub

1. Buat repositori baru, misalnya `money-plus`.
2. **Add file > Upload files**, seret semua **isi** folder ini (bukan foldernya), lalu **Commit changes**. `index.html` dan `_worker.js` harus berada di halaman depan repositori.

## 2. Buat website di Cloudflare Pages

1. Di Cloudflare, buka **Workers & Pages > Create application**.
2. Di bagian bawah, pilih tautan untuk lanjut ke **Pages**, lalu **Import an existing Git repository**. Jangan pilih Worker biasa.
3. Pilih repositori tadi. Framework preset **None**, Build command `exit 0`, Build output directory `/`.
4. **Save and Deploy**. Alamatnya menjadi `https://nama-proyek.pages.dev`.

## 3. Buat dan sambungkan database

1. Di Cloudflare, buka halaman **D1 SQL database > Create Database**. Beri nama `moneyplus`.
2. Kembali ke **Workers & Pages**, buka proyek Pages tadi, lalu **Settings > Bindings > Add > D1 database**.
3. Variable name: `DB` (huruf besar, harus persis). D1 database: `moneyplus`. Simpan.
4. Buka **Deployments**, lalu pada deployment terakhir pilih **Retry deployment** supaya sambungannya aktif.

Tidak ada SQL yang perlu dijalankan. Tabel dibuat otomatis saat website pertama kali dibuka.

## 4. Coba

Buka alamat `pages.dev`, klik **Daftar**, lalu simpan **kode pemulihan** yang muncul. Coba juga daftar dengan username kedua dan pastikan catatannya kosong.

## Pilihan: batasi siapa yang boleh mendaftar

Secara bawaan, siapa pun yang tahu alamatnya bisa mendaftar. Untuk membatasi, buka **Settings > Variables and Secrets**, tambahkan `KODE_UNDANGAN` berisi kode bebas, lalu deploy ulang. Formulir daftar otomatis meminta kode itu.

## Kalau pengguna lupa kata sandi

- **Masih punya kode pemulihan:** klik **Lupa kata sandi?** di halaman masuk.
- **Kodenya hilang:** pastikan dulu orangnya benar. Buka database `moneyplus` di Cloudflare, masuk ke **Console**, lalu jalankan perintah ini dengan username dan kode buatanmu (huruf dan angka, minimal 8):

  ```sql
  UPDATE pengguna SET kode_admin = 'GANTI7K2M9Q' WHERE username = 'usernamenya';
  ```

  Berikan kode itu ke orangnya untuk diisi di kolom kode pemulihan. Kode hanya berlaku sekali. Jangan memakai contoh di atas.

## Batas paket gratis

Per Desember 2026, D1 gratis dibatasi 5 juta baris dibaca dan 100 ribu baris ditulis per hari, dengan 500 MB per database. Kalau terlampaui, database berhenti melayani sampai kuota harian kembali.

## Isi folder

| File | Fungsi |
|---|---|
| `index.html`, `style.css`, `app.js` | Halaman, tampilan, dan logika |
| `_worker.js` | Server: login, pemeriksaan data, dan database |
| `_headers` | Pengaturan keamanan |
| `*.woff2`, `favicon.svg` | Huruf dan ikon |

GitHub Pages hanya bisa menampilkan data contoh, karena login membutuhkan `_worker.js` yang berjalan di Cloudflare. `index.html` juga bisa dibuka langsung di komputer untuk mencoba data contoh.
