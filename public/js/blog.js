let currentSearch = '';
let currentCategory = '';
let currentTag = '';
let currentPage = 1;
let activePostId = null;

document.addEventListener('DOMContentLoaded', () => {
    const postsContainer = document.getElementById('posts-container');
    const postDetail = document.getElementById('post-detail');

    if (postsContainer) {
        const pathParts = window.location.pathname.split('/').filter(Boolean);
        if (pathParts[0] === 'category' && pathParts[1]) {
            currentCategory = decodeURIComponent(pathParts[1]);
        } else if (pathParts[0] === 'tag' && pathParts[1]) {
            currentTag = decodeURIComponent(pathParts[1]);
        }

        const searchForm = document.getElementById('search-form');
        searchForm.addEventListener('submit', (e) => {
            e.preventDefault();
            currentSearch = document.getElementById('search-input').value;
            currentPage = 1;
            loadPublicPosts();
        });

        // Dukung tombol Back/Forward browser saat filter kategori/tag berubah
        window.addEventListener('popstate', () => {
            const parts = window.location.pathname.split('/').filter(Boolean);
            currentCategory = parts[0] === 'category' && parts[1] ? decodeURIComponent(parts[1]) : '';
            currentTag = parts[0] === 'tag' && parts[1] ? decodeURIComponent(parts[1]) : '';
            currentPage = 1;
            loadCategoriesBar();
            loadPublicPosts();
        });

        loadCategoriesBar();
        loadPublicPosts();
    }

    if (postDetail) {
        loadSinglePost();
    }
});

async function loadCategoriesBar() {
    const bar = document.getElementById('categories-bar');
    if (!bar) return;

    try {
        const res = await API.get('/categories');
        const categories = res.data;

        const allActive = !currentCategory ? 'btn-dark' : 'btn-outline-secondary';
        let html = `<button type="button" class="btn btn-sm rounded-pill ${allActive}" onclick="filterByCategory('')">Semua</button>`;

        html += categories.map(cat => {
            const isActive = currentCategory === cat.slug ? 'btn-dark' : 'btn-outline-secondary';
            return `
        <button type="button" class="btn btn-sm rounded-pill ${isActive}" onclick="filterByCategory('${Utils.escapeHTML(cat.slug)}')">
          ${Utils.escapeHTML(cat.name)} <span class="badge bg-secondary ms-1">${cat.post_count}</span>
        </button>
      `;
        }).join('');

        bar.innerHTML = html;
    } catch { }
}

window.filterByCategory = (slug) => {
    currentCategory = slug;
    currentTag = '';
    currentPage = 1;
    window.history.pushState({}, '', slug ? `/category/${encodeURIComponent(slug)}` : '/');
    loadCategoriesBar();
    loadPublicPosts();
};

window.filterByTag = (tag) => {
    currentTag = tag;
    currentCategory = '';
    currentPage = 1;
    window.history.pushState({}, '', tag ? `/tag/${encodeURIComponent(tag)}` : '/');
    loadCategoriesBar();
    loadPublicPosts();
};

async function loadPublicPosts() {
    const container = document.getElementById('posts-container');
    const filterInfo = document.getElementById('active-filter-info');

    if (filterInfo) {
        if (currentTag) {
            filterInfo.className = 'mb-3 d-flex align-items-center gap-2';
            filterInfo.innerHTML = `
        <span class="small text-secondary">Menampilkan tag:</span>
        <span class="badge bg-primary">#${Utils.escapeHTML(currentTag)}</span>
        <button type="button" class="btn btn-sm btn-link text-danger p-0 text-decoration-none" onclick="filterByTag('')">Reset Tag</button>
      `;
        } else {
            filterInfo.className = 'd-none';
        }
    }

    try {
        const query = `?search=${encodeURIComponent(currentSearch)}&category=${encodeURIComponent(currentCategory)}&tag=${encodeURIComponent(currentTag)}&page=${currentPage}&limit=5`;
        const res = await API.get(`/posts${query}`);
        const { posts, pagination } = res.data;

        if (posts.length === 0) {
            container.innerHTML = `<div class="alert alert-light border text-center">Tidak ada artikel yang ditemukan.</div>`;
            renderPagination(pagination);
            return;
        }

        container.innerHTML = posts.map(post => {
            let thumb = post.thumbnail;
            if (!thumb && post.content) {
                const match = post.content.match(/<img[^>]+src=["']([^"']+)["']/i);
                if (match) thumb = match[1];
            }

            const cleanExcerpt = Utils.stripMarkdown(post.excerpt);
            const tagsList = post.tags
                ? post.tags.split(',').map(t => t.trim()).filter(Boolean)
                : [];
            const catBadges = (post.categories || [])
                .map(c => `<span class="badge bg-dark-subtle text-dark border" style="cursor:pointer;" onclick="filterByCategory('${Utils.escapeHTML(c.slug)}')">${Utils.escapeHTML(c.name)}</span>`)
                .join('');

            return `
      <div class="card shadow-sm overflow-hidden">
        ${thumb ? `<img src="${Utils.escapeHTML(thumb)}" class="card-img-top w-100" style="height: 260px; object-fit: cover;" alt="Thumbnail">` : ''}
        <div class="card-body p-4">
          <div class="d-flex flex-wrap align-items-center gap-2 text-secondary small mb-2">
            ${catBadges}
            <span>Oleh <strong>${Utils.escapeHTML(post.author || 'Admin')}</strong> • ${Utils.formatDate(post.created_at)}</span>
          </div>
          <h2 class="card-title h4 fw-bold">
            <a href="/post/${encodeURIComponent(post.slug)}" class="text-decoration-none text-dark">
              ${Utils.escapeHTML(post.title)}
            </a>
          </h2>
          ${cleanExcerpt ? `<p class="card-text text-secondary">${Utils.escapeHTML(cleanExcerpt)}...</p>` : ''}
          ${tagsList.length > 0 ? `
            <div class="d-flex flex-wrap gap-1 mb-3">
              ${tagsList.map(t => `<span class="badge bg-body text-secondary border" style="cursor:pointer;" onclick="filterByTag('${Utils.escapeHTML(t)}')">#${Utils.escapeHTML(t)}</span>`).join('')}
            </div>
          ` : ''}
          <a href="/post/${encodeURIComponent(post.slug)}" class="btn btn-sm btn-primary">Baca Selengkapnya →</a>
        </div>
      </div>
    `;
        }).join('');

        renderPagination(pagination);
    } catch (err) {
        Utils.showToast(err.message, 'danger');
        container.innerHTML = '';
    }
}

function renderPagination({ page, totalPages }) {
    const nav = document.getElementById('pagination-container');
    if (!nav || totalPages <= 1) {
        if (nav) nav.innerHTML = '';
        return;
    }

    let html = `
    <li class="page-item ${page <= 1 ? 'disabled' : ''}">
      <button class="page-link" onclick="changePage(${page - 1})">Sebelumnya</button>
    </li>
  `;

    for (let i = 1; i <= totalPages; i++) {
        html += `
      <li class="page-item ${i === page ? 'active' : ''}">
        <button class="page-link" onclick="changePage(${i})">${i}</button>
      </li>
    `;
    }

    html += `
    <li class="page-item ${page >= totalPages ? 'disabled' : ''}">
      <button class="page-link" onclick="changePage(${page + 1})">Berikutnya</button>
    </li>
  `;
    nav.innerHTML = html;
}

window.changePage = (newPage) => {
    currentPage = newPage;
    loadPublicPosts();
    window.scrollTo({ top: 0, behavior: 'smooth' });
};
function getCurrentPostSlug() {
    const pathParts = window.location.pathname.split('/').filter(Boolean);
    if (pathParts[0] === 'post' && pathParts[1]) {
        return decodeURIComponent(pathParts[1]);
    }
    return Utils.getQueryParam('slug');
}

async function loadSinglePost() {
    const slug = getCurrentPostSlug();
    const postDetail = document.getElementById('post-detail');
    const commentsSection = document.getElementById('comments-section');

    if (!slug) {
        window.location.replace('/404?type=post');
        return;
    }

    // Jika artikel sudah dirender oleh Server (SSR)
    if (postDetail && postDetail.dataset.ssr === 'true') {
        const postId = postDetail.dataset.postId;
        activePostId = postId;

        const contentEl = document.getElementById('post-raw-content');
        if (contentEl && window.Utils?.renderMarkdown) {
            contentEl.innerHTML = Utils.renderMarkdown(contentEl.innerHTML);
        }
        if (window.Prism) {
            window.Prism.highlightAll();
        }

        // Ambil komentar secara asinkron agar halaman utama langsung tampil instan
        try {
            const res = await API.get(`/posts/${encodeURIComponent(slug)}`);
            commentsSection.classList.remove('d-none');
            renderComments(res.data.comments || []);
            setupCommentForm(postId);
        } catch (err) {
            Utils.showToast(err.message, 'danger');
        }
        return;
    }

    try {
        const res = await API.get(`/posts/${encodeURIComponent(slug)}`);
        const post = res.data;
        activePostId = post.id;

        // Ambil nama blog dinamis dari cache tema atau judul halaman saat ini
        let blogTitle = 'Blog Saya';
        try {
            const cached = JSON.parse(localStorage.getItem('blog_theme_settings') || 'null');
            if (cached?.blog_title) blogTitle = cached.blog_title;
            else if (document.title.includes(' - ')) blogTitle = document.title.split(' - ').pop();
        } catch {}

        document.title = `${post.title} - ${blogTitle}`;

        const tagsList = post.tags
            ? post.tags.split(',').map(t => t.trim()).filter(Boolean)
            : [];

        const catBadges = (post.categories || [])
            .map(c => `<a href="/category/${encodeURIComponent(c.slug)}" class="badge bg-dark-subtle text-dark border text-decoration-none me-1">${Utils.escapeHTML(c.name)}</a>`)
            .join('');

        postDetail.innerHTML = `
      ${post.thumbnail ? `<img src="${Utils.escapeHTML(post.thumbnail)}" class="w-100" style="height: 260px; object-fit: cover;" alt="Thumbnail">` : ''}
      <div class="p-4 p-md-5">
        <header class="mb-4 border-bottom pb-3">
          ${catBadges ? `<div class="mb-2">${catBadges}</div>` : ''}
          <h1 class="fw-bold mb-2">${Utils.escapeHTML(post.title)}</h1>
          <div class="text-secondary small">
            Oleh <strong>${Utils.escapeHTML(post.author || 'Admin')}</strong> • ${Utils.formatDate(post.created_at)}
          </div>
        </header>
        <div class="ql-editor p-0 markdown-body lh-lg">${Utils.renderMarkdown(post.content)}</div>
        ${tagsList.length > 0 ? `
          <div class="mt-4 pt-3 border-top d-flex flex-wrap gap-2">
            <span class="small text-secondary fw-semibold">Tags:</span>
            ${tagsList.map(t => `<a href="/tag/${encodeURIComponent(t)}" class="badge bg-body fg-body border text-decoration-none">#${Utils.escapeHTML(t)}</a>`).join('')}
          </div>
        ` : ''}
      </div>
    `;

        if (window.Prism) {
            window.Prism.highlightAll();
        }

        commentsSection.classList.remove('d-none');
        renderComments(post.comments || []);
        setupCommentForm(post.id);
    } catch (err) {
        if (err.message.toLowerCase().includes('tidak ditemukan')) {
            window.location.replace('/404?type=post');
            return;
        }
        Utils.showToast(err.message, 'danger');
        postDetail.classList.add('d-none');
    }
}

function renderComments(allComments) {
    const list = document.getElementById('comments-list');
    const count = document.getElementById('comment-count');
    count.textContent = allComments.length;

    if (allComments.length === 0) {
        list.innerHTML = `<p class="text-secondary small">Belum ada komentar. Jadilah yang pertama berkomentar!</p>`;
        return;
    }

    const rootComments = allComments.filter(c => !c.parent_id).reverse();
    const repliesMap = new Map();
    for (const c of allComments) {
        if (c.parent_id) {
            if (!repliesMap.has(c.parent_id)) repliesMap.set(c.parent_id, []);
            repliesMap.get(c.parent_id).push(c);
        }
    }

    list.innerHTML = rootComments.map(c => {
        const replies = repliesMap.get(c.id) || [];
        const canReply = replies.length < 20;

        return `
      <div class="card bg-body">
        <div class="card-body py-3">
          <div class="d-flex justify-content-between align-items-center mb-1">
            <strong class="small">${Utils.escapeHTML(c.author_name)}</strong>
            <span class="text-secondary" style="font-size: 0.75rem;">${Utils.formatDate(c.created_at)}</span>
          </div>
          <p class="mb-2 small">${Utils.escapeHTML(c.content)}</p>
          <div class="d-flex align-items-center gap-3">
            ${canReply
                ? `<button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" onclick="startReply(${c.id}, '${Utils.escapeHTML(c.author_name)}')">Balas (${replies.length}/20)</button>`
                : `<span class="text-secondary" style="font-size: 0.75rem;">Batas balasan penuh (20/20)</span>`
            }
          </div>

          ${replies.length > 0 ? `
            <div class="mt-3 ps-3 border-start border-2 vstack gap-2">
              ${replies.map(r => `
                <div class="bg-body rounded p-2">
                  <div class="d-flex justify-content-between align-items-center mb-1">
                    <strong class="small">${Utils.escapeHTML(r.author_name)}</strong>
                    <span class="text-secondary" style="font-size: 0.7rem;">${Utils.formatDate(r.created_at)}</span>
                  </div>
                  <p class="mb-0 small">${Utils.escapeHTML(r.content)}</p>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      </div>
    `;
    }).join('');
}

window.startReply = (parentId, authorName) => {
    document.getElementById('reply-parent-id').value = parentId;
    document.getElementById('comment-form-title').textContent = `Membalas komentar ${authorName}`;
    document.getElementById('btn-submit-comment').textContent = 'Kirim Balasan';
    document.getElementById('btn-cancel-reply').classList.remove('d-none');

    const formCard = document.getElementById('comment-form-card');
    formCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
    document.getElementById('commentContent').focus();
};

function cancelReplyMode() {
    document.getElementById('reply-parent-id').value = '';
    document.getElementById('comment-form-title').textContent = 'Tinggalkan Komentar';
    document.getElementById('btn-submit-comment').textContent = 'Kirim Komentar';
    document.getElementById('btn-cancel-reply').classList.add('d-none');
}

function setupCommentForm(postId) {
    const form = document.getElementById('comment-form');
    const btn = document.getElementById('btn-submit-comment');
    const cancelBtn = document.getElementById('btn-cancel-reply');

    cancelBtn.addEventListener('click', cancelReplyMode);

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const parentId = document.getElementById('reply-parent-id').value || null;
        const authorName = document.getElementById('authorName').value;
        const authorEmail = document.getElementById('authorEmail').value;
        const content = document.getElementById('commentContent').value;

        btn.disabled = true;
        const prevText = btn.textContent;
        btn.textContent = 'Mengirim...';

        try {
            await API.post(`/posts/${postId}/comments`, {
                parentId,
                authorName,
                authorEmail,
                content
            });

            Utils.showToast(parentId ? 'Balasan berhasil dikirim!' : 'Komentar berhasil ditambahkan!', 'success');
            document.getElementById('commentContent').value = '';
            cancelReplyMode();

            const slug = getCurrentPostSlug();
            const updated = await API.get(`/posts/${encodeURIComponent(slug)}`);
            renderComments(updated.data.comments || []);
        } catch (err) {
            Utils.showToast(err.message, 'danger');
        } finally {
            btn.disabled = false;
            const isStillReplying = Boolean(document.getElementById('reply-parent-id').value);
            btn.textContent = isStillReplying ? 'Kirim Balasan' : 'Kirim Komentar';
        }
    });
}
