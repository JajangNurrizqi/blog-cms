async function applyCustomTheme() {
  try {
    const res = await fetch('/api/settings');
    const json = await res.json();
    if (json.status !== 'success' || !json.data) return;

    let customStyleEl = document.getElementById('user-custom-css');
    const s = json.data;
    const root = document.documentElement;

    // 1. Terapkan Mode Gelap / Terang Bootstrap v6
    if (s.theme_mode === 'light' || s.theme_mode === 'dark') {
      root.setAttribute('data-bs-theme', s.theme_mode);
    }

    // 2. Terapkan Warna & Font ke variabel Bootstrap v6
    if (s.primary_color) {
      root.style.setProperty('--bs-primary-base', s.primary_color);
      root.style.setProperty('--bs-primary-bg', s.primary_color);
      root.style.setProperty('--bs-primary-fg', s.primary_color);
      root.style.setProperty('--bs-link-color', s.primary_color);
    }

    if (s.bg_color) {
      root.style.setProperty('--bs-bg-body', s.bg_color);
    }

    if (s.font_family) {
      root.style.setProperty('--bs-body-font-family', s.font_family);
    }

    // 3. Perbarui Judul & Deskripsi Blog
    if (s.blog_title) {
      if (document.title.includes(' - ')) {
        const prefix = document.title.split(' - ')[0];
        document.title = `${prefix} - ${s.blog_title}`;
      } else {
        document.title = s.blog_title;
      }

      document.querySelectorAll('.navbar-brand').forEach((el) => {
        el.textContent = s.blog_title;
      });
    }

    if (s.blog_description) {
      const headerDesc = document.querySelector('main header p.text-secondary');
      if (headerDesc) {
        headerDesc.textContent = s.blog_description;
      }
    }

    // apply custom css
    if (!customStyleEl) {
      customStyleEl = document.createElement('style');
      customStyleEl.id = 'user-custom-css';
      document.head.appendChild(customStyleEl);
    }
    customStyleEl.textContent = s.custom_css || '';

  } catch (err) {
    console.error('Gagal memuat tema kustom:', err);
  }
}

document.addEventListener('DOMContentLoaded', applyCustomTheme);
