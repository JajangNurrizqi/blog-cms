const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { User, Category, Post, Comment, Setting, hashPassword, verifyPassword } = require('../config/db');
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
    return htmlMatch ? htmlMatch[1] : null;
};

const extractAllLocalImages = (content) => {
    if (!content) return [];
    return [...content.matchAll(/<img[^>]+src=["'](\/uploads\/[^"']+)["']/gi)].map((m) => m[1]);
};

const deleteLocalFile = (fileUrl) => {
    if (!fileUrl || !fileUrl.startsWith('/uploads/')) return;
    fs.unlink(path.join(process.cwd(), 'public', fileUrl), () => { });
};

const normalizeTags = (tags) => {
    if (!tags) return '';
    return [...new Set(tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))].join(', ');
};

const parseCategoryIds = (input) => {
    if (!input) return [];
    let arr = typeof input === 'string'
        ? (input.trim().startsWith('[') ? JSON.parse(input) : input.split(','))
        : input;
    if (!Array.isArray(arr)) arr = [arr];
    return [...new Set(arr.map((id) => String(id).trim()).filter((id) => mongoose.Types.ObjectId.isValid(id)))];
};

class BlogService {
    // ========================
    // 1. AUTENTIKASI & USER
    // ========================
    async login(username, password) {
        if (!username || !password) throw new AppError('Username dan password wajib diisi.', 400);
        const user = await User.findOne({ username });
        if (!user || !verifyPassword(password, user.password)) {
            throw new AppError('Username atau password salah.', 401);
        }
        const payload = { id: user._id.toString(), username: user.username, role: user.role };
        return { token: generateToken(payload), user: payload };
    }

    async getAllUsers() {
        const users = await User.find().select('-password').sort({ created_at: 1 }).lean();
        return users.map((u) => ({ ...u, id: u._id.toString() }));
    }

    async createUser(username, password, role = 'admin') {
        if (!username || !password) throw new AppError('Username dan password wajib diisi.', 400);
        const user = await User.create({ username, password: hashPassword(password), role });
        return { id: user._id.toString(), username: user.username, role: user.role, created_at: user.created_at };
    }

    async deleteUser(id, currentUserId) {
        if (String(id) === String(currentUserId)) {
            throw new AppError('Anda tidak dapat menghapus akun yang sedang digunakan.', 400);
        }
        const deleted = await User.findByIdAndDelete(id);
        if (!deleted) throw new AppError('User tidak ditemukan.', 404);
        return true;
    }

    // ========================
    // 2. KATEGORI
    // ========================
    async getAllCategories() {
        const categories = await Category.find().sort({ name: 1 }).lean();
        return Promise.all(categories.map(async (c) => {
            const postCount = await Post.countDocuments({ categories: c._id, status: 'published' });
            return { id: c._id.toString(), name: c.name, slug: c.slug, post_count: postCount };
        }));
    }

    async createCategory(name) {
        if (!name || !name.trim()) throw new AppError('Nama kategori wajib diisi.', 400);
        const cat = await Category.create({ name: name.trim(), slug: createSlug(name) });
        return { id: cat._id.toString(), name: cat.name, slug: cat.slug };
    }

    async updateCategory(id, name) {
        if (!name || !name.trim()) throw new AppError('Nama kategori wajib diisi.', 400);
        const cat = await Category.findByIdAndUpdate(
            id,
            { name: name.trim(), slug: createSlug(name) },
            { new: true }
        );
        if (!cat) throw new AppError('Kategori tidak ditemukan.', 404);
        return { id: cat._id.toString(), name: cat.name, slug: cat.slug };
    }

    async deleteCategory(id) {
        const deleted = await Category.findByIdAndDelete(id);
        if (!deleted) throw new AppError('Kategori tidak ditemukan.', 404);
        await Post.updateMany({ categories: id }, { $pull: { categories: id } });
        return true;
    }

    // ========================
    // 3. ARTIKEL BLOG (READ)
    // ========================
    async getPublicPosts({ search = '', category = '', tag = '', page = 1, limit = 5 } = {}) {
        const currentPage = Math.max(1, parseInt(page) || 1);
        const perPage = Math.max(1, parseInt(limit) || 5);
        const filter = { status: 'published' };

        if (search.trim()) {
            const regex = new RegExp(search.trim(), 'i');
            filter.$or = [{ title: regex }, { content: regex }, { tags: regex }];
        }
        if (category.trim()) {
            const catDoc = await Category.findOne({ slug: category.trim() });
            filter.categories = catDoc ? catDoc._id : null;
        }
        if (tag.trim()) {
            filter.tags = new RegExp(tag.trim(), 'i');
        }

        const total = await Post.countDocuments(filter);
        const posts = await Post.find(filter)
            .populate('author_id', 'username')
            .populate('categories', 'name slug')
            .sort({ created_at: -1 })
            .skip((currentPage - 1) * perPage)
            .limit(perPage)
            .lean();

        const formatted = posts.map((p) => ({
            id: p._id.toString(),
            title: p.title,
            slug: p.slug,
            thumbnail: p.thumbnail,
            content: p.content,
            tags: p.tags,
            excerpt: p.content.replace(/<[^>]+>/g, ' ').trim().slice(0, 200),
            created_at: p.created_at,
            author: p.author_id?.username || 'Admin',
            categories: (p.categories || []).map((c) => ({ id: c._id.toString(), name: c.name, slug: c.slug }))
        }));

        return {
            posts: formatted,
            pagination: { total, page: currentPage, limit: perPage, totalPages: Math.ceil(total / perPage) || 1 }
        };
    }
    async getAllPostsAdmin() {
        const posts = await Post.find()
            .populate('author_id', 'username')
            .populate('categories', 'name slug')
            .sort({ created_at: -1 })
            .lean();

        return posts.map((p) => ({
            id: p._id.toString(),
            title: p.title,
            slug: p.slug,
            thumbnail: p.thumbnail,
            tags: p.tags,
            status: p.status,
            created_at: p.created_at,
            author: p.author_id?.username || 'Admin',
            categories: (p.categories || []).map((c) => ({ id: c._id.toString(), name: c.name, slug: c.slug }))
        }));
    }

    async getPostBySlug(slug) {
        const post = await Post.findOne({ slug, status: 'published' })
            .populate('author_id', 'username')
            .populate('categories', 'name slug')
            .lean();
        if (!post) throw new AppError('Artikel tidak ditemukan.', 404);

        const comments = await Comment.find({ post_id: post._id })
            .select('parent_id author_name content created_at')
            .sort({ created_at: 1 })
            .lean();

        return {
            ...post,
            id: post._id.toString(),
            author: post.author_id?.username || 'Admin',
            categories: (post.categories || []).map((c) => ({ id: c._id.toString(), name: c.name, slug: c.slug })),
            comments: comments.map((c) => ({
                id: c._id.toString(),
                parent_id: c.parent_id ? c.parent_id.toString() : null,
                author_name: c.author_name,
                content: c.content,
                created_at: c.created_at
            }))
        };
    }

    async getPostById(id) {
        const post = await Post.findById(id).lean();
        if (!post) throw new AppError('Artikel tidak ditemukan.', 404);
        return {
            ...post,
            id: post._id.toString(),
            category_ids: (post.categories || []).map((cid) => cid.toString())
        };
    }

    // ========================
    // 4. ARTIKEL BLOG (WRITE)
    // ========================
    async createPost({ title, content, thumbnail = null, categoryIds, categoryId, tags = '', status = 'published', authorId }) {
        if (!title || !content) throw new AppError('Judul dan konten artikel wajib diisi.', 400);
        const created = await Post.create({
            title,
            slug: createSlug(title),
            content,
            thumbnail: thumbnail || extractFirstImage(content),
            categories: parseCategoryIds(categoryIds !== undefined ? categoryIds : categoryId),
            tags: normalizeTags(tags),
            status,
            author_id: authorId
        });
        return { ...created.toObject(), id: created._id.toString() };
    }

    async updatePost(id, { title, content, thumbnail, categoryIds, categoryId, tags, status }) {
        const existing = await Post.findById(id);
        if (!existing) throw new AppError('Artikel tidak ditemukan.', 404);

        const newContent = content !== undefined ? content : existing.content;
        const oldContentImages = extractAllLocalImages(existing.content);
        const newContentImages = new Set(extractAllLocalImages(newContent));

        let newThumbnail = existing.thumbnail;
        if (thumbnail) {
            newThumbnail = thumbnail;
        } else if (!existing.thumbnail || oldContentImages.includes(existing.thumbnail)) {
            newThumbnail = extractFirstImage(newContent);
        }

        const oldThumb = existing.thumbnail;
        if (title) {
            existing.title = title;
            existing.slug = createSlug(title);
        }
        existing.content = newContent;
        existing.thumbnail = newThumbnail;
        if (status) existing.status = status;
        if (tags !== undefined) existing.tags = normalizeTags(tags);
        if (categoryIds !== undefined || categoryId !== undefined) {
            existing.categories = parseCategoryIds(categoryIds !== undefined ? categoryIds : categoryId);
        }
        await existing.save();

        const candidateDelete = new Set(oldContentImages);
        if (oldThumb) candidateDelete.add(oldThumb);
        for (const fileUrl of candidateDelete) {
            if (!newContentImages.has(fileUrl) && fileUrl !== newThumbnail) deleteLocalFile(fileUrl);
        }

        return { ...existing.toObject(), id: existing._id.toString() };
    }

    async deletePost(id) {
        const existing = await Post.findByIdAndDelete(id);
        if (!existing) throw new AppError('Artikel tidak ditemukan.', 404);

        await Comment.deleteMany({ post_id: id });
        const files = new Set(extractAllLocalImages(existing.content));
        if (existing.thumbnail) files.add(existing.thumbnail);
        for (const fileUrl of files) deleteLocalFile(fileUrl);
        return true;
    }

    // ========================
    // 5. KOMENTAR & REPLY
    // ========================
    async addComment(postId, { parentId = null, authorName, authorEmail, content, ipAddress }) {
        if (!authorName || !authorName.trim()) throw new AppError('Nama wajib diisi.', 400);
        if (!authorEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authorEmail.trim())) {
            throw new AppError('Alamat email tidak valid atau belum diisi.', 400);
        }
        if (!content || !content.trim()) throw new AppError('Isi komentar wajib diisi.', 400);

        await this.getPostById(postId);
        const cleanEmail = authorEmail.trim().toLowerCase();

        if (parentId) {
            const parent = await Comment.findOne({ _id: parentId, post_id: postId });
            if (!parent) throw new AppError('Komentar yang dibalas tidak ditemukan.', 404);

            const rootParentId = parent.parent_id || parent._id;
            const replyCount = await Comment.countDocuments({ parent_id: rootParentId });
            if (replyCount >= 20) throw new AppError('Batas maksimal 20 balasan pada komentar ini telah tercapai.', 400);

            const created = await Comment.create({
                post_id: postId,
                parent_id: rootParentId,
                author_name: authorName.trim(),
                author_email: cleanEmail,
                content: content.trim(),
                ip_address: ipAddress
            });
            return {
                id: created._id.toString(),
                parent_id: rootParentId.toString(),
                author_name: created.author_name,
                content: created.content,
                created_at: created.created_at
            };
        }

        const count = await Comment.countDocuments({
            post_id: postId,
            parent_id: null,
            $or: [{ ip_address: ipAddress }, { author_email: cleanEmail }]
        });
        if (count >= 3) throw new AppError('Anda sudah mencapai batas maksimal 3 komentar pada artikel ini.', 400);

        const created = await Comment.create({
            post_id: postId,
            parent_id: null,
            author_name: authorName.trim(),
            author_email: cleanEmail,
            content: content.trim(),
            ip_address: ipAddress
        });
        return {
            id: created._id.toString(),
            parent_id: null,
            author_name: created.author_name,
            content: created.content,
            created_at: created.created_at
        };
    }

    async getAllCommentsAdmin() {
        const comments = await Comment.find()
            .populate({
                path: 'post_id',
                select: 'title slug categories',
                populate: { path: 'categories', select: 'name' }
            })
            .sort({ created_at: -1 })
            .lean();

        return comments
            .filter((c) => c.post_id)
            .map((c) => ({
                id: c._id.toString(),
                parent_id: c.parent_id ? c.parent_id.toString() : null,
                author_name: c.author_name,
                author_email: c.author_email,
                content: c.content,
                ip_address: c.ip_address,
                created_at: c.created_at,
                post_id: c.post_id._id.toString(),
                post_title: c.post_id.title,
                post_slug: c.post_id.slug,
                post_categories: (c.post_id.categories || []).map((cat) => ({ id: cat._id.toString(), name: cat.name }))
            }));
    }

    async deleteComment(id) {
        const deleted = await Comment.findByIdAndDelete(id);
        if (!deleted) throw new AppError('Komentar tidak ditemukan.', 404);
        await Comment.deleteMany({ parent_id: id });
        return true;
    }

    // ========================
    // 6. PENGATURAN TEMA
    // ========================
    async getSettings() {
        const rows = await Setting.find({}, 'key value').lean();
        const settings = {};
        for (const row of rows) {
            settings[row.key] = row.value;
        }
        return settings;
    }

    async updateSettings(data) {
        const allowedKeys = [
            'blog_title',
            'blog_description',
            'theme_mode',
            'primary_color',
            'bg_color',
            'font_family',
            'custom_css'
        ];

        const ops = [];
        for (const key of allowedKeys) {
            if (data[key] !== undefined) {
                ops.push({
                    updateOne: {
                        filter: { key },
                        update: { $set: { value: String(data[key]).trim() } },
                        upsert: true
                    }
                });
            }
        }

        if (ops.length > 0) {
            await Setting.bulkWrite(ops);
        }

        return this.getSettings();
    }
}

module.exports = new BlogService();
