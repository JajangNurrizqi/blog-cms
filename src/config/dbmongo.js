const mongoose = require('mongoose');
const crypto = require('crypto');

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

// 1. Schema User
const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true, trim: true },
    password: { type: String, required: true },
    role: { type: String, default: 'admin' }
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });

// 2. Schema Category
const categorySchema = new mongoose.Schema({
    name: { type: String, required: true, unique: true, trim: true },
    slug: { type: String, required: true, unique: true }
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });

// 3. Schema Post (Mendukung Multiple Categories & Tags)
const postSchema = new mongoose.Schema({
    title: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    content: { type: String, required: true },
    thumbnail: { type: String, default: null },
    categories: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Category' }],
    tags: { type: String, default: '' },
    status: { type: String, enum: ['published', 'draft'], default: 'published' },
    author_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });

// 4. Schema Comment & Reply
const commentSchema = new mongoose.Schema({
    post_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', required: true, index: true },
    parent_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Comment', default: null, index: true },
    author_name: { type: String, required: true },
    author_email: { type: String, required: true },
    content: { type: String, required: true },
    ip_address: { type: String, required: true }
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } });

const User = mongoose.model('User', userSchema);
const Category = mongoose.model('Category', categorySchema);
const Post = mongoose.model('Post', postSchema);
const Comment = mongoose.model('Comment', commentSchema);

// 5. Schema Setting (Pengaturan Tema & Custom CSS)
const settingSchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true, trim: true },
    value: { type: String, default: '' }
});

const Setting = mongoose.model('Setting', settingSchema);

async function initDB() {
    try {
        const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/blog_cms';
        await mongoose.connect(uri);

        // Seed akun admin default
        const adminExists = await User.findOne({ username: 'admin' });
        if (!adminExists) {
            await User.create({
                username: 'admin',
                password: hashPassword(process.env.ADMIN_PASSWORD),
                role: 'admin'
            });
        }

        // Seed kategori default
        const catCount = await Category.countDocuments();
        if (catCount === 0) {
            await Category.insertMany([
                { name: 'Umum', slug: 'umum' },
                { name: 'Teknologi', slug: 'teknologi' },
                { name: 'Tutorial', slug: 'tutorial' }
            ]);
        }

        // Seed pengaturan tema default
        const defaultSettings = [
            { key: 'blog_title', value: 'Blog Saya' },
            { key: 'blog_description', value: 'Catatan, tutorial, dan pemikiran terbaru.' },
            { key: 'theme_mode', value: 'dark' },
            { key: 'primary_color', value: '#2563eb' },
            { key: 'bg_color', value: '#0a0a0a' },
            { key: 'font_family', value: "'Geist', system-ui, sans-serif" },
            { key: 'custom_css', value: '' }
        ];

        await Setting.bulkWrite(
            defaultSettings.map((item) => ({
                updateOne: {
                    filter: { key: item.key },
                    update: { $setOnInsert: item },
                    upsert: true
                }
            }))
        );


        console.log('Database MongoDB siap digunakan.');
    } catch (error) {
        console.error('Gagal terhubung ke MongoDB:', error);
        process.exit(1);
    }
}

module.exports = { User, Category, Post, Comment, Setting, initDB, hashPassword, verifyPassword };
