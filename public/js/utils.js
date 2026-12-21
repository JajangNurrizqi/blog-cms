const Utils = {
  // Format tanggal & waktu ke format Indonesia (misal: 15 Des 2026, 11.33)
  formatDate(dateString) {
    if (!dateString) return '-';
    const date = new Date(dateString);
    return date.toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  },

  // Mencegah XSS pada teks biasa
  escapeHTML(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  },

  // Render konten artikel (mendukung HTML dari Quill maupun Markdown) dengan sanitasi DOMPurify
  renderMarkdown(content) {
    if (!content) return '';
    const parsed = window.marked ? window.marked.parse(content) : content;
    return window.DOMPurify
      ? window.DOMPurify.sanitize(parsed, {
        ADD_TAGS: ['iframe', 'semantics', 'annotation', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'mfrac', 'msqrt', 'math'],
        ADD_ATTR: ['allow', 'allowfullscreen', 'frameborder', 'scrolling', 'style', 'encoding', 'xmlns']
      })
      : parsed;
  },

  // Mengambil teks polos bersih untuk cuplikan (excerpt) di halaman utama
  stripMarkdown(content) {
    if (!content) return '';
    const tmp = document.createElement('div');
    tmp.innerHTML = content;
    const text = tmp.textContent || tmp.innerText || '';
    return text.replace(/[#>*_`~\-\[\]()]/g, '').replace(/\s+/g, ' ').trim();
  },

  // Mengambil parameter dari URL (misal: post.html?slug=judul-artikel)
  getQueryParam(param) {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get(param);
  },

  // Pastikan modul Bootstrap 6 tersedia di window.bootstrap
  async ensureBootstrap() {
    if (!window.bootstrap) {
      window.bootstrap = await import('https://cdn.jsdelivr.net/npm/bootstrap@6.0.0-alpha.2/dist/js/bootstrap.bundle.min.js?v=1');
    }
    return window.bootstrap;
  },

  // Notifikasi Bootstrap 6 Toast (menggantikan alert bawaan browser)
  async showToast(message, type = 'danger') {
    let container = document.getElementById('bs-toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'bs-toast-container';
      container.className = 'toast-container position-fixed top-0 end-0 p-3';
      container.style.zIndex = '1090';
      document.body.appendChild(container);
    }

    const bgClass = type === 'success' ? 'text-bg-success' : 'text-bg-danger';
    const toastEl = document.createElement('div');
    toastEl.className = `toast align-items-center ${bgClass} border-0`;
    toastEl.setAttribute('role', 'alert');
    toastEl.innerHTML = `
      <div class="d-flex">
        <div class="toast-body">${this.escapeHTML(message)}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
      </div>
    `;
    container.appendChild(toastEl);

    try {
      const bs = await this.ensureBootstrap();
      const toast = new bs.Toast(toastEl, { delay: 3500 });
      toast.show();
      toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove());
    } catch {
      toastEl.classList.add('show');
      setTimeout(() => toastEl.remove(), 3500);
    }
  },

  // Alias kompatibilitas untuk showAlert
  showAlert(elementId, message, type = 'danger') {
    this.showToast(message, type);
  },

  // Dialog Konfirmasi Bootstrap 6 (menggantikan confirm() bawaan browser)
  async confirmAction(message) {
    let bs;
    try {
      bs = await this.ensureBootstrap();
    } catch {
      return window.confirm(message);
    }

    return new Promise((resolve) => {
      let dialogEl = document.getElementById('bs-confirm-dialog');
      if (!dialogEl) {
        dialogEl = document.createElement('dialog');
        dialogEl.id = 'bs-confirm-dialog';
        dialogEl.className = 'dialog';
        dialogEl.innerHTML = `
          <div class="dialog-content" style="max-width: 380px;">
            <div class="dialog-header py-2">
              <h6 class="dialog-title fw-bold mb-0">Konfirmasi</h6>
              <button type="button" class="btn-close" data-bs-dismiss="dialog" aria-label="Close"></button>
            </div>
            <div class="dialog-body small" id="bs-confirm-text"></div>
            <div class="dialog-footer py-2">
              <button type="button" class="btn btn-sm btn-secondary" data-bs-dismiss="dialog">Batal</button>
              <button type="button" class="btn btn-sm btn-danger" id="bs-confirm-yes">Ya, Lanjutkan</button>
            </div>
          </div>
        `;
        document.body.appendChild(dialogEl);
      }

      document.getElementById('bs-confirm-text').textContent = message;
      const dialog = bs.Dialog.getOrCreateInstance(dialogEl);
      const yesBtn = document.getElementById('bs-confirm-yes');

      let confirmed = false;
      yesBtn.onclick = () => {
        confirmed = true;
        dialog.hide();
      };

      dialogEl.addEventListener('hidden.bs.dialog', () => resolve(confirmed), { once: true });
      dialog.show();
    });
  }
};
