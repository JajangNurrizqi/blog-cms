require('dotenv').config();
const express = require('express');
const path = require('path');
const { db, initDB } = require('./config/db');
const routes = require('./routes/Routes');
const errorHandler = require('./middlewares/errorHandler');
// import protect middleware
const { protect } = require('./middlewares/authMiddleware');
const AppError = require('./utils/AppError');
const helmet = require('helmet');

// def folder direktori
const publicDir = path.join(process.cwd(), 'public');
const privateDir = path.join(process.cwd(), 'private');

const app = express();
const PORT = process.env.PORT || 3000;

// Penting agar req.ip membaca IP asli pengunjung di balik proxy/Nginx/Cloudflare
app.set('trust proxy', true);

// Security Headers
app.use(helmet({ contentSecurityPolicy: false }));

// Body Parser
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Helper middleware: Jika belum login saat buka halaman HTML admin, redirect ke /admin/login
const protectPage = (req, res, next) => {
  protect(req, res, (err) => {
    if (err) return res.redirect('/admin/login');
    next();
  });
};

// ========================
// PROTEKSI ASET & HALAMAN ADMIN
// ========================
// Daftar file JS yang hanya boleh diunduh oleh admin yang sudah login
const protectedJsFiles = [
  '/js/dashboard.js',
  '/js/users.js'
];

app.get(protectedJsFiles, protect, (req, res) => {
  // Mengambil nama file (misal: 'users.js') dan mengirimkannya dari folder private/js
  const fileName = path.basename(req.path);
  res.sendFile(path.join(privateDir, 'js', fileName));
});

app.get('/admin/dashboard', protectPage, (req, res) => {
  res.sendFile(path.join(privateDir, 'admin', 'dashboard.html'));
});

// File Statis Publik (CSS, JS Umum, Uploads, login.html)
app.use(express.static(publicDir));

// Rute API
app.use('/api', routes);

// ========================
// CLEAN URLS HALAMAN WEB
// ========================
app.get(['/category/:category', '/tag/:tag'], (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.get('/post/:slug', (req, res) => {
  res.sendFile(path.join(publicDir, 'post.html'));
});

app.get('/admin', (req, res) => {
  res.redirect('/admin/dashboard');
});

app.get('/admin/login', (req, res) => {
  res.sendFile(path.join(publicDir, 'admin', 'login.html'));
});

// ========================
// HANDLER 404 & ERROR
// ========================
app.use('/api', (req, res, next) => {
  next(new AppError(`Endpoint ${req.originalUrl} tidak ditemukan.`, 404));
});

app.use((req, res) => {
  res.status(404).sendFile(path.join(publicDir, '404.html'));
});

// Global Error Handler
app.use(errorHandler);

// Jalankan server setelah PGlite siap
let server;
initDB().then(() => {
  server = app.listen(PORT, () => {
    console.log(`Server blog berjalan di http://localhost:${PORT}`);
  });
});

// Graceful Shutdown agar database PGlite tidak korup
const shutdown = async (signal) => {
  console.log(`\nMenerima sinyal ${signal}. Menutup server & database PGlite...`);
  if (server) {
    server.close(async () => {
      await db.close();
      console.log('Database PGlite ditutup dengan aman.');
      process.exit(0);
    });
  } else {
    await db.close();
    process.exit(0);
  }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));