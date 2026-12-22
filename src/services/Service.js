const fs = require('fs');
const path = require('path');
const { db, hashPassword, verifyPassword } = require('../config/db');
const AppError = require('../utils/AppError');
const { generateToken } = require('../middlewares/authMiddleware');

const createSlug = (text) => {
    return text
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-');
};

const extractFirstImage = (content) => {
    if (!content) return null;
    const htmlMatch = content.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (htmlMatch && htmlMatch[1]) return htmlMatch[1];

    const mdMatch = content.match(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/);
    if (mdMatch && mdMatch[1]) return mdMatch[1];

    return null;
};

const extractAllLocalImages = (content) => {
    if (!content) return [];
    const matches = [...content.matchAll(/<img[^>]+src=["'](\/uploads\/[^"']+)["']/gi)];
    return matches.map((m) => m[1]);
};

const deleteLocalFile = (fileUrl) => {
    if (!fileUrl || !fileUrl.startsWith('/uploads/')) return;
    const filePath = path.join(process.cwd(), 'public', fileUrl);
    fs.unlink(filePath, () => { });
};

const normalizeTags = (tags) => {
    if (!tags) return '';
    return tags
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .filter((val, idx, arr) => arr.indexOf(val) === idx)
        .join(', ');
};

// Helper mem-parsing input categoryIds (bisa berupa array, JSON string, atau angka tunggal)
const parseCategoryIds = (input) => {
    if (!input) return [];
    let arr = input;
    if (typeof input === 'string') {
        try {
            arr = input.trim().startsWith('[') ? JSON.parse(input) : input.split(',');
        } catch {
            arr = input.split(',');
        }
    }
    if (!Array.isArray(arr)) arr = [arr];
    return [...new Set(arr.map((id) => parseInt(id, 10)).filter((id) => !Number.isNaN(id)))];
};

class BlogService {
    // ========================
    // 1. AUTENTIKASI & USER
    // ========================
    async login(username, password) {
        if (!username || !password) {
            throw new AppError('Username dan password wajib diisi.', 400);
        }
        const result = await db.query('SELECT * FROM users WHERE username = $1', [username]);
        const user = result.rows[0];

        if (!user || !verifyPassword(password, user.password)) {
            throw new AppError('Username atau password salah.', 401);
        }

        const token = generateToken({ id: user.id, username: user.username, role: user.role });
        return {
            token,
            user: { id: user.id, username: user.username, role: user.role }
        };
    }

    async getAllUsers() {
        const result = await db.query('SELECT id, username, role, created_at FROM users ORDER BY id ASC');
        return result.rows;
    }

    async createUser(username, password, role = 'admin') {
        if (!username || !password) {
            throw new AppError('Username dan password wajib diisi.', 400);
        }
        const hashed = hashPassword(password);
        const result = await db.query(
            'INSERT INTO users (username, password, role) VALUES ($1, $2, $3) RETURNING id, username, role, created_at',
            [username, hashed, role]
        );
        return result.rows[0];
    }

    async deleteUser(id, currentUserId) {
        if (Number(id) === Number(currentUserId)) {
            throw new AppError('Anda tidak dapat menghapus akun yang sedang digunakan.', 400);
        }
        const result = await db.query('DELETE FROM users WHERE id = $1 RETURNING id', [id]);
        if (result.rows.length === 0) throw new AppError('User tidak ditemukan.', 404);
        return true;
    }

    // ========================
    // 2. KATEGORI
    // ========================
    async getAllCategories() {
        const result = await db.query(`
      SELECT c.id, c.name, c.slug, COUNT(DISTINCT p.id)::int AS post_count
      FROM categories c
      LEFT JOIN post_categories pc ON pc.category_id = c.id
      LEFT JOIN posts p ON p.id = pc.post_id AND p.status = 'published'
      GROUP BY c.id
      ORDER BY c.name ASC
    `);
        return result.rows;
    }

    async createCategory(name) {
        if (!name || !name.trim()) {
            throw new AppError('Nama kategori wajib diisi.', 400);
        }
        const slug = createSlug(name);
        const result = await db.query(
            'INSERT INTO categories (name, slug) VALUES ($1, $2) RETURNING *',
            [name.trim(), slug]
        );
        return result.rows[0];
    }

    async updateCategory(id, name) {
        if (!name || !name.trim()) {
            throw new AppError('Nama kategori wajib diisi.', 400);
        }
        const slug = createSlug(name);
        const result = await db.query(
            'UPDATE categories SET name = $1, slug = $2 WHERE id = $3 RETURNING *',
            [name.trim(), slug, id]
        );
        if (result.rows.length === 0) {
            throw new AppError('Kategori tidak ditemukan.', 404);
        }
        return result.rows[0];
    }


    async deleteCategory(id) {
        const result = await db.query('DELETE FROM categories WHERE id = $1 RETURNING id', [id]);
        if (result.rows.length === 0) throw new AppError('Kategori tidak ditemukan.', 404);
        return true;
    }

    // ========================
    // 3. ARTIKEL BLOG (POSTS - READ)
    // ========================
    async getPublicPosts({ search = '', category = '', tag = '', page = 1, limit = 5 } = {}) {
        const currentPage = Math.max(1, parseInt(page) || 1);
        const perPage = Math.max(1, parseInt(limit) || 5);
        const offset = (currentPage - 1) * perPage;

        let whereClause = `WHERE p.status = 'published'`;
        const params = [];

        if (search.trim()) {
            params.push(`%${search.trim()}%`);
            whereClause += ` AND (p.title ILIKE $${params.length} OR p.content ILIKE $${params.length} OR p.tags ILIKE $${params.length})`;
        }

        if (category.trim()) {
            params.push(category.trim());
            whereClause += ` AND EXISTS (
        SELECT 1 FROM post_categories pc 
        JOIN categories c ON c.id = pc.category_id 
        WHERE pc.post_id = p.id AND c.slug = $${params.length}
      )`;
        }

        if (tag.trim()) {
            params.push(`%${tag.trim().toLowerCase()}%`);
            whereClause += ` AND p.tags ILIKE $${params.length}`;
        }

        const countRes = await db.query(
            `SELECT COUNT(*)::int AS total FROM posts p ${whereClause}`,
            params
        );
        const total = countRes.rows[0].total;
        const totalPages = Math.ceil(total / perPage) || 1;

        const dataParams = [...params, perPage, offset];
        const result = await db.query(`
      SELECT 
        p.id, p.title, p.slug, p.thumbnail, p.content, p.tags,
        LEFT(TRIM(REGEXP_REPLACE(p.content, '<[^>]+>', ' ', 'g')), 200) AS excerpt, 
        p.created_at, u.username AS author,
        COALESCE(
          (SELECT json_agg(json_build_object('id', c.id, 'name', c.name, 'slug', c.slug) ORDER BY c.name)
           FROM post_categories pc JOIN categories c ON c.id = pc.category_id
           WHERE pc.post_id = p.id),
          '[]'::json
        ) AS categories
      FROM posts p
      LEFT JOIN users u ON p.author_id = u.id
      ${whereClause}
      ORDER BY p.created_at DESC
      LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}
    `, dataParams);

        return {
            posts: result.rows,
            pagination: { total, page: currentPage, limit: perPage, totalPages }
        };
    }


    async getAllPostsAdmin() {
        const result = await db.query(`
      SELECT p.id, p.title, p.slug, p.thumbnail, p.tags, p.status, p.created_at, 
             u.username AS author, c.name AS category_name
      FROM posts p
      LEFT JOIN users u ON p.author_id = u.id
      LEFT JOIN categories c ON p.category_id = c.id
      ORDER BY p.created_at DESC
    `);
        return result.rows;
    } async getAllPostsAdmin() {
        const result = await db.query(`
      SELECT p.id, p.title, p.slug, p.thumbnail, p.tags, p.status, p.created_at, 
             u.username AS author,
             COALESCE(
               (SELECT json_agg(json_build_object('id', c.id, 'name', c.name, 'slug', c.slug) ORDER BY c.name)
                FROM post_categories pc JOIN categories c ON c.id = pc.category_id
                WHERE pc.post_id = p.id),
               '[]'::json
             ) AS categories
      FROM posts p
      LEFT JOIN users u ON p.author_id = u.id
      ORDER BY p.created_at DESC
    `);
        return result.rows;
    }

    async getPostBySlug(slug) {
        const postRes = await db.query(`
      SELECT p.*, u.username AS author,
             COALESCE(
               (SELECT json_agg(json_build_object('id', c.id, 'name', c.name, 'slug', c.slug) ORDER BY c.name)
                FROM post_categories pc JOIN categories c ON c.id = pc.category_id
                WHERE pc.post_id = p.id),
               '[]'::json
             ) AS categories
      FROM posts p
      LEFT JOIN users u ON p.author_id = u.id
      WHERE p.slug = $1 AND p.status = 'published'
    `, [slug]);

        const post = postRes.rows[0];
        if (!post) throw new AppError('Artikel tidak ditemukan.', 404);

        const commentsRes = await db.query(
            `SELECT id, parent_id, author_name, content, created_at 
       FROM comments WHERE post_id = $1 ORDER BY created_at ASC`,
            [post.id]
        );

        return { ...post, comments: commentsRes.rows };
    }

    async getPostById(id) {
        const result = await db.query(`
      SELECT p.*,
             COALESCE(
               (SELECT json_agg(pc.category_id) FROM post_categories pc WHERE pc.post_id = p.id),
               '[]'::json
             ) AS category_ids
      FROM posts p WHERE p.id = $1
    `, [id]);
        if (result.rows.length === 0) throw new AppError('Artikel tidak ditemukan.', 404);
        return result.rows[0];
    }

    // ========================
    // 4. ARTIKEL BLOG (POSTS - WRITE)
    // ========================
    async syncPostCategories(postId, categoryIds) {
        await db.query('DELETE FROM post_categories WHERE post_id = $1', [postId]);
        for (const catId of categoryIds) {
            await db.query(
                'INSERT INTO post_categories (post_id, category_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
                [postId, catId]
            );
        }
    }

    async createPost({ title, content, thumbnail = null, categoryIds, categoryId, tags = '', status = 'published', authorId }) {
        if (!title || !content) throw new AppError('Judul dan konten artikel wajib diisi.', 400);

        const slug = createSlug(title);
        const finalThumbnail = thumbnail || extractFirstImage(content);
        const parsedCatIds = parseCategoryIds(categoryIds !== undefined ? categoryIds : categoryId);
        const cleanTags = normalizeTags(tags);

        const result = await db.query(
            `INSERT INTO posts (title, slug, content, thumbnail, tags, status, author_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
            [title, slug, content, finalThumbnail, cleanTags, status, authorId]
        );
        const created = result.rows[0];
        await this.syncPostCategories(created.id, parsedCatIds);
        return created;
    }

    async updatePost(id, { title, content, thumbnail, categoryIds, categoryId, tags, status }) {
        const existing = await this.getPostById(id);
        const newTitle = title || existing.title;
        const newSlug = title ? createSlug(title) : existing.slug;
        const newContent = content !== undefined ? content : existing.content;
        const newStatus = status || existing.status;
        const newTags = tags !== undefined ? normalizeTags(tags) : existing.tags;

        const oldContentImages = extractAllLocalImages(existing.content);
        const newContentImages = new Set(extractAllLocalImages(newContent));

        let newThumbnail = existing.thumbnail;
        if (thumbnail) {
            newThumbnail = thumbnail;
        } else if (!existing.thumbnail || oldContentImages.includes(existing.thumbnail)) {
            newThumbnail = extractFirstImage(newContent);
        }

        const result = await db.query(
            `UPDATE posts 
       SET title = $1, slug = $2, content = $3, thumbnail = $4, tags = $5, status = $6, updated_at = CURRENT_TIMESTAMP
       WHERE id = $7 RETURNING *`,
            [newTitle, newSlug, newContent, newThumbnail, newTags, newStatus, id]
        );

        if (categoryIds !== undefined || categoryId !== undefined) {
            const parsedCatIds = parseCategoryIds(categoryIds !== undefined ? categoryIds : categoryId);
            await this.syncPostCategories(id, parsedCatIds);
        }

        const candidateDelete = new Set(oldContentImages);
        if (existing.thumbnail) candidateDelete.add(existing.thumbnail);

        for (const fileUrl of candidateDelete) {
            if (!newContentImages.has(fileUrl) && fileUrl !== newThumbnail) {
                deleteLocalFile(fileUrl);
            }
        }

        return result.rows[0];
    }


    async deletePost(id) {
        const existing = await this.getPostById(id);
        await db.query('DELETE FROM posts WHERE id = $1', [id]);

        const filesToDelete = new Set(extractAllLocalImages(existing.content));
        if (existing.thumbnail) filesToDelete.add(existing.thumbnail);
        for (const fileUrl of filesToDelete) deleteLocalFile(fileUrl);

        return true;
    }

    // ========================
    // 5. KOMENTAR & REPLY (NAMA + EMAIL + LIMITASI)
    // ========================
    async addComment(postId, { parentId = null, authorName, authorEmail, content, ipAddress }) {
        if (!authorName || !authorName.trim()) {
            throw new AppError('Nama wajib diisi.', 400);
        }
        if (!authorEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authorEmail.trim())) {
            throw new AppError('Alamat email tidak valid atau belum diisi.', 400);
        }
        if (!content || !content.trim()) {
            throw new AppError('Isi komentar wajib diisi.', 400);
        }

        await this.getPostById(postId);
        const cleanEmail = authorEmail.trim().toLowerCase();

        if (parentId) {
            // --- MODE REPLY (BALASAN) ---
            const parentRes = await db.query(
                'SELECT id, parent_id FROM comments WHERE id = $1 AND post_id = $2',
                [parentId, postId]
            );
            if (parentRes.rows.length === 0) {
                throw new AppError('Komentar yang dibalas tidak ditemukan.', 404);
            }

            // Arahkan balasan ke induk utama agar thread rapi (2 tingkat)
            const rootParentId = parentRes.rows[0].parent_id || parentRes.rows[0].id;

            // Batas maksimal 20 reply per komentar induk
            const replyCountRes = await db.query(
                'SELECT COUNT(*)::int AS total FROM comments WHERE parent_id = $1',
                [rootParentId]
            );
            if (replyCountRes.rows[0].total >= 20) {
                throw new AppError('Batas maksimal 20 balasan pada komentar ini telah tercapai.', 400);
            }

            const result = await db.query(
                `INSERT INTO comments (post_id, parent_id, author_name, author_email, content, ip_address)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, parent_id, author_name, content, created_at`,
                [postId, rootParentId, authorName.trim(), cleanEmail, content.trim(), ipAddress]
            );
            return result.rows[0];
        } else {
            // --- MODE KOMENTAR UTAMA ---
            // Batas maksimal 3x komentar utama per IP atau Email pada artikel ini
            const countRes = await db.query(
                `SELECT COUNT(*)::int AS total 
         FROM comments 
         WHERE post_id = $1 AND parent_id IS NULL AND (ip_address = $2 OR author_email = $3)`,
                [postId, ipAddress, cleanEmail]
            );
            if (countRes.rows[0].total >= 3) {
                throw new AppError('Anda sudah mencapai batas maksimal 3 komentar pada artikel ini.', 400);
            }

            const result = await db.query(
                `INSERT INTO comments (post_id, parent_id, author_name, author_email, content, ip_address)
         VALUES ($1, NULL, $2, $3, $4, $5)
         RETURNING id, parent_id, author_name, content, created_at`,
                [postId, authorName.trim(), cleanEmail, content.trim(), ipAddress]
            );
            return result.rows[0];
        }
    }

    async getAllCommentsAdmin() {
        const result = await db.query(`
      SELECT 
        c.id, 
        c.parent_id, 
        c.author_name, 
        c.author_email, 
        c.content, 
        c.ip_address, 
        c.created_at, 
        p.id AS post_id,
        p.title AS post_title,
        p.slug AS post_slug,
        COALESCE(
          (SELECT json_agg(json_build_object('id', cat.id, 'name', cat.name) ORDER BY cat.name)
           FROM post_categories pc 
           JOIN categories cat ON cat.id = pc.category_id
           WHERE pc.post_id = p.id),
          '[]'::json
        ) AS post_categories
      FROM comments c
      JOIN posts p ON c.post_id = p.id
      ORDER BY c.created_at DESC
    `);
        return result.rows;
    }


    async deleteComment(id) {
        const result = await db.query('DELETE FROM comments WHERE id = $1 RETURNING id', [id]);
        if (result.rows.length === 0) throw new AppError('Komentar tidak ditemukan.', 404);
        return true;
    }

    // ========================
    // 6. PENGATURAN TEMA
    // ========================
    async getSettings() {
        const result = await db.query('SELECT key, value FROM settings');
        const settings = {};
        for (const row of result.rows) {
            settings[row.key] = row.value;
        }
        return settings;
    }

    async updateSettings(data) {
        const allowedKeys = ['blog_title', 'blog_description', 'theme_mode', 'primary_color', 'bg_color', 'font_family', 'custom_css'];
        for (const key of allowedKeys) {
            if (data[key] !== undefined) {
                await db.query(
                    'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
                    [key, String(data[key]).trim()]
                );
            }
        }
        return this.getSettings();
    }
}

module.exports = new BlogService();
