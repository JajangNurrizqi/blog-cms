let quill;
let hasManualThumbnail = false;
const pendingEditorImages = new Map();
const DEFAULT_THEME = {
    blog_title: 'Blog Saya',
    blog_description: 'Catatan, tutorial, dan pemikiran terbaru.',
    theme_mode: 'dark',
    primary_color: '#2563eb',
    bg_color: '#0a0a0a',
    font_family: "'Geist', system-ui, sans-serif",
    custom_css: ''
};

document.addEventListener('DOMContentLoaded', async () => {
    const isAuthenticated = await API.requireAuth();
    if (!isAuthenticated) return;

    await Utils.ensureBootstrap();

    // 1. Inisialisasi Quill WYSIWYG
    quill = new Quill('#editor-container', {
        theme: 'snow',
        placeholder: 'Tulis artikel lengkap di sini... Klik ikon gambar untuk menyisipkan foto.',
        modules: {
            toolbar: {
                container: [
                    // Jenis Font & Ukuran Teks
                    [{ font: [] }],
                    [{ size: ['small', false, 'large', 'huge'] }], // atau [{ header: [1, 2, 3, 4, 5, 6, false] }]
                    [{ header: [1, 2, 3, 4, 5, 6, false] }],

                    // Gaya Teks Dasar
                    ['bold', 'italic', 'underline', 'strike'],

                    // Warna Teks & Latar Belakang (Highlight)
                    [{ color: [] }, { background: [] }],

                    // Pangkat Atas & Bawah (x², H₂O)
                    [{ script: 'sub' }, { script: 'super' }],

                    // Kutipan & Blok Kode
                    ['blockquote', 'code-block'],

                    // Daftar & Checklist (Khusus Quill v2)
                    [{ list: 'ordered' }, { list: 'bullet' }, { list: 'check' }],

                    // Indentasi & Arah Teks
                    [{ indent: '-1' }, { indent: '+1' }],
                    [{ direction: 'rtl' }],

                    // Perataan Teks (Kiri, Tengah, Kanan, Rata Kanan-Kiri)
                    [{ align: [] }],

                    // Media & Rumus Matematika (Formula butuh library KaTeX)
                    ['link', 'image', 'video', 'formula'],

                    // Hapus Semua Format
                    ['clean']
                ],
                handlers: {
                    image: selectLocalImage
                }
            }
        }
    });

    // Sisipkan preview lokal (data:image/) tanpa langsung mengunggah ke server
    function selectLocalImage() {
        const input = document.createElement('input');
        input.setAttribute('type', 'file');
        input.setAttribute('accept', 'image/*');
        input.click();

        input.onchange = () => {
            const file = input.files[0];
            if (!file) return;

            if (file.size > 3 * 1024 * 1024) {
                Utils.showToast('Ukuran gambar maksimal 3MB.', 'danger');
                return;
            }

            const reader = new FileReader();
            reader.onload = (e) => {
                const dataUrl = e.target.result;
                pendingEditorImages.set(dataUrl, file);

                const range = quill.getSelection(true);
                quill.insertEmbed(range.index, 'image', dataUrl);
                quill.setSelection(range.index + 1);

                if (!hasManualThumbnail) {
                    updateAutoThumbnailPreview();
                }
            };
            reader.readAsDataURL(file);
        };
    }

    // Pantau perubahan editor & bersihkan map jika gambar dihapus
    quill.on('text-change', () => {
        cleanupRemovedImages();
        if (!hasManualThumbnail) {
            updateAutoThumbnailPreview();
        }
    });

    // Klik kotak preview thumbnail untuk memilih file manual
    const dropzone = document.getElementById('thumbnail-dropzone');
    const thumbInput = document.getElementById('thumbnail');

    if (dropzone && thumbInput) {
        dropzone.addEventListener('click', () => thumbInput.click());

        thumbInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                hasManualThumbnail = true;
                setThumbnailPreview(URL.createObjectURL(file));
            }
        });
    }

    // Tombol Logout
    document.getElementById('btn-logout').addEventListener('click', async () => {
        try {
            await API.post('/auth/logout', {});
        } catch { }
        API.clearSession();
        window.location.href = '/admin/login';
    });

    // Muat seluruh data dashboard
    loadCategories();
    initCategoryForm();
    loadAdminPosts();
    loadAdminComments();
    loadThemeSettings();
    UserManager.loadUsers();
    UserManager.initForm();

    // Submit Form Artikel
    document.getElementById('post-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btnSave = document.getElementById('btn-save-post');
        const id = document.getElementById('post-id').value;
        const title = document.getElementById('title').value;
        const status = document.getElementById('status').value;
        const plainText = quill.getText().trim();
        const thumbnailFile = thumbInput?.files[0];

        if (!plainText && !quill.root.querySelector('img')) {
            Utils.showToast('Isi artikel tidak boleh kosong.', 'danger');
            return;
        }

        btnSave.disabled = true;
        const originalBtnText = btnSave.textContent;
        btnSave.textContent = 'Menyimpan...';

        try {
            // 1. Konversi & unggah semua gambar data:image/ yang masih ada di Quill menjadi /uploads/...
            const imgElements = quill.root.querySelectorAll('img');

            for (const img of imgElements) {
                const src = img.getAttribute('src');
                if (src && src.startsWith('data:image/')) {
                    const blob = await (await fetch(src)).blob();
                    const ext = blob.type.split('/')[1] || 'png';
                    const imgForm = new FormData();
                    imgForm.append('thumbnail', blob, `editor-${Date.now()}.${ext}`);

                    const uploadRes = await API.postForm('/admin/upload-image', imgForm);
                    img.setAttribute('src', uploadRes.url);
                }
            }

            // 2. Ambil HTML bersih & susun FormData
            const cleanHtmlContent = quill.root.innerHTML;
            const selectedCats = getSelectedCategoryIds();
            const tags = document.getElementById('tags')?.value || '';

            const formData = new FormData();
            formData.append('title', title);
            formData.append('status', status);
            formData.append('categoryIds', JSON.stringify(selectedCats));
            formData.append('tags', tags);
            formData.append('content', cleanHtmlContent);
            if (thumbnailFile) {
                formData.append('thumbnail', thumbnailFile);
            }

            if (id) {
                await API.putForm(`/admin/posts/${id}`, formData);
                Utils.showToast('Artikel berhasil diperbarui!', 'success');
            } else {
                await API.postForm('/admin/posts', formData);
                Utils.showToast('Artikel baru berhasil diterbitkan!', 'success');
            }

            resetPostForm();
            loadAdminPosts();
            loadCategories();
        } catch (err) {
            Utils.showToast(err.message, 'danger');
        } finally {
            btnSave.disabled = false;
            const isStillEditing = Boolean(document.getElementById('post-id').value);
            btnSave.textContent = isStillEditing ? 'Update Artikel' : 'Simpan Artikel';
        }
    });

    document.getElementById('btn-cancel-edit').addEventListener('click', resetPostForm);
});
function cleanupRemovedImages() {
    const activeSrcs = new Set(
        [...quill.root.querySelectorAll('img')].map((img) => img.getAttribute('src'))
    );
    for (const [dataUrl] of pendingEditorImages) {
        if (!activeSrcs.has(dataUrl)) {
            pendingEditorImages.delete(dataUrl);
        }
    }
}

function setThumbnailPreview(src) {
    const preview = document.getElementById('thumbnail-preview');
    const placeholder = document.getElementById('thumbnail-placeholder');
    if (!preview || !placeholder) return;

    if (src) {
        preview.src = src;
        preview.classList.remove('d-none');
        placeholder.classList.add('d-none');
    } else {
        preview.src = '';
        preview.classList.add('d-none');
        placeholder.classList.remove('d-none');
    }
}

function updateAutoThumbnailPreview() {
    const firstImg = quill.root.querySelector('img');
    setThumbnailPreview(firstImg ? firstImg.getAttribute('src') : null);
}

function getSelectedCategoryIds() {
    const checked = document.querySelectorAll('input[name="categoryIds"]:checked');
    return [...checked].map((cb) => Number(cb.value));
}

function setSelectedCategoryIds(ids = []) {
    const idSet = new Set((ids || []).map(Number));
    document.querySelectorAll('input[name="categoryIds"]').forEach((cb) => {
        cb.checked = idSet.has(Number(cb.value));
    });
}

// // MongoDB
// function getSelectedCategoryIds() {
//   const checked = document.querySelectorAll('input[name="categoryIds"]:checked');
//   return [...checked].map((cb) => String(cb.value));
// }

// function setSelectedCategoryIds(ids = []) {
//   const idSet = new Set((ids || []).map(String));
//   document.querySelectorAll('input[name="categoryIds"]').forEach((cb) => {
//     cb.checked = idSet.has(String(cb.value));
//   });
// }

async function loadCategories() {
    const boxContainer = document.getElementById('category-checkboxes');
    const tbody = document.getElementById('admin-categories-list');

    try {
        const res = await API.get('/categories');
        const categories = res.data;

        // 1. Render checkbox multiple category di form artikel (Bootstrap 6 .form-checkbox)
        if (boxContainer) {
            const prevChecked = getSelectedCategoryIds();
            if (categories.length === 0) {
                boxContainer.innerHTML = `<span class="fg-muted small">Belum ada kategori. Tambahkan di tab Kategori.</span>`;
            } else {
                boxContainer.innerHTML = categories.map(c => `
          <label class="d-inline-flex align-items-center gap-2 small mb-0" style="cursor: pointer;">
            <input class="form-checkbox" type="checkbox" name="categoryIds" value="${c.id}">
            <span>${Utils.escapeHTML(c.name)}</span>
          </label>
        `).join('');
                setSelectedCategoryIds(prevChecked);
            }
        }

        // 2. Render tabel manajemen kategori (dengan tombol Edit & Hapus)
        if (tbody) {
            if (categories.length === 0) {
                tbody.innerHTML = `<tr><td colspan="4" class="text-center text-secondary">Belum ada kategori.</td></tr>`;
            } else {
                tbody.innerHTML = categories.map(c => `
          <tr>
            <td class="fw-semibold">${Utils.escapeHTML(c.name)}</td>
            <td class="small text-secondary font-monospace">${Utils.escapeHTML(c.slug)}</td>
            <td><span class="badge bg-secondary">${c.post_count} artikel</span></td>
            <td class="text-end text-nowrap">
              <button class="btn btn-sm btn-outline-primary me-1" onclick="editCategory(${c.id}, '${Utils.escapeHTML(c.name).replace(/'/g, "\\'")}')">Edit</button>
              <button class="btn btn-sm btn-outline-danger" onclick="deleteCategory(${c.id})">Hapus</button>
            </td>
          </tr>
        `).join('');
            }
        }

    } catch (err) {
        Utils.showToast(err.message, 'danger');
    }
}

function initCategoryForm() {
    const form = document.getElementById('category-form');
    const cancelBtn = document.getElementById('btn-cancel-category');
    if (!form) return;

    if (cancelBtn) {
        cancelBtn.addEventListener('click', resetCategoryForm);
    }

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = document.getElementById('category-id')?.value;
        const nameInput = document.getElementById('new-category-name');
        const btnSave = document.getElementById('btn-save-category');

        btnSave.disabled = true;
        try {
            if (id) {
                await API.put(`/admin/categories/${id}`, { name: nameInput.value });
                Utils.showToast('Kategori berhasil diperbarui!', 'success');
            } else {
                await API.post('/admin/categories', { name: nameInput.value });
                Utils.showToast('Kategori berhasil ditambahkan!', 'success');
            }
            resetCategoryForm();
            loadCategories();
            loadAdminPosts(); // Perbarui badge nama kategori di daftar artikel
        } catch (err) {
            Utils.showToast(err.message, 'danger');
        } finally {
            btnSave.disabled = false;
            const isStillEditing = Boolean(document.getElementById('category-id')?.value);
            btnSave.textContent = isStillEditing ? 'Update Kategori' : 'Tambah Kategori';
        }
    });
}

window.editCategory = (id, name) => {
    document.getElementById('category-id').value = id;
    document.getElementById('new-category-name').value = name;
    document.getElementById('form-category-title').textContent = `Edit Kategori #${id}`;
    document.getElementById('btn-save-category').textContent = 'Update Kategori';
    document.getElementById('btn-cancel-category').classList.remove('d-none');
    document.getElementById('new-category-name').focus();
};

function resetCategoryForm() {
    const form = document.getElementById('category-form');
    if (form) form.reset();
    if (document.getElementById('category-id')) document.getElementById('category-id').value = '';
    if (document.getElementById('form-category-title')) {
        document.getElementById('form-category-title').textContent = 'Tambah Kategori';
    }
    if (document.getElementById('btn-save-category')) {
        document.getElementById('btn-save-category').textContent = 'Tambah Kategori';
    }
    if (document.getElementById('btn-cancel-category')) {
        document.getElementById('btn-cancel-category').classList.add('d-none');
    }
}

async function deleteCategory(id) {
    const ok = await Utils.confirmAction('Hapus kategori ini? Artikel terkait tetap ada namun menjadi tanpa kategori.');
    if (!ok) return;

    try {
        await API.delete(`/admin/categories/${id}`);
        Utils.showToast('Kategori berhasil dihapus.', 'success');
        loadCategories();
        loadAdminPosts();
    } catch (err) {
        Utils.showToast(err.message, 'danger');
    }
}

async function editPost(id) {
    try {
        const res = await API.get(`/admin/posts/${id}`);
        const post = res.data;

        pendingEditorImages.clear();

        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = post.content || '';
        const firstContentImg = tempDiv.querySelector('img')?.getAttribute('src') || null;
        hasManualThumbnail = Boolean(post.thumbnail && post.thumbnail !== firstContentImg);

        document.getElementById('post-id').value = post.id;
        document.getElementById('title').value = post.title;
        document.getElementById('status').value = post.status;
        setSelectedCategoryIds(post.category_ids || []);
        if (document.getElementById('tags')) {
            document.getElementById('tags').value = post.tags || '';
        }
        quill.root.innerHTML = post.content;

        setThumbnailPreview(post.thumbnail || firstContentImg);

        document.getElementById('form-post-title').textContent = `Edit Artikel #${post.id}`;
        document.getElementById('btn-save-post').textContent = 'Update Artikel';
        document.getElementById('btn-cancel-edit').classList.remove('d-none');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
        Utils.showToast(err.message, 'danger');
    }
}

function resetPostForm() {
    pendingEditorImages.clear();
    hasManualThumbnail = false;
    document.getElementById('post-form').reset();
    document.getElementById('post-id').value = '';
    setSelectedCategoryIds([]);
    quill.setContents([]);
    setThumbnailPreview(null);

    document.getElementById('form-post-title').textContent = 'Tulis Artikel Baru';
    document.getElementById('btn-save-post').textContent = 'Simpan Artikel';
    document.getElementById('btn-cancel-edit').classList.add('d-none');
}

async function loadAdminPosts() {
    const tbody = document.getElementById('admin-posts-list');
    if (!tbody) return;

    try {
        const res = await API.get('/admin/posts');
        const posts = res.data;

        if (posts.length === 0) {
            tbody.innerHTML = `<tr><td colspan="4" class="text-center text-secondary">Belum ada artikel.</td></tr>`;
            return;
        }

        tbody.innerHTML = posts.map(p => {
            const catBadges = (p.categories || [])
                .map(c => `<span class="badge bg-light text-dark border me-1">${Utils.escapeHTML(c.name)}</span>`)
                .join('');

            return `
      <tr>
        <td>
          <div class="d-flex align-items-center gap-2">
            ${p.thumbnail ? `<img src="${Utils.escapeHTML(p.thumbnail)}" class="rounded object-fit-cover" style="width: 44px; height: 44px;">` : ''}
            <div>
              <div class="fw-semibold">${Utils.escapeHTML(p.title)}</div>
              <div class="small text-secondary mt-1">
                ${catBadges}
                <span>/${Utils.escapeHTML(p.slug)}</span>
              </div>
            </div>
          </div>
        </td>
        <td>
          <span class="badge ${p.status === 'published' ? 'bg-success' : 'bg-warning text-dark'}">${p.status}</span>
        </td>
        <td class="small text-secondary">${Utils.formatDate(p.created_at)}</td>
        <td class="text-end text-nowrap">
          <button class="btn btn-sm btn-outline-primary me-1" onclick="editPost(${p.id})">Edit</button>
          <button class="btn btn-sm btn-outline-danger" onclick="deletePost(${p.id})">Hapus</button>
        </td>
      </tr>
    `;
        }).join('');
    } catch (err) {
        Utils.showToast(err.message, 'danger');
    }
}

async function deletePost(id) {
    const ok = await Utils.confirmAction('Menghapus artikel juga akan menghapus semua komentarnya. Lanjutkan?');
    if (!ok) return;

    try {
        await API.delete(`/admin/posts/${id}`);
        Utils.showToast('Artikel berhasil dihapus.', 'success');
        loadAdminPosts();
        loadAdminComments();
        loadCategories();
    } catch (err) {
        Utils.showToast(err.message, 'danger');
    }
}

async function loadAdminComments() {
    const tbody = document.getElementById('admin-comments-list');
    if (!tbody) return;

    try {
        const res = await API.get('/admin/comments');
        const comments = res.data;

        if (comments.length === 0) {
            tbody.innerHTML = `<tr><td colspan="4" class="text-center text-secondary py-4">Belum ada komentar masuk.</td></tr>`;
            return;
        }

        // 1. Kelompokkan semua komentar berdasarkan post_id
        const postsMap = new Map();
        for (const c of comments) {
            const key = c.post_id || c.post_title;
            if (!postsMap.has(key)) {
                postsMap.set(key, {
                    id: c.post_id || Math.random().toString(36).slice(2, 7),
                    title: c.post_title || 'Tanpa Judul',
                    slug: c.post_slug || '',
                    categories: c.post_categories || [],
                    items: []
                });
            }
            postsMap.get(key).items.push(c);
        }

        let html = '';

        for (const [, group] of postsMap.entries()) {
            const postComments = group.items;
            const collapseGroupId = `post-comments-${group.id}`;
            const catBadges = group.categories.length > 0
                ? group.categories.map((cat) => `<span class="badge bg-dark-subtle text-dark border ms-1">${Utils.escapeHTML(cat.name)}</span>`).join('')
                : `<span class="badge bg-light text-secondary border ms-1">Tanpa Kategori</span>`;

            // Header artikel dengan tombol Collapse Bootstrap
            html += `
        <tr class="table-light">
          <td colspan="4" class="py-2">
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div class="d-flex align-items-center gap-2 fw-bold small">
                <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" data-bs-toggle="collapse" data-bs-target=".${collapseGroupId}" aria-expanded="true" title="Tampilkan / Sembunyikan Komentar">
                  ▾
                </button>
                <span>📄 <a href="/post/${encodeURIComponent(group.slug)}" target="_blank" class="text-decoration-none text-dark">${Utils.escapeHTML(group.title)}</a></span>
                ${catBadges}
              </div>
              <span class="badge bg-secondary">${postComments.length} komentar</span>
            </div>
          </td>
        </tr>
      `;

            const rootComments = postComments.filter((c) => !c.parent_id);
            const repliesMap = new Map();
            const rootIds = new Set(rootComments.map((c) => c.id));

            for (const c of postComments) {
                if (c.parent_id) {
                    if (!repliesMap.has(c.parent_id)) repliesMap.set(c.parent_id, []);
                    repliesMap.get(c.parent_id).push(c);
                }
            }

            // Render komentar induk & balasannya (terhubung ke class collapse artikel)
            for (const c of rootComments) {
                const replies = (repliesMap.get(c.id) || []).slice().reverse();
                const replyCollapseId = `replies-comment-${c.id}`;

                html += `
          <tr class="collapse ${collapseGroupId}">
            <td>
              <div class="fw-semibold">${Utils.escapeHTML(c.author_name)}</div>
              <div class="small text-secondary">${Utils.escapeHTML(c.author_email || '-')}</div>
              <span class="badge bg-light text-dark border font-monospace">${Utils.escapeHTML(c.ip_address)}</span>
            </td>
            <td class="small">
              <div>${Utils.escapeHTML(c.content)}</div>
              <div class="text-secondary mt-1" style="font-size: 0.72rem;">${Utils.formatDate(c.created_at)}</div>
            </td>
            <td class="small text-secondary">
              ${replies.length > 0
                        ? `<button type="button" class="btn btn-sm btn-outline-primary py-0 px-2" data-bs-toggle="collapse" data-bs-target=".${replyCollapseId}" aria-expanded="false">
                    Lihat / Sembunyikan (${replies.length}/20 reply)
                   </button>`
                        : `<span class="badge bg-light text-secondary border">0/20 reply</span>`
                    }
            </td>
            <td class="text-end text-nowrap">
              <button class="btn btn-sm btn-outline-danger" onclick="deleteComment(${c.id})">Hapus</button>
            </td>
          </tr>
        `;

                // Baris balasan (reply) juga bisa di-collapse per komentar utama maupun ikut tersembunyi saat artikel ditutup
                for (const r of replies) {
                    html += `
            <tr class="collapse ${collapseGroupId} ${replyCollapseId} bg-light bg-opacity-50">
              <td class="ps-4">
                <div class="border-start border-2 border-primary ps-2">
                  <div class="fw-semibold small">↳ ${Utils.escapeHTML(r.author_name)}</div>
                  <div class="small text-secondary">${Utils.escapeHTML(r.author_email || '-')}</div>
                  <span class="badge bg-light text-dark border font-monospace">${Utils.escapeHTML(r.ip_address)}</span>
                </div>
              </td>
              <td class="small">
                <div>${Utils.escapeHTML(r.content)}</div>
                <div class="text-secondary mt-1" style="font-size: 0.72rem;">${Utils.formatDate(r.created_at)}</div>
              </td>
              <td class="small text-secondary">
                <span class="badge bg-info-subtle text-info-emphasis border">Balasan</span>
              </td>
              <td class="text-end text-nowrap">
                <button class="btn btn-sm btn-outline-danger" onclick="deleteComment(${r.id})">Hapus</button>
              </td>
            </tr>
          `;
                }
            }

            // Tangani jika ada reply yatim (induk sudah terhapus)
            for (const c of postComments) {
                if (c.parent_id && !rootIds.has(c.parent_id)) {
                    html += `
            <tr class="collapse ${collapseGroupId}">
              <td class="ps-4">
                <div class="fw-semibold small">↳ ${Utils.escapeHTML(c.author_name)}</div>
                <div class="small text-secondary">${Utils.escapeHTML(c.author_email || '-')}</div>
                <span class="badge bg-light text-dark border font-monospace">${Utils.escapeHTML(c.ip_address)}</span>
              </td>
              <td class="small">
                <div>${Utils.escapeHTML(c.content)}</div>
                <div class="text-secondary mt-1" style="font-size: 0.72rem;">${Utils.formatDate(c.created_at)}</div>
              </td>
              <td class="small text-secondary"><span class="badge bg-secondary">Balasan</span></td>
              <td class="text-end text-nowrap">
                <button class="btn btn-sm btn-outline-danger" onclick="deleteComment(${c.id})">Hapus</button>
              </td>
            </tr>
          `;
                }
            }
        }

        tbody.innerHTML = html;
    } catch (err) {
        Utils.showToast(err.message, 'danger');
    }
}


async function deleteComment(id) {
    const ok = await Utils.confirmAction('Yakin ingin menghapus komentar ini?');
    if (!ok) return;

    try {
        await API.delete(`/admin/comments/${id}`);
        Utils.showToast('Komentar berhasil dihapus.', 'success');
        loadAdminComments();
    } catch (err) {
        Utils.showToast(err.message, 'danger');
    }
}

function applyDashboardTheme(s) {
    if (!s) return;
    const root = document.documentElement;

    if (s.theme_mode === 'light' || s.theme_mode === 'dark') {
        root.setAttribute('data-bs-theme', s.theme_mode);
    }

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

    if (s.blog_title) {
        document.title = `Dashboard Admin - ${s.blog_title}`;
        document.querySelectorAll('.navbar-brand').forEach((el) => {
            el.textContent = `Admin Panel - ${s.blog_title}`;
        });
    }
    // Terapkan Custom CSS secara instan
    // let customStyleEl = document.getElementById('user-custom-css');
    // if (!customStyleEl) {
    //     customStyleEl = document.createElement('style');
    //     customStyleEl.id = 'user-custom-css';
    //     document.head.appendChild(customStyleEl);
    // }
    // customStyleEl.textContent = s.custom_css || '';
}

async function loadThemeSettings() {
    const form = document.getElementById('theme-settings-form');
    if (!form) return;

    try {
        const res = await API.get('/settings');
        const s = { ...DEFAULT_THEME, ...(res.data || {}) };

        document.getElementById('set-blog-title').value = s.blog_title;
        document.getElementById('set-blog-desc').value = s.blog_description;
        if (document.getElementById('set-theme-mode')) {
            document.getElementById('set-theme-mode').value = s.theme_mode;
        }
        document.getElementById('set-primary-color').value = s.primary_color;
        document.getElementById('set-bg-color').value = s.bg_color;
        document.getElementById('set-font-family').value = s.font_family;
        if (document.getElementById('set-custom-css')) {
            document.getElementById('set-custom-css').value = s.custom_css || '';
        }
        applyDashboardTheme(s);
        localStorage.setItem('blog_theme_settings', JSON.stringify(s));
    } catch (err) {
        Utils.showToast(err.message, 'danger');
    }
}

// Otomatis sesuaikan rekomendasi warna latar saat admin mengganti Dark/Light mode
document.getElementById('set-theme-mode')?.addEventListener('change', (e) => {
    const bgInput = document.getElementById('set-bg-color');
    if (!bgInput) return;
    bgInput.value = e.target.value === 'light' ? '#ffffff' : '#0a0a0a';
});

// Simpan Perubahan Tema & Terapkan Langsung ke Dashboard
document.getElementById('theme-settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btnSubmit = e.target.querySelector('button[type="submit"]');
    if (btnSubmit) btnSubmit.disabled = true;

    try {
        const payload = {
            blog_title: document.getElementById('set-blog-title').value,
            blog_description: document.getElementById('set-blog-desc').value,
            theme_mode: document.getElementById('set-theme-mode')?.value || 'dark',
            primary_color: document.getElementById('set-primary-color').value,
            bg_color: document.getElementById('set-bg-color').value,
            custom_css: document.getElementById('set-custom-css')?.value || '',
            font_family: document.getElementById('set-font-family').value
        };

        await API.put('/admin/settings', payload);
        applyDashboardTheme(payload);
        localStorage.setItem('blog_theme_settings', JSON.stringify(payload));
        Utils.showToast('Pengaturan tema berhasil disimpan!', 'success');
    } catch (err) {
        Utils.showToast(err.message, 'danger');
    } finally {
        if (btnSubmit) btnSubmit.disabled = false;
    }
});

// Reset ke Tema Default & Terapkan Langsung
document.getElementById('btn-reset-theme')?.addEventListener('click', async () => {
    const ok = await Utils.confirmAction('Kembalikan seluruh pengaturan tampilan ke bawaan awal?');
    if (!ok) return;

    try {
        await API.put('/admin/settings', DEFAULT_THEME);
        await loadThemeSettings();
        Utils.showToast('Tema berhasil dikembalikan ke default!', 'success');
    } catch (err) {
        Utils.showToast(err.message, 'danger');
    }
});
