const UserManager = {
    async loadUsers() {
        const tbody = document.getElementById('admin-users-list');
        if (!tbody) return;

        try {
            const res = await API.get('/admin/users');
            const users = res.data;
            const currentUser = API.getUser();

            tbody.innerHTML = users.map(u => `
        <tr>
          <td>${u.id}</td>
          <td class="fw-semibold">${Utils.escapeHTML(u.username)}</td>
          <td><span class="badge bg-secondary">${Utils.escapeHTML(u.role)}</span></td>
          <td class="small text-secondary">${Utils.formatDate(u.created_at)}</td>
          <td class="text-end">
            ${currentUser && currentUser.id === u.id
                    ? '<span class="badge bg-light text-dark border">Akun Anda</span>'
                    : `<button class="btn btn-sm btn-outline-danger" onclick="UserManager.deleteUser(${u.id})">Hapus</button>`
                }
          </td>
        </tr>
      `).join('');
        } catch (err) {
            Utils.showAlert('dash-alert', err.message, 'danger');
        }
    },

    initForm() {
        const form = document.getElementById('user-form');
        if (!form) return;

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const username = document.getElementById('new-username').value;
            const password = document.getElementById('new-password').value;

            try {
                await API.post('/admin/users', { username, password });
                Utils.showAlert('dash-alert', 'Akun baru berhasil ditambahkan!', 'success');
                form.reset();
                this.loadUsers();
            } catch (err) {
                Utils.showAlert('dash-alert', err.message, 'danger');
            }
        });
    },

    async deleteUser(id) {
        const ok = await Utils.confirmAction('Yakin ingin menghapus akun admin ini?');
        if (!ok) return;
        try {
            await API.delete(`/admin/users/${id}`);
            Utils.showToast('Akun berhasil dihapus.', 'success');
            this.loadUsers();
        } catch (err) {
            Utils.showToast(err.message, 'danger');
        }
    }
};

