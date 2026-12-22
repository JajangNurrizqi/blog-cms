const { PGlite } = require('@electric-sql/pglite');
const crypto = require('crypto');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), 'pgdata');
const db = new PGlite(DB_PATH);

const hashPassword = (password) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
};

const verifyPassword = (password, storedHash) => {
  if (!password || !storedHash) return false;
  if (storedHash.includes(':')) {
    const [salt, key] = storedHash.split(':');
    const keyBuffer = Buffer.from(key, 'hex');
    const derivedKey = crypto.scryptSync(password, salt, 64);
    if (keyBuffer.length !== derivedKey.length) return false;
    return crypto.timingSafeEqual(keyBuffer, derivedKey);
  }
  const legacyHash = crypto.createHash('sha256').update(password).digest('hex');
  return legacyHash === storedHash;
};

async function initDB() {
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(50) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        role VARCHAR(20) DEFAULT 'admin',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS categories (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) UNIQUE NOT NULL,
        slug VARCHAR(100) UNIQUE NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS posts (
        id SERIAL PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        slug VARCHAR(255) UNIQUE NOT NULL,
        content TEXT NOT NULL,
        thumbnail VARCHAR(255),
        category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        tags TEXT DEFAULT '',
        status VARCHAR(20) DEFAULT 'published',
        author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- Migrasi aman untuk database yang sudah terlanjur terbuat
      ALTER TABLE posts ADD COLUMN IF NOT EXISTS thumbnail VARCHAR(255);
      ALTER TABLE posts ADD COLUMN IF NOT EXISTS category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL;
      ALTER TABLE posts ADD COLUMN IF NOT EXISTS tags TEXT DEFAULT '';

      CREATE TABLE IF NOT EXISTS comments (
        id SERIAL PRIMARY KEY,
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        parent_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
        author_name VARCHAR(100) NOT NULL,
        author_email VARCHAR(150) NOT NULL DEFAULT '',
        content TEXT NOT NULL,
        ip_address VARCHAR(45) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- Migrasi aman tabel comments & hapus batasan unik lama (1 IP = 1 komentar)
      ALTER TABLE comments ADD COLUMN IF NOT EXISTS parent_id INTEGER REFERENCES comments(id) ON DELETE CASCADE;
      ALTER TABLE comments ADD COLUMN IF NOT EXISTS author_email VARCHAR(150) NOT NULL DEFAULT '';
      ALTER TABLE comments DROP CONSTRAINT IF EXISTS comments_post_id_ip_address_key;

      CREATE TABLE IF NOT EXISTS post_categories (
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
        PRIMARY KEY (post_id, category_id)
      );

      CREATE TABLE IF NOT EXISTS settings (
        key VARCHAR(50) PRIMARY KEY,
        value TEXT NOT NULL
      );

      INSERT INTO settings (key, value) VALUES
        ('blog_title', 'Blog Saya'),
        ('blog_description', 'Catatan, tutorial, dan pemikiran terbaru.'),
        ('theme_mode', 'dark'),
        ('primary_color', '#2563eb'),
        ('bg_color', '#0a0a0a'),
        ('font_family', '''Geist'', system-ui, sans-serif'),
        ('custom_css', '')
      ON CONFLICT (key) DO NOTHING;

      -- Migrasi otomatis data category_id lama ke tabel post_categories (jika ada)
      INSERT INTO post_categories (post_id, category_id)
      SELECT id, category_id FROM posts WHERE category_id IS NOT NULL
      ON CONFLICT DO NOTHING;

    `);

    // Seed akun admin default
    const adminCheck = await db.query('SELECT id FROM users WHERE username = $1', ['admin']);
    if (adminCheck.rows.length === 0) {
      const defaultPass = hashPassword(process.env.ADMIN_PASSWORD);
      await db.query(
        'INSERT INTO users (username, password, role) VALUES ($1, $2, $3)',
        ['admin', defaultPass, 'admin']
      );
    }

    // Seed kategori default
    const catCheck = await db.query('SELECT id FROM categories LIMIT 1');
    if (catCheck.rows.length === 0) {
      await db.exec(`
        INSERT INTO categories (name, slug) VALUES 
          ('Umum', 'umum'),
          ('Teknologi', 'teknologi'),
          ('Tutorial', 'tutorial');
      `);
    }

    // Seed artikel contoh
    const postCheck = await db.query('SELECT id FROM posts LIMIT 1');
    if (postCheck.rows.length === 0) {
      await db.query(
        `INSERT INTO posts (title, slug, content, category_id, tags, status, author_id) 
         VALUES ($1, $2, $3, 1, $4, $5, 1)`,
        [
          'Selamat Datang di Blog Baru Anda',
          'selamat-datang-di-blog-baru-anda',
          '<p>Halo! Artikel ini mendukung <strong>Kategori</strong>, <strong>Tag</strong>, dan <strong>Komentar Bertingkat (Reply)</strong>.</p>',
          'selamat-datang, blog, info',
          'published'
        ]
      );
    }

    console.log('Database PGlite siap digunakan.');
  } catch (error) {
    console.error('Gagal menginisialisasi database:', error);
    process.exit(1);
  }
}

module.exports = { db, initDB, hashPassword, verifyPassword };
