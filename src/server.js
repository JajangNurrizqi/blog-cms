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
const blogService = require('./services/Service');

// def folder direktori
const publicDir = path.join(process.cwd(), 'public');
const privateDir = path.join(process.cwd(), 'private');
const viewsDir = path.join(process.cwd(), 'views');

const app = express();
const PORT = process.env.PORT || 3000;

// Konfigurasi Template Engine EJS
app.set('view engine', 'ejs');
app.set('views', viewsDir);

// Penting agar req.ip membaca IP asli pengunjung di balik proxy/Nginx/Cloudflare
app.set('trust proxy', true);

// Security Headers
app.use(helmet({ contentSecurityPolicy: false }));

// Body Parser
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Helper untuk menghapus tag HTML dari konten Quill & memotongnya jadi meta description
const stripHtmlAndTruncate = (html = '', maxLength = 160) => {
  const plain = String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= maxLength) return plain;
  return plain.slice(0, maxLength - 3).trim() + '...';
};

// Helper baru: Merender template EJS dengan data Tema & SEO Dinamis
const renderEjsPage = async (req, res, next, viewName, postSlug = null, statusCode = 200) => {
  try {
    const settings = await blogService.getSettings();
    const blogTitle = settings.blog_title || 'Blog Saya';
    const currentUrl = `${req.protocol}://${req.get('host')}${req.originalUrl.split('?')[0]}`;

    const templateData = {
      pageType: path.basename(viewName),
      currentUrl,
      settings,
      blogTitle,
      pageTitle: blogTitle,
      metaDescription: settings.blog_description || 'Catatan, tutorial, dan pemikiran terbaru.',
      keywords: [],
      og: null,
      post: null, // <-- Data artikel lengkap untuk SSR di post.ejs
      theme: {
        mode: settings.theme_mode === 'light' ? 'light' : 'dark',
        primaryColor: settings.primary_color || '#2563eb',
        bgColor: settings.bg_color || '#0a0a0a',
        fontFamily: settings.font_family || "'Geist', system-ui, sans-serif",
        customCss: String(settings.custom_css || '').replace(/<\/style>/gi, '')
      }
    };

    // Jika membuka halaman detail artikel (/post/:slug)
    if (postSlug) {
      const post = await blogService.getPostBySlug(postSlug);

      // Jika artikel tidak ada atau masih draft, langsung tampilkan halaman 404
      if (!post || post.status !== 'published') {
        templateData.pageType = '404';
        templateData.pageTitle = `Halaman Tidak Ditemukan - ${blogTitle}`;
        return res.status(404).render('404', templateData);
      }

      templateData.post = post; // Kirim data artikel utuh ke template
      templateData.pageTitle = `${post.title} - ${blogTitle}`;
      templateData.metaDescription = stripHtmlAndTruncate(post.content, 160) || templateData.metaDescription;

      const categories = Array.isArray(post.categories)
        ? post.categories.map((c) => c.name).filter(Boolean)
        : [];

      const tags = typeof post.tags === 'string'
        ? post.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : [];

      templateData.keywords = [...new Set([...categories, ...tags])];

      const thumbUrl = post.thumbnail
        ? (post.thumbnail.startsWith('http') ? post.thumbnail : `${req.protocol}://${req.get('host')}${post.thumbnail}`)
        : null;

      templateData.og = {
        title: post.title,
        description: templateData.metaDescription,
        url: currentUrl,
        image: thumbUrl,
        section: categories[0] || null,
        tags
      };
    }

    res.status(statusCode).render(viewName, templateData);
  } catch (err) {
    next(err);
  }
};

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

app.get('/admin/dashboard', protectPage, (req, res, next) => {
  // Mengarahkan ke file ../private/views/dashboard.ejs
  renderEjsPage(req, res, next, '../private/views/dashboard');
});

// ========================
// HALAMAN PUBLIK DINAMIS (EJS)
// ========================
app.get(['/', '/index.html', '/category/:category', '/tag/:tag'], (req, res, next) => {
  renderEjsPage(req, res, next, 'index');
});

app.get('/post/:slug', (req, res, next) => {
  renderEjsPage(req, res, next, 'post', req.params.slug);
});

app.get('/post.html', (req, res, next) => {
  renderEjsPage(req, res, next, 'post');
});

// File Statis Publik (CSS, JS Umum, Uploads, login.html)
app.use(express.static(publicDir));

// Rute API
app.use('/api', routes);

// ========================
// CLEAN URLS ADMIN
// ========================
app.get('/admin', (req, res) => {
  res.redirect('/admin/dashboard');
});

app.get('/admin/login', (req, res, next) => {
  renderEjsPage(req, res, next, 'login');
});

// ========================
// HANDLER 404 & ERROR
// ========================
app.use('/api', (req, res, next) => {
  next(new AppError(`Endpoint ${req.originalUrl} tidak ditemukan.`, 404));
});

// Render halaman 404 menggunakan template EJS agar header, footer, & tema tetap konsisten
app.use((req, res, next) => {
  renderEjsPage(req, res, next, '404', null, 404);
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
