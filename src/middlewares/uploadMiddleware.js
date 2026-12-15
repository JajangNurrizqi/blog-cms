const multer = require('multer');
const path = require('path');
const fs = require('fs');
const AppError = require('../utils/AppError');

// Menggunakan process.cwd() agar selalu mengarah ke folder root proyek: <root>/public/uploads
const uploadDir = path.join(process.cwd(), 'public', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `thumb-${uniqueSuffix}${ext}`);
  }
});

const fileFilter = (req, file, cb) => {
  const allowed = /jpeg|jpg|png|webp|gif/;
  const isExtValid = allowed.test(path.extname(file.originalname).toLowerCase());
  const isMimeValid = allowed.test(file.mimetype);

  if (isExtValid && isMimeValid) {
    cb(null, true);
  } else {
    cb(new AppError('Hanya file gambar (JPG, PNG, WEBP, GIF) yang diperbolehkan.', 400), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 3 * 1024 * 1024,   // Maksimal ukuran file gambar: 3MB
    fieldSize: 10 * 1024 * 1024  // Maksimal ukuran teks field form: 10MB
  }
}).any();

const uploadThumbnail = (req, res, next) => {
  upload(req, res, (err) => {
    if (err) {
      return next(new AppError(err.message || 'Gagal mengunggah gambar.', 400));
    }
    // Petakan file pertama ke req.file agar controller tetap konsisten
    if (req.files && req.files.length > 0) {
      req.file = req.files[0];
    }
    next();
  });
};

module.exports = uploadThumbnail;
