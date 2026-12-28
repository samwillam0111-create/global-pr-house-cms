// ── CMS login + user management ─────────────────────────────────────────────
// Flow: username + password  →  OTP is emailed to the admin inbox  →  OTP  →  session.
// The session token is kept in this browser only. No API key lives in this code.
(function () {
  const API = 'https://api.globalprhouse.com';
  const TOKEN_STORE = 'gph.session';
  const USER_STORE = 'gph.user';
  const ROLE_LABEL = { super_admin: 'Super admin', admin: 'Admin', editor: 'Editor', writer: 'Writer', seo: 'SEO' };
  const q = s => document.querySelector(s);
  const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let challengeId = null;
  let me = null;

  // Old builds asked for the API key and kept it here; remove it.
  try { localStorage.removeItem('gph.apiKey'); } catch (e) {}

  const getToken = () => { try { return localStorage.getItem(TOKEN_STORE) || ''; } catch (e) { return ''; } };
  const setToken = t => { try { t ? localStorage.setItem(TOKEN_STORE, t) : localStorage.removeItem(TOKEN_STORE); } catch (e) {} };

  async function call(path, { method = 'GET', body, auth = true } = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && getToken()) headers['Authorization'] = 'Bearer ' + getToken();
    let res;
    try {
      res = await fetch(API + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    } catch (e) {
      throw Object.assign(new Error('Cannot reach the server. Check your internet connection.'), { status: 0 });
    }
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      const detail = data && data.detail;
      const msg = typeof detail === 'string' ? detail
        : Array.isArray(detail) ? detail.map(d => d.msg).join('; ')
        : `Request failed (${res.status})`;
      if (res.status === 401 && auth && path !== '/v1/auth/change-password') sessionExpired();
      throw Object.assign(new Error(msg), { status: res.status });
    }
    return data;
  }

  // Used by app.js for all data requests.
  async function request(path) { return call(path); }

  // ── Screens ──
  function showLogin(message) {
    q('#app-shell').classList.add('hidden');
    q('#login-screen').classList.remove('hidden');
    q('#otp-form').classList.add('hidden');
    q('#login-form').classList.remove('hidden');
    q('#login-error').textContent = message || '';
    q('#login-password').value = '';
    setTimeout(() => (q('#login-username').value ? q('#login-password') : q('#login-username')).focus(), 30);
  }

  function showApp() {
    q('#login-screen').classList.add('hidden');
    q('#app-shell').classList.remove('hidden');
    const name = me.name || me.username;
    const initials = name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    q('#profile-name').textContent = name;
    q('#profile-role').textContent = ROLE_LABEL[me.role] || me.role;
    q('#profile-avatar').textContent = initials;
    q('#top-avatar').textContent = initials;
    q('#greet-name').textContent = name.split(/\s+/)[0];
    q('#nav-users').classList.toggle('hidden', me.role !== 'super_admin');
    q('#nav-settings').classList.toggle('hidden', me.role !== 'super_admin');
    q('#nav-seo').classList.toggle('hidden', !['super_admin', 'admin', 'seo'].includes(me.role));
    q('#nav-noimage').classList.toggle('hidden', !['super_admin', 'admin', 'editor'].includes(me.role));
    q('#nav-series').classList.toggle('hidden', !['super_admin', 'admin', 'editor'].includes(me.role));
    // SEO users see only the SEO page
    if (me.role === 'seo' || me.role === 'writer') {
      const only = me.role === 'seo' ? 'seo' : 'write';
      document.querySelectorAll('.nav-item[data-page]').forEach(b => b.classList.toggle('hidden', b.dataset.page !== only));
      document.querySelectorAll('.help-card, #add-site-top').forEach(el => el.classList.add('hidden'));
    }
    if (typeof startApp === 'function') startApp();
  }

  function sessionExpired() {
    setToken('');
    me = null;
    showLogin('Your session has ended. Please sign in again.');
  }

  function busy(btn, on, text) {
    btn.disabled = on;
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = text; }
    else if (btn.dataset.label) btn.textContent = btn.dataset.label;
  }

  // ── Login steps ──
  async function onLogin(e) {
    e.preventDefault();
    const btn = q('#login-submit');
    q('#login-error').textContent = '';
    busy(btn, true, 'Sending OTP…');
    try {
      const r = await call('/v1/auth/login', {
        method: 'POST', auth: false,
        body: { username: q('#login-username').value.trim(), password: q('#login-password').value }
      });
      challengeId = r.challenge_id;
      q('#otp-sub').textContent = `A 6-digit code was sent to the admin's email (${r.sent_to}). Ask the admin for the code. It is valid for ${Math.round(r.expires_in / 60)} minutes.`;
      q('#login-form').classList.add('hidden');
      q('#otp-form').classList.remove('hidden');
      q('#otp-error').textContent = '';
      q('#login-otp').value = '';
      setTimeout(() => q('#login-otp').focus(), 30);
    } catch (err) {
      q('#login-error').textContent = err.message;
    } finally { busy(btn, false); }
  }

  async function onVerify(e) {
    e.preventDefault();
    const btn = q('#otp-submit');
    q('#otp-error').textContent = '';
    busy(btn, true, 'Verifying…');
    try {
      const r = await call('/v1/auth/verify', {
        method: 'POST', auth: false,
        body: { challenge_id: challengeId, otp: q('#login-otp').value.trim() }
      });
      setToken(r.token);
      me = r.user;
      try { localStorage.setItem(USER_STORE, JSON.stringify({ username: me.username })); } catch (e) {}
      showApp();
    } catch (err) {
      q('#otp-error').textContent = err.message;
      if (err.status === 400 || err.status === 429) setTimeout(() => showLogin(err.message), 1800);
    } finally { busy(btn, false); }
  }

  async function logout() {
    try { await call('/v1/auth/logout', { method: 'POST' }); } catch (e) {}
    setToken('');
    location.reload();
  }

  // ── Users page (super admin) ──
  function fmtTime(ts) {
    if (!ts) return 'Never';
    return new Date(ts * 1000).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  let users = [];
  async function loadUsers() {
    if (!me || me.role !== 'super_admin') return;
    try {
      users = await call('/v1/users');
      renderUsers();
    } catch (err) { showToast(err.message); }
  }

  function renderUsers() {
    q('#users-body').innerHTML = users.map(u => `<tr>
      <td><div class="site-cell"><span class="site-favicon">${escH((u.name || u.username)[0].toUpperCase())}</span><span><b>${escH(u.name || u.username)}</b><small>${escH(u.username)}${u.id === me.id ? ' · you' : ''}</small></span></div></td>
      <td><span class="badge ${u.role === 'super_admin' ? 'destination' : u.role === 'seo' ? 'ready' : 'source'}">${escH(ROLE_LABEL[u.role] || u.role)}</span></td>
      <td><span class="badge ${u.active ? 'active' : 'disabled'}">● ${u.active ? 'Active' : 'Disabled'}</span></td>
      <td>${escH(fmtTime(u.last_login))}</td>
      <td><div class="cell-actions">
        <button class="tiny-action" data-user-edit="${u.id}">Edit</button>
        ${['editor', 'writer'].includes(u.role) ? `<button class="tiny-action" data-user-sites="${u.id}" data-user-name="${escH(u.name || u.username)}">Sites</button>` : ''}
        ${u.id === me.id ? '' : `<button class="tiny-action" data-user-toggle="${u.id}">${u.active ? 'Disable' : 'Enable'}</button>
        <button class="tiny-action delete-action" data-user-delete="${u.id}">Delete</button>`}
      </div></td></tr>`).join('');
  }

  function openUserModal(u) {
    q('#user-form').reset();
    q('#user-error').textContent = '';
    q('#user-id').value = u ? u.id : '';
    q('#user-modal-title').textContent = u ? 'Edit user' : 'Add user';
    q('#user-username').value = u ? u.username : '';
    q('#user-username').disabled = !!u;
    q('#user-name').value = u ? u.name : '';
    q('#user-role').value = u ? u.role : 'editor';
    q('#user-role').disabled = !!(u && u.id === me.id);
    q('#user-active').checked = u ? u.active : true;
    q('#user-active-row').classList.toggle('hidden', !u || u.id === me.id);
    q('#user-password').required = !u;
    q('#user-password-label').textContent = u ? 'New password (leave empty to keep the current one)' : 'Password';
    q('#user-backdrop').classList.add('open');
    setTimeout(() => (u ? q('#user-name') : q('#user-username')).focus(), 50);
  }
  const closeUserModal = () => q('#user-backdrop').classList.remove('open');

  async function onSaveUser(e) {
    e.preventDefault();
    const id = q('#user-id').value;
    const pw = q('#user-password').value;
    try {
      if (id) {
        const body = { name: q('#user-name').value.trim() };
        if (Number(id) !== me.id) { body.role = q('#user-role').value; body.active = q('#user-active').checked; }
        if (pw) body.password = pw;
        await call(`/v1/users/${id}`, { method: 'PATCH', body });
        showToast('User updated.');
      } else {
        await call('/v1/users', { method: 'POST', body: {
          username: q('#user-username').value.trim(), name: q('#user-name').value.trim(),
          role: q('#user-role').value, password: pw } });
        showToast('User added. Share the username and password with them.');
      }
      closeUserModal();
      loadUsers();
    } catch (err) { q('#user-error').textContent = err.message; }
  }

  async function onUsersClick(e) {
    const edit = e.target.closest('[data-user-edit]');
    if (edit) { openUserModal(users.find(u => u.id === Number(edit.dataset.userEdit))); return; }
    const tog = e.target.closest('[data-user-toggle]');
    if (tog) {
      const u = users.find(x => x.id === Number(tog.dataset.userToggle));
      try { await call(`/v1/users/${u.id}`, { method: 'PATCH', body: { active: !u.active } });
        showToast(u.active ? `${u.username} can no longer log in.` : `${u.username} can log in again.`); loadUsers();
      } catch (err) { showToast(err.message); }
      return;
    }
    const del = e.target.closest('[data-user-delete]');
    if (del) {
      const u = users.find(x => x.id === Number(del.dataset.userDelete));
      if (del.dataset.confirm !== '1') {   // two-click confirm (no browser dialogs)
        del.dataset.confirm = '1'; del.textContent = 'Click again to delete';
        setTimeout(() => { if (del.isConnected) { del.dataset.confirm = ''; del.textContent = 'Delete'; } }, 4000);
        return;
      }
      try { await call(`/v1/users/${u.id}`, { method: 'DELETE' }); showToast(`${u.username} deleted.`); loadUsers(); }
      catch (err) { showToast(err.message); }
    }
  }

  // ── Boot ──
  async function boot() {
    q('#login-form').addEventListener('submit', onLogin);
    q('#otp-form').addEventListener('submit', onVerify);
    q('#otp-back').addEventListener('click', () => showLogin());
    q('#logout-btn').addEventListener('click', logout);
    q('#nav-users').addEventListener('click', loadUsers);
    q('#add-user').addEventListener('click', () => openUserModal(null));
    q('#close-user-modal').addEventListener('click', closeUserModal);
    q('#cancel-user-modal').addEventListener('click', closeUserModal);
    q('#user-backdrop').addEventListener('click', e => { if (e.target.id === 'user-backdrop') closeUserModal(); });
    q('#user-form').addEventListener('submit', onSaveUser);
    q('#users-body').addEventListener('click', onUsersClick);
    try { const last = JSON.parse(localStorage.getItem(USER_STORE) || 'null'); if (last) q('#login-username').value = last.username; } catch (e) {}

    if (!getToken()) { showLogin(); return; }
    try { me = await call('/v1/auth/me'); showApp(); }
    catch (err) { if (err.status !== 401) showLogin(err.message); }
  }

  window.GPHAuth = { request, call };
  window.GPHAuthUser = () => me || {};
  window.addEventListener('DOMContentLoaded', boot);
})();
