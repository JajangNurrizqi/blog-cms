const API = {
  baseURL: '/api',

  setUser(user) {
    localStorage.setItem('blog_user', JSON.stringify(user));
  },

  clearSession() {
    localStorage.removeItem('blog_user');
  },

  getUser() {
    const user = localStorage.getItem('blog_user');
    return user ? JSON.parse(user) : null;
  },

  // Verifikasi sesi HttpOnly Cookie langsung ke server
  async requireAuth() {
    try {
      const res = await this.get('/admin/me');
      if (res && res.data) {
        this.setUser(res.data);
      }
      return true;
    } catch {
      this.clearSession();
      window.location.href = '/admin/login';
      return false;
    }
  },

  // Fungsi request utama (otomatis menyertakan HttpOnly Cookie)
  async request(endpoint, options = {}) {
    const isFormData = options.body instanceof FormData;
    const headers = { ...options.headers };

    if (isFormData) {
      delete headers['Content-Type'];
    } else if (!headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(`${this.baseURL}${endpoint}`, {
      ...options,
      headers,
      credentials: 'same-origin' // Wajib agar HttpOnly Cookie terkirim & tersimpan
    });

    const result = await response.json();

    // Auto-redirect jika sesi kadaluarsa atau tidak valid
    if (response.status === 401 && !endpoint.includes('/auth/login')) {
      this.clearSession();
      if (!window.location.pathname.endsWith('/login')) {
        window.location.href = '/admin/login';
      }
      throw new Error(result.message || 'Sesi berakhir. Silakan login kembali.');
    }

    if (!response.ok) {
      throw new Error(result.message || 'Terjadi kesalahan pada permintaan.');
    }

    return result;
  },

  get(endpoint) {
    return this.request(endpoint, { method: 'GET' });
  },

  post(endpoint, body) {
    return this.request(endpoint, {
      method: 'POST',
      body: JSON.stringify(body)
    });
  },

  put(endpoint, body) {
    return this.request(endpoint, {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  },

  postForm(endpoint, formData) {
    return this.request(endpoint, {
      method: 'POST',
      body: formData
    });
  },

  putForm(endpoint, formData) {
    return this.request(endpoint, {
      method: 'PUT',
      body: formData
    });
  },

  delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  }
};
