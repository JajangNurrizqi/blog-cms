require('dotenv').config();
const path = require('path');
const { PGlite } = require('@electric-sql/pglite');
const mongoose = require('mongoose');

// Definisi skema sementara untuk proses migrasi
const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    role: { type: String, default: 'admin' }
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });

const categorySchema = new mongoose.Schema({
    name: { type: String, required: true, unique: true },
    slug: { type: String, required: true, unique: true }
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });

const postSchema = new mongoose.Schema({
    title: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    content: { type: String, required: true },
    thumbnail: { type: String, default: null },
    categories: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Category' }],
    tags: { type: String, default: '' },
    status: { type: String, default: 'published' },
    author_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });

const commentSchema = new mongoose.Schema({
    post_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', required: true },
    parent_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Comment', default: null },
    author_name: { type: String, required: true },
    author_email: { type: String, required: true },
    content: { type: String, required: true },
    ip_address: { type: String, required: true }
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });

const User = mongoose.model('User', userSchema);
const Category = mongoose.model('Category', categorySchema);
const Post = mongoose.model('Post', postSchema);
const Comment = mongoose.model('Comment', commentSchema);

// migrasi settings
const settingSchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true },
    value: { type: String, default: '' }
});
const Setting = mongoose.model('Setting', settingSchema);

async function runMigration() {
    const pgPath = process.env.DB_PATH || path.join(process.cwd(), 'pgdata');
    const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/blog_cms';

    console.log('1. Membuka database lokal PGlite...');
    const pg = new PGlite(pgPath);

    console.log('2. Menghubungkan ke MongoDB...');
    await mongoose.connect(mongoUri);

    try {
        // Peta ID lama (Number) -> ObjectId MongoDB baru
        const userIdMap = new Map();
        const catIdMap = new Map();
        const postIdMap = new Map();
        const commentIdMap = new Map();

        // --- MIGRASI USERS ---
        const pgUsers = (await pg.query('SELECT * FROM users ORDER BY id ASC')).rows;
        for (const u of pgUsers) {
            let doc = await User.findOne({ username: u.username });
            if (!doc) {
                doc = await User.create({
                    username: u.username,
                    password: u.password,
                    role: u.role,
                    created_at: u.created_at
                });
            }
            userIdMap.set(u.id, doc._id);
        }
        console.log(`✔ Users termigrasi: ${pgUsers.length}`);

        // --- MIGRASI CATEGORIES ---
        const pgCategories = (await pg.query('SELECT * FROM categories ORDER BY id ASC')).rows;
        for (const c of pgCategories) {
            let doc = await Category.findOne({ slug: c.slug });
            if (!doc) {
                doc = await Category.create({
                    name: c.name,
                    slug: c.slug,
                    created_at: c.created_at
                });
            }
            catIdMap.set(c.id, doc._id);
        }
        console.log(`✔ Categories termigrasi: ${pgCategories.length}`);

        // --- MIGRASI POSTS & RELASI KATEGORI ---
        const pgPosts = (await pg.query('SELECT * FROM posts ORDER BY id ASC')).rows;
        let pgPostCats = [];
        try {
            pgPostCats = (await pg.query('SELECT * FROM post_categories')).rows;
        } catch { }

        for (const p of pgPosts) {
            const mappedCatIds = pgPostCats
                .filter((pc) => pc.post_id === p.id)
                .map((pc) => catIdMap.get(pc.category_id))
                .filter(Boolean);

            // Fallback jika masih memakai kolom tunggal category_id lama
            if (mappedCatIds.length === 0 && p.category_id && catIdMap.has(p.category_id)) {
                mappedCatIds.push(catIdMap.get(p.category_id));
            }

            let doc = await Post.findOne({ slug: p.slug });
            if (!doc) {
                doc = await Post.create({
                    title: p.title,
                    slug: p.slug,
                    content: p.content,
                    thumbnail: p.thumbnail || null,
                    categories: mappedCatIds,
                    tags: p.tags || '',
                    status: p.status || 'published',
                    author_id: userIdMap.get(p.author_id) || null,
                    created_at: p.created_at,
                    updated_at: p.updated_at || p.created_at
                });
            }
            postIdMap.set(p.id, doc._id);
        }
        console.log(`✔ Posts termigrasi: ${pgPosts.length}`);

        // --- MIGRASI COMMENTS (UTAMA DULU, LALU REPLY) ---
        const pgComments = (await pg.query('SELECT * FROM comments ORDER BY id ASC')).rows;
        const rootComments = pgComments.filter((c) => !c.parent_id);
        const replyComments = pgComments.filter((c) => c.parent_id);

        for (const c of rootComments) {
            const targetPostId = postIdMap.get(c.post_id);
            if (!targetPostId) continue;

            const doc = await Comment.create({
                post_id: targetPostId,
                parent_id: null,
                author_name: c.author_name,
                author_email: c.author_email || 'migrated@local.test',
                content: c.content,
                ip_address: c.ip_address,
                created_at: c.created_at
            });
            commentIdMap.set(c.id, doc._id);
        }

        for (const r of replyComments) {
            const targetPostId = postIdMap.get(r.post_id);
            const targetParentId = commentIdMap.get(r.parent_id);
            if (!targetPostId || !targetParentId) continue;

            await Comment.create({
                post_id: targetPostId,
                parent_id: targetParentId,
                author_name: r.author_name,
                author_email: r.author_email || 'migrated@local.test',
                content: r.content,
                ip_address: r.ip_address,
                created_at: r.created_at
            });
        }
        console.log(`✔ Comments & Replies termigrasi: ${pgComments.length}`);

        // --- MIGRASI SETTINGS ---
        try {
            const pgSettings = (await pg.query('SELECT key, value FROM settings')).rows;
            for (const s of pgSettings) {
                await Setting.updateOne(
                    { key: s.key },
                    { $set: { value: s.value } },
                    { upsert: true }
                );
            }
            console.log(`✔ Settings termigrasi: ${pgSettings.length}`);
        } catch { }

        console.log('\n🎉 Migrasi dari PGlite ke MongoDB selesai dengan sukses!');
    } catch (err) {
        console.error('Terjadi kesalahan saat migrasi:', err);
    } finally {
        await pg.close();
        await mongoose.disconnect();
    }
}

runMigration();
