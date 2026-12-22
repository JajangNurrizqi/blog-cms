require('dotenv').config();
const express = require('express');
const fs = require('fs');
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

const app = express();
const PORT = process.env.PORT || 3000;

// Penting agar req.ip membaca IP asli pengunjung di balik proxy/Nginx/Cloudflare
app.set('trust proxy', true);

// Security Headers
app.use(helmet({ contentSecurityPolicy: false }));

// Body Parser
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Helper untuk mencegah XSS pada atribut/teks HTML yang disuntikkan ke <head>
const escapeHtml = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// Helper untuk menghapus tag HTML dari konten Quill & memotongnya jadi meta description
const stripHtmlAndTruncate = (html = '', maxLength = 160) => {
  const plain = String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= maxLength) return plain;
  return plain.slice(0, maxLength - 3).trim() + '...';
};

// Helper untuk merender HTML publik dengan tema & metadata dinamis di <head>
const renderThemedPage = async (req, res, next, htmlFileName, postSlug = null) => {
  try {
    const filePath = path.join(publicDir, htmlFileName);
    let html = await fs.promises.readFile(filePath, 'utf8');
    const settings = await blogService.getSettings();

    const blogTitle = escapeHtml(settings.blog_title || 'Blog Saya');
    let pageTitle = blogTitle;
    let metaDescription = escapeHtml(settings.blog_description || 'Catatan, tutorial, dan pemikiran terbaru.');
    let extraMetaTags = '';

    // Jika membuka halaman detail artikel (/post/:slug), ambil data artikelnya
    if (postSlug) {
      try {
        const post = await blogService.getPostBySlug(postSlug);
        if (post && post.status === 'published') {
          const safePostTitle = escapeHtml(post.title);
          pageTitle = `${safePostTitle} - ${blogTitle}`;
          metaDescription = escapeHtml(stripHtmlAndTruncate(post.content, 160)) || metaDescription;

          // Olah kategori (array objek { id, name, slug })
          const categories = Array.isArray(post.categories)
            ? post.categories.map((c) => escapeHtml(c.name)).filter(Boolean)
            : [];

          // Olah tags (string dipisah koma, misal: "nodejs, tutorial")
          const tags = typeof post.tags === 'string'
            ? post.tags.split(',').map((t) => escapeHtml(t.trim())).filter(Boolean)
            : [];

          // Gabungkan kategori & tags untuk <meta name="keywords">
          const allKeywords = [...new Set([...categories, ...tags])];
          if (allKeywords.length > 0) {
            extraMetaTags += `\n    <meta name="keywords" content="${allKeywords.join(', ')}">`;
          }

          // Open Graph Article: Section (Kategori utama) & Tags
          if (categories.length > 0) {
            extraMetaTags += `\n    <meta property="article:section" content="${categories[0]}">`;
          }
          for (const tag of tags) {
            extraMetaTags += `\n    <meta property="article:tag" content="${tag}">`;
          }

          // Open Graph dasar (untuk pratinjau link WhatsApp / Media Sosial)
          const fullUrl = `${req.protocol}://${req.get('host')}${req.originalUrl}`;
          extraMetaTags += `
    <meta property="og:type" content="article">
    <meta property="og:title" content="${safePostTitle}">
    <meta property="og:description" content="${metaDescription}">
    <meta property="og:url" content="${escapeHtml(fullUrl)}">`;

          if (post.thumbnail) {
            const thumbUrl = post.thumbnail.startsWith('http')
              ? post.thumbnail
              : `${req.protocol}://${req.get('host')}${post.thumbnail}`;
            extraMetaTags += `\n    <meta property="og:image" content="${escapeHtml(thumbUrl)}">`;
          }
        }
      } catch (err) {
        // Jika slug tidak ditemukan, biarkan lanjut memakai metadata default blog
      }
    }

    const themeMode = settings.theme_mode === 'light' ? 'light' : 'dark';
    const primaryColor = settings.primary_color || '#2563eb';
    const bgColor = settings.bg_color || '#0a0a0a';
    const fontFamily = settings.font_family || "'Geist', system-ui, sans-serif";
    const safeCustomCss = String(settings.custom_css || '').replace(/<\/style>/gi, '');

    const headInjection = `
    <meta name="description" content="${metaDescription}">${extraMetaTags}
    <script>
      try { localStorage.setItem('blog_theme_settings', ${JSON.stringify(JSON.stringify(settings))}); } catch (e) {}
    </script>
    <style id="custom-theme-vars">
      :root {
        --bs-primary-base: ${primaryColor};
        --bs-primary-bg: ${primaryColor};
        --bs-primary-fg: ${primaryColor};
        --bs-link-color: ${primaryColor};
        --bs-bg-body: ${bgColor};
        --bs-body-font-family: ${fontFamily};
      }
    </style>
    <style id="user-custom-css">${safeCustomCss}</style>`;

    html = html
      .replace(/<html([^>]*)data-bs-theme="[^"]*"/i, `<html$1data-bs-theme="${themeMode}"`)
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${pageTitle}</title>`)
      .replace(/Blog Saya/g, blogTitle)
      .replace('</head>', `${headInjection}\n</head>`);

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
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
  renderThemedPage(req, res, next, '../private/admin/dashboard.html');
});

// ========================
// HALAMAN PUBLIK DENGAN TEMA DINAMIS DI <HEAD>
// (Harus diletakkan SEBELUM express.static agar '/' tidak langsung dilayani statis)
// ========================
app.get(['/', '/index.html', '/category/:category', '/tag/:tag'], (req, res, next) => {
  renderThemedPage(req, res, next, 'index.html');
});

app.get('/post/:slug', (req, res, next) => {
  renderThemedPage(req, res, next, 'post.html', req.params.slug);
});

app.get('/post.html', (req, res, next) => {
  renderThemedPage(req, res, next, 'post.html');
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