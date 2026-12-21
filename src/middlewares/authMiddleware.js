const crypto = require('crypto');
const AppError = require('../utils/AppError');

const SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  throw new Error('FATAL: JWT_SECRET belum diatur di file .env!');
}
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // Token berlaku 8 jam

// 1. Membuat token bertanda tangan dengan masa kedaluwarsa (exp)
const generateToken = (payload) => {
  const fullPayload = {
    ...payload,
    exp: Date.now() + TOKEN_TTL_MS
  };
  const data = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  return `${data}.${signature}`;
};

// Helper membaca cookie dari header req.headers.cookie tanpa paket tambahan
const parseCookies = (cookieHeader = '') => {
  return cookieHeader.split(';').reduce((acc, part) => {
    const [key, ...val] = part.trim().split('=');
    if (key) acc[key] = decodeURIComponent(val.join('='));
    return acc;
  }, {});
};

// 2. Middleware Proteksi Rute Admin (Cek HttpOnly Cookie atau Bearer Header)
const protect = (req, res, next) => {
  const cookies = parseCookies(req.headers.cookie);
  let token = cookies.blog_session;

  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return next(new AppError('Akses ditolak. Silakan login terlebih dahulu.', 401));
  }

  const [data, signature] = token.split('.');
  if (!data || !signature) {
    return next(new AppError('Format sesi tidak valid.', 401));
  }

  const expectedSignature = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSignature);

  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return next(new AppError('Sesi tidak valid atau telah dimodifikasi.', 401));
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
  } catch (err) {
    return next(new AppError('Data sesi rusak atau tidak valid.', 401));
  }

  if (!payload.exp || Date.now() > payload.exp) {
    return next(new AppError('Sesi Anda telah berakhir. Silakan login kembali.', 401));
  }

  req.user = payload;
  next();
};

// 3. Rate Limiter Anti Brute-Force (Maks 5 kali percobaan login dalam 15 menit per IP)
const loginAttempts = new Map();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

const loginRateLimiter = (req, res, next) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const record = loginAttempts.get(ip);

  if (record) {
    if (now > record.resetTime) {
      loginAttempts.delete(ip);
    } else if (record.count >= MAX_ATTEMPTS) {
      const sisaMenit = Math.ceil((record.resetTime - now) / 60000);
      return next(new AppError(`Terlalu banyak percobaan login gagal. Coba lagi dalam ${sisaMenit} menit.`, 429));
    }
  }
  next();
};

const recordFailedLogin = (ip) => {
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (!record || now > record.resetTime) {
    loginAttempts.set(ip, { count: 1, resetTime: now + WINDOW_MS });
  } else {
    record.count += 1;
  }
};

const clearFailedLogin = (ip) => {
  loginAttempts.delete(ip);
};

module.exports = {
  generateToken,
  protect,
  loginRateLimiter,
  recordFailedLogin,
  clearFailedLogin
};
