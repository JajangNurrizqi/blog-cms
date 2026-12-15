const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Terjadi kesalahan pada server.';

  // Tangkap error Unique Constraint PostgreSQL/PGlite (kode 23505)
  if (err.code === '23505') {
    statusCode = 400;
    if (err.message.includes('comments_post_id_ip_address_key')) {
      message = 'Anda sudah memberikan komentar pada artikel ini.';
    } else if (err.message.includes('posts_slug_key')) {
      message = 'Judul artikel sudah digunakan, silakan gunakan judul lain.';
    } else if (err.message.includes('users_username_key')) {
      message = 'Username sudah terdaftar.';
    }
  }

  res.status(statusCode).json({
    status: 'error',
    message
  });
};

module.exports = errorHandler;
