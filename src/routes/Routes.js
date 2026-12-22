const express = require('express');
const router = express.Router();
const controller = require('../controllers/controller');
const { protect, loginRateLimiter } = require('../middlewares/authMiddleware');
const uploadThumbnail = require('../middlewares/uploadMiddleware');

// ========================
// 1. RUTE PUBLIK (Tanpa Login)
// ========================
router.post('/auth/login', loginRateLimiter, controller.login);
router.post('/auth/logout', controller.logout);

router.get('/categories', controller.getCategories);
router.get('/posts', controller.getPublicPosts);
router.get('/posts/:slug', controller.getPostBySlug);
router.post('/posts/:postId/comments', controller.addComment);
router.get('/settings', controller.getSettings);

// ========================
// 2. RUTE ADMIN / DASHBOARD (Wajib Login)
// ========================
router.use('/admin', protect);

router.get('/admin/me', controller.getMe);
router.put('/admin/settings', controller.updateSettings);

// Upload Gambar Editor WYSIWYG
router.post('/admin/upload-image', uploadThumbnail, controller.uploadEditorImage);

// Manajemen Kategori
router.post('/admin/categories', controller.createCategory);
router.delete('/admin/categories/:id', controller.deleteCategory);
router.put('/admin/categories/:id', controller.updateCategory);

// Manajemen Artikel Blog
router.get('/admin/posts', controller.getAdminPosts);
router.get('/admin/posts/:id', controller.getPostById);
router.post('/admin/posts', uploadThumbnail, controller.createPost);
router.put('/admin/posts/:id', uploadThumbnail, controller.updatePost);
router.delete('/admin/posts/:id', controller.deletePost);

// Moderasi Komentar
router.get('/admin/comments', controller.getAdminComments);
router.delete('/admin/comments/:id', controller.deleteComment);

// Manajemen Akun Admin
router.get('/admin/users', controller.getUsers);
router.post('/admin/users', controller.createUser);
router.delete('/admin/users/:id', controller.deleteUser);

module.exports = router;
