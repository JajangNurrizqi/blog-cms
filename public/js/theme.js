const ThemeLoader = {
  async apply() {
    const cached = localStorage.getItem('blog_theme_settings');
    if (cached) {
      try { this.renderStyles(JSON.parse(cached)); } catch {}
    }

    try {
      const res = await fetch('/api/settings?t=' + Date.now());
      const json = await res.json();
      if (json.status === 'success' && json.data) {
        localStorage.setItem('blog_theme_settings', JSON.stringify(json.data));
        this.renderStyles(json.data);
      }
    } catch (err) {
      console.error('Gagal memuat tema:', err);
    }
  },

  renderStyles(s) {
    if (!s) return;
    const root = document.documentElement;

    let activeTheme = s.theme_mode || 'light';
    if (activeTheme === 'auto') {
      activeTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    root.setAttribute('data-bs-theme', activeTheme);

    if (s.primary_color) {
      root.style.setProperty('--bs-primary', s.primary_color);
      root.style.setProperty('--bs-link-color', s.primary_color);
      root.style.setProperty('--bs-link-hover-color', s.primary_color);

      let btnStyle = document.getElementById('dynamic-primary-btn');
      if (!btnStyle) {
        btnStyle = document.createElement('style');
        btnStyle.id = 'dynamic-primary-btn';
        document.head.appendChild(btnStyle);
      }
      btnStyle.textContent = `
        .btn-primary {
          --bs-btn-bg: ${s.primary_color};
          --bs-btn-border-color: ${s.primary_color};
          --bs-btn-hover-bg: ${s.primary_color};
          --bs-btn-hover-border-color: ${s.primary_color};
          --bs-btn-active-bg: ${s.primary_color};
          --bs-btn-active-border-color: ${s.primary_color};
        }
        .text-primary { color: ${s.primary_color} !important; }
        .bg-primary { background-color: ${s.primary_color} !important; }
        .border-primary { border-color: ${s.primary_color} !important; }
      `;
    }

    if (s.font_family) {
      root.style.setProperty('--bs-body-font-family', s.font_family);
    }

    const updateTexts = () => {
      if (s.site_title) {
        document.querySelectorAll('.site-title-brand').forEach(el => el.textContent = s.site_title);
        if (document.title.includes('Blog Saya')) {
          document.title = document.title.replace('Blog Saya', s.site_title);
        }
      }
      if (s.site_tagline) {
        document.querySelectorAll('.site-tagline-brand').forEach(el => el.textContent = s.site_tagline);
      }
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', updateTexts);
    } else {
      updateTexts();
    }

    let customStyleTag = document.getElementById('custom-admin-css');
    if (!customStyleTag) {
      customStyleTag = document.createElement('style');
      customStyleTag.id = 'custom-admin-css';
      document.head.appendChild(customStyleTag);
    }
    customStyleTag.textContent = s.custom_css || '';
  }
};

ThemeLoader.apply();
