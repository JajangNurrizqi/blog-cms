# Blog CMS — Express 5, PGlite & Bootstrap 6

Aplikasi blog dan sistem manajemen konten (CMS) ringan berbasis **Node.js (Express 5)** dan database PostgreSQL *embedded* (**PGlite**), dilengkapi editor **Quill WYSIWYG**, manajemen *multiple category* & *tag*, sistem komentar bertingkat (*reply*), serta keamanan autentikasi modern.

---

## Fitur Utama

### Halaman Publik
- **Clean URLs:** Navigasi tanpa parameter `?` maupun ekstensi `.html` (`/post/:slug`, `/category/:slug`, `/tag/:tag`).
- **Pencarian & Filter:** Pencarian judul/isi/tag artikel, filter berdasarkan kategori, serta navigasi *pagination*.
- **Komentar & Reply:** Wajib mengisi **Nama** dan **Email** (email disembunyikan dari publik), maksimal **3x komentar utama** per IP/Email pada setiap artikel, serta dukungan balasan (*reply*) hingga **20 balasan** per komentar.
- **Halaman 404 Khusus:** Penanganan otomatis untuk halaman maupun slug artikel yang tidak ditemukan (`/404.html`).

### Dashboard Admin (`/admin/login` & `/admin/dashboard`)
- **Keamanan Berlapis:** Hashing password `scrypt` + *random salt* (`crypto.timingSafeEqual`), sesi berbasis **HttpOnly Cookie** (`SameSite=Strict`) dengan waktu kedaluwarsa, *rate limiter* anti brute-force login, sanitasi HTML (`DOMPurify`), dan `helmet`.
- **Quill WYSIWYG + Deferred Image Upload:** Gambar yang disisipkan di editor dipratinjau secara lokal dan baru diunggah ke server saat artikel disimpan.
- **Auto-Thumbnail & Pembersihan Media:** Gambar pertama di dalam artikel otomatis dijadikan thumbnail (dengan opsi unggah thumbnail manual). File gambar lama otomatis dihapus dari `public/uploads/` saat artikel diedit atau dihapus.
- **Manajemen Lengkap:** CRUD artikel (*Published* / *Draft*), manajemen kategori (*many-to-many*), moderasi komentar & balasan terkelompok per artikel (*collapsible*), serta manajemen akun admin.

---

## Struktur Direktori

```text
blog/
├── private/                   # Aset & halaman khusus admin (dilindungi middleware protect/protectPage)
│   ├── views/                 # Template EJS khusus area admin terproteksi
│   │   ├── partials/
│   │   │   ├── admin-header.ejs # <head> tema dinamis, Quill CSS, & Navbar Admin
│   │   │   └── admin-footer.ejs # Sticky footer admin & skrip terlindungi
│   │   └── dashboard.ejs      # Pindahan dari private/admin/dashboard.html
│   └── js/
│       ├── dashboard.js       # Logika editor Quill, kategori, & moderasi
│       └── users.js           # Manajemen akun admin
├── public/                    # Khusus aset statis publik (file .html lama dihapus)
│   ├── css/
│   │   └── mobile.css         # Gaya responsif & penyesuaian gambar artikel
│   ├── js/
│   │   ├── api.js             # Wrapper Fetch API dengan kredensial cookie
│   │   ├── blog.js            # Logika beranda, filter, & komentar/reply
│   │   └── utils.js           # Sanitasi, format tanggal/waktu, Toast, & Dialog
│   └── uploads/               # Direktori penyimpanan gambar unggahan
├── views/                     # Template EJS halaman publik & login mandiri
│   ├── partials/              # Komponen reusable halaman publik
│   │   ├── head.ejs           # Tag <head>, SEO/OG, & variabel tema dinamis
│   │   ├── header.ejs         # Navbar dinamis (berubah sesuai pageType)
│   │   └── footer.ejs         # Sticky footer publik & skrip JS global
│   ├── index.ejs              # Halaman utama blog (pindahan dari public/index.html)
│   ├── post.ejs               # Halaman baca artikel Hybrid SSR (pindahan dari public/post.html)
│   ├── login.ejs              # Halaman login admin mandiri bertema dinamis (pindahan dari public/admin/login.html)
│   └── 404.ejs                # Halaman Not Found (pindahan dari public/404.html)
├── src/
│   ├── config/
│   │   ├── db.js              # Koneksi PGlite, migrasi tabel, & helper scrypt
│   │   └── dbmongo.js         # Koneksi & konfigurasi untuk database MongoDB
│   ├── controllers/
│   │   └── controller.js      # Request/response handler & manajemen cookie
│   ├── middlewares/
│   │   ├── authMiddleware.js  # Proteksi rute admin, verifikasi token, & rate limiter
│   │   ├── errorHandler.js    # Global error handler terpusat
│   │   └── uploadMiddleware.js# Konfigurasi Multer v2 untuk unggah gambar
│   ├── routes/
│   │   └── Routes.js          # Definisi rute API publik & admin
│   ├── services/
│   │   ├── Service.js         # Logika bisnis & query untuk database PGlite
│   │   └── ServiceMongo.js    # Logika bisnis & query untuk database MongoDB
│   ├── utils/
│   │   ├── AppError.js        # Custom error class operasional
│   │   └── catchAsync.js      # Wrapper async error handler
│   └── server.js              # Entry point Express, EJS engine, SSR metadata/tema, & Clean URLs
├── .env                       # Variabel lingkungan (rahasia, diabaikan Git)
├── .gitignore                 # Daftar file/folder yang diabaikan Git
├── env.example                # Contoh template konfigurasi .env
├── migrate-to-mongo.js        # Skrip migrasi data dari PGlite ke MongoDB (jika diperlukan & jika sudah ada pglitenya)
├── package.json               # Daftar dependensi & skrip NPM
└── README.MD                  # Dokumentasi proyek
```

---

## Instalasi & Menjalankan Aplikasi

1. **Instal dependensi:**
   ```bash
   npm install
   ```

2. **Konfigurasi Environment (Opsional):**
   Buat file `.env` di root proyek jika ingin menyesuaikan port, rahasia token, atau password admin bawaan:
   ```env
   # Konfigurasi Server
   PORT=3000
   NODE_ENV=development

   # Keamanan & Autentikasi (Ganti dengan string acak panjang di production)
   JWT_SECRET=ganti_dengan_kunci_rahasia_jwt_yang_panjang_dan_acak
   ADMIN_PASSWORD=ganti_dengan_password_admin_yang_kuat

   # Database Utama (PGlite Lokal)
   DB_PATH=./pgdata

   # Database Alternatif / Migrasi (MongoDB - Hapus tanda # jika menggunakan MongoDB)
   # MONGODB_URI=mongodb+srv://username:password@cluster0.xxxxx.mongodb.net/nama_database_blog?retryWrites=true&w=majority

   ```

3. **Jalankan server:**
   ```bash
   node src/server.js
   ```
   *(Database lokal akan otomatis dibuat di folder `pgdata/` pada saat server pertama kali dijalankan).*

4. **Akses Aplikasi:**
   - **Beranda Blog:** `http://localhost:3000`
   - **Login Admin:** `http://localhost:3000/admin/login`
   - **Kredensial Bawaan:** Username `admin` | Password `admin123` *(segera ganti atau buat akun baru setelah login)*.

---

## Daftar Endpoint API Utama

| Method | Endpoint | Akses | Keterangan |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Publik | Login admin & set `HttpOnly` cookie |
| `POST` | `/api/auth/logout` | Publik | Hapus sesi cookie admin |
| `GET` | `/api/categories` | Publik | Ambil daftar kategori beserta jumlah artikel |
| `GET` | `/api/posts` | Publik | Daftar artikel (`?search=`, `?category=`, `?tag=`, `?page=`) |
| `GET` | `/api/posts/:slug` | Publik | Detail artikel beserta komentar & balasan |
| `POST` | `/api/posts/:postId/comments` | Publik | Kirim komentar utama (maks 3x) atau reply (maks 20x) |
| `POST` | `/api/admin/upload-image` | Admin | Unggah gambar dari editor Quill |
| `GET/POST` | `/api/admin/posts` | Admin | Kelola daftar & tambah artikel baru |
| `PUT/DELETE` | `/api/admin/posts/:id` | Admin | Perbarui atau hapus artikel beserta medianya |
| `POST/PUT/DELETE` | `/api/admin/categories` | Admin | Tambah, ubah, atau hapus kategori |
| `GET/DELETE` | `/api/admin/comments` | Admin | Moderasi & hapus komentar atau balasan |
| `GET/POST/DELETE` | `/api/admin/users` | Admin | Kelola akun administrator |

---

## Panduan Migrasi ke MongoDB (Opsional)

Karena aplikasi ini menerapkan pemisahan *Service Layer* (`services/Service.js`) dan *Database Layer* (`config/db.js`), perpindahan dari **PGlite (SQL)** ke **MongoDB (NoSQL)** tidak memerlukan perubahan pada `controllers/`, `routes/`, maupun `middlewares/`.

### 1. Instal Mongoose & Atur `.env`
```bash
npm install mongoose
```
Tambahkan URL koneksi MongoDB di file `.env`:
```env
MONGO_URI=mongodb://127.0.0.1:27017/blog_cms
```

### 2. Salin Data dari PGlite ke MongoDB
1. Hentikan server Express yang sedang berjalan (`Ctrl + C`) agar folder `pgdata/` tidak terkunci.
2. Jalankan skrip migrasi otomatis untuk memindahkan seluruh akun admin, kategori, artikel, serta komentar & balasan ke MongoDB:
   ```bash
   node scripts/migrate-to-mongo.js
   ```
3. Ganti isi `config/db.js` dan `services/Service.js` menggunakan versi **Mongoose (MongoDB)**, lalu nyalakan kembali server (`node src/server.js`).

### 3. Catatan Penyesuaian Frontend untuk MongoDB (`ObjectId`)
Berbeda dengan PGlite yang menggunakan ID angka (`1, 2, 3`), MongoDB menggunakan `ObjectId` berbentuk string heksadesimal (contoh: `"675e1a..."`). Pastikan hal berikut diterapkan pada file JS di `public/js/` agar kompatibel dengan kedua database:

- **Gunakan perbandingan `String(...)` alih-alih `Number(...)`:**
  - Pada `getSelectedCategoryIds()` & `setSelectedCategoryIds()` di `public/js/dashboard.js`, ubah konversi `Number(cb.value)` menjadi `String(cb.value)`.
  - Pada `UserManager.loadUsers()` di `public/js/users.js`, gunakan `String(currentUser.id) === String(u.id)`.
- **Bungkus parameter ID pada atribut `onclick` dengan tanda kutip tunggal (`'...'`):**
  - `dashboard.js`: `onclick="editPost('${p.id}')"`, `onclick="deletePost('${p.id}')"`, `onclick="editCategory('${c.id}', ...)"`, `onclick="deleteCategory('${c.id}')"`, dan `onclick="deleteComment('${c.id}')"`.
  - `users.js`: `onclick="UserManager.deleteUser('${u.id}')"`.
  - `blog.js`: `onclick="startReply('${c.id}', ...)"`.