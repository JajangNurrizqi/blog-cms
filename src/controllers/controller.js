const blogService = require('../services/Service');
const catchAsync = require('../utils/catchAsync');
const { recordFailedLogin, clearFailedLogin } = require('../middlewares/authMiddleware');

const getClientIp = (req) => {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
};

// ========================
// AUTENTIKASI & USER
// ========================
exports.login = catchAsync(async (req, res) => {
  const ip = getClientIp(req);
  try {
    const { username, password } = req.body;
    const data = await blogService.login(username, password);
    clearFailedLogin(ip);

    res.cookie('blog_session', data.token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 8 * 60 * 60 * 1000
    });

    res.status(200).json({ status: 'success', data: { user: data.user } });
  } catch (err) {
    recordFailedLogin(ip);
    throw err;
  }
});

exports.logout = (req, res) => {
  res.clearCookie('blog_session', { httpOnly: true, sameSite: 'strict' });
  res.status(200).json({ status: 'success', message: 'Berhasil keluar.' });
};

exports.getMe = (req, res) => {
  res.status(200).json({ status: 'success', data: req.user });
};

exports.getUsers = catchAsync(async (req, res) => {
  const users = await blogService.getAllUsers();
  res.status(200).json({ status: 'success', data: users });
});

exports.createUser = catchAsync(async (req, res) => {
  const { username, password, role } = req.body;
  const user = await blogService.createUser(username, password, role);
  res.status(201).json({ status: 'success', data: user });
});

exports.deleteUser = catchAsync(async (req, res) => {
  await blogService.deleteUser(req.params.id, req.user.id);
  res.status(200).json({ status: 'success', message: 'User berhasil dihapus.' });
});

// ========================
// KATEGORI
// ========================
exports.getCategories = catchAsync(async (req, res) => {
  const categories = await blogService.getAllCategories();
  res.status(200).json({ status: 'success', data: categories });
});

exports.createCategory = catchAsync(async (req, res) => {
  const category = await blogService.createCategory(req.body.name);
  res.status(201).json({ status: 'success', data: category });
});

exports.updateCategory = catchAsync(async (req, res) => {
  const category = await blogService.updateCategory(req.params.id, req.body.name);
  res.status(200).json({ status: 'success', data: category });
});

exports.deleteCategory = catchAsync(async (req, res) => {
  await blogService.deleteCategory(req.params.id);
  res.status(200).json({ status: 'success', message: 'Kategori berhasil dihapus.' });
});

// ========================
// ARTIKEL BLOG
// ========================
exports.getPublicPosts = catchAsync(async (req, res) => {
  const { search, category, tag, page, limit } = req.query;
  const data = await blogService.getPublicPosts({ search, category, tag, page, limit });
  res.status(200).json({ status: 'success', data });
});

exports.getPostBySlug = catchAsync(async (req, res) => {
  const post = await blogService.getPostBySlug(req.params.slug);
  res.status(200).json({ status: 'success', data: post });
});

exports.getAdminPosts = catchAsync(async (req, res) => {
  const posts = await blogService.getAllPostsAdmin();
  res.status(200).json({ status: 'success', data: posts });
});

exports.getPostById = catchAsync(async (req, res) => {
  const post = await blogService.getPostById(req.params.id);
  res.status(200).json({ status: 'success', data: post });
});

exports.uploadEditorImage = catchAsync(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ status: 'error', message: 'Tidak ada gambar yang diunggah.' });
  }
  res.status(200).json({
    status: 'success',
    url: `/uploads/${req.file.filename}`
  });
});

exports.createPost = catchAsync(async (req, res) => {
  const thumbnail = req.file ? `/uploads/${req.file.filename}` : null;
  const post = await blogService.createPost({
    ...req.body,
    thumbnail,
    authorId: req.user.id
  });
  res.status(201).json({ status: 'success', data: post });
});

exports.updatePost = catchAsync(async (req, res) => {
  const updateData = { ...req.body };
  if (req.file) {
    updateData.thumbnail = `/uploads/${req.file.filename}`;
  }
  const post = await blogService.updatePost(req.params.id, updateData);
  res.status(200).json({ status: 'success', data: post });
});

exports.deletePost = catchAsync(async (req, res) => {
  await blogService.deletePost(req.params.id);
  res.status(200).json({ status: 'success', message: 'Artikel berhasil dihapus.' });
});

// ========================
// KOMENTAR & REPLY
// ========================
exports.addComment = catchAsync(async (req, res) => {
  const { parentId, authorName, authorEmail, content } = req.body;
  const ipAddress = getClientIp(req);
  const comment = await blogService.addComment(req.params.postId, {
    parentId,
    authorName,
    authorEmail,
    content,
    ipAddress
  });
  res.status(201).json({ status: 'success', data: comment });
});

exports.getAdminComments = catchAsync(async (req, res) => {
  const comments = await blogService.getAllCommentsAdmin();
  res.status(200).json({ status: 'success', data: comments });
});

exports.deleteComment = catchAsync(async (req, res) => {
  await blogService.deleteComment(req.params.id);
  res.status(200).json({ status: 'success', message: 'Komentar berhasil dihapus.' });
});

// ========================
// PENGATURAN TEMA
// ========================
exports.getSettings = catchAsync(async (req, res) => {
  const settings = await blogService.getSettings();
  res.status(200).json({ status: 'success', data: settings });
});

exports.updateSettings = catchAsync(async (req, res) => {
  const settings = await blogService.updateSettings(req.body);
  res.status(200).json({ status: 'success', data: settings });
});