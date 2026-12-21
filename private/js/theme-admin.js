const ThemeManager = {
    async loadSettings() {
        const form = document.getElementById('theme-settings-form');
        if (!form) return;

        try {
            const res = await API.get('/settings');
            const s = res.data || {};

            document.getElementById('set-site-title').value = s.site_title || 'Blog Saya';
            document.getElementById('set-site-tagline').value = s.site_tagline || '';
            document.getElementById('set-primary-color').value = s.primary_color || '#0d6efd';
            document.getElementById('set-theme-mode').value = s.theme_mode || 'light';
            document.getElementById('set-font-family').value = s.font_family || 'system-ui, -apple-system, sans-serif';
            document.getElementById('set-custom-css').value = s.custom_css || '';
        } catch (err) {
            Utils.showToast('Gagal memuat pengaturan tema: ' + err.message, 'danger');
        }
    },

    initForm() {
        const form = document.getElementById('theme-settings-form');
        if (!form) return;

        // Live Preview saat warna/mode/font diubah sebelum disimpan
        ['set-primary-color', 'set-theme-mode', 'set-font-family', 'set-custom-css'].forEach(id => {
            document.getElementById(id)?.addEventListener('input', () => {
                ThemeLoader.renderStyles({
                    site_title: document.getElementById('set-site-title').value,
                    site_tagline: document.getElementById('set-site-tagline').value,
                    primary_color: document.getElementById('set-primary-color').value,
                    theme_mode: document.getElementById('set-theme-mode').value,
                    font_family: document.getElementById('set-font-family').value,
                    custom_css: document.getElementById('set-custom-css').value
                });
            });
        });

        // Simpan ke Database
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const payload = {
                site_title: document.getElementById('set-site-title').value,
                site_tagline: document.getElementById('set-site-tagline').value,
                primary_color: document.getElementById('set-primary-color').value,
                theme_mode: document.getElementById('set-theme-mode').value,
                font_family: document.getElementById('set-font-family').value,
                custom_css: document.getElementById('set-custom-css').value
            };

            try {
                const res = await API.put('/admin/settings', payload);
                localStorage.setItem('blog_theme_settings', JSON.stringify(res.data));
                ThemeLoader.renderStyles(res.data);
                Utils.showToast('Pengaturan tema berhasil disimpan!', 'success');
            } catch (err) {
                Utils.showToast(err.message, 'danger');
            }
        });
    }
};
