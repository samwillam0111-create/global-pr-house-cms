// "No image" tab (admin + editor). Two sections, read-only for now:
//  (a) Held, not yet published  -> GET /v1/content/no-image/held
//  (b) Short briefs skipped     -> GET /v1/content/no-image/briefs
//  (c) Moved to Draft on sites  -> GET /v1/content/no-image/drafted
// Buttons are shown but stay disabled until the API reports write_enabled.
(function () {
  const $ = s => document.querySelector(s);
  const call = (p, o) => window.GPHAuth.call(p, o);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = v => Number(v || 0).toLocaleString('en-IN');
  const LIMIT = 50;
  const RO = 'Read-only for now: enabled after the owner approves this tab.';
  const st = { held: { site: '', q: '', page: 0 }, briefs: { site: '', q: '', page: 0 }, drafted: { site: '', q: '', page: 0, status: 'draft' } };
  // Dates arrive either as Unix seconds (1797862740 or "1797862740") or as ISO text ("2026-12-22T08:20:00Z").
  const toDate = v => {
    if (v === null || v === undefined || v === '') return null;
    const d = /^\d+(\.\d+)?$/.test(String(v).trim()) ? new Date(Number(v) * 1000) : new Date(String(v));
    return isNaN(d.getTime()) ? null : d;
  };
  const ts = v => { const d = toDate(v); return d ? d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'; };
  const day = v => { const d = toDate(v); return d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };
  const STATUS = { draft: ['Draft on site', 'review'], restored: ['Restored to Published', 'active'], published: ['Published with image', 'active'] };

  function sites(sel, list, cur) {
    const el = $(sel);
    el.innerHTML = '<option value="">All sites</option>' + list.map(s => `<option value="${esc(s)}" ${s === cur ? 'selected' : ''}>${esc(s)}</option>`).join('');
  }
  function pager(prefix, total, page) {
    const from = total ? page * LIMIT + 1 : 0;
    $(`#${prefix}-range`).textContent = `${n(from)}–${n(Math.min(total, (page + 1) * LIMIT))} of ${n(total)}`;
    $(`#${prefix}-prev`).disabled = page === 0;
    $(`#${prefix}-next`).disabled = (page + 1) * LIMIT >= total;
  }
  function qs(s, extra) {
    const p = new URLSearchParams({ limit: LIMIT, offset: s.page * LIMIT, ...(extra || {}) });
    if (s.site) p.set('site', s.site);
    if (s.q) p.set('q', s.q);
    return p.toString();
  }

  async function loadHeld() {
    const s = st.held;
    try {
      const r = await call('/v1/content/no-image/held?' + qs(s));
      sites('#ni-held-site', r.sites, s.site);
      $('#ni-held-count').textContent = n(r.total);
      const dis = r.write_enabled ? '' : `disabled title="${esc(RO)}"`;
      $('#ni-held-body').innerHTML = r.items.map(it => `<tr>
        <td><div class="story-cell"><span><b>${esc(it.title)}</b><small>${esc(it.source_name || '')}${it.source_url ? ` · <a href="${esc(it.source_url)}" target="_blank" rel="noopener">source ↗</a>` : ''}</small></span></div></td>
        <td>${esc(it.target_site || '—')}</td>
        <td>${esc(it.category || '—')}<small class="pl-sub">${esc(it.country || '')}</small></td>
        <td>${esc(ts(it.updated_at))}<small class="pl-sub">${esc(r.reason)}</small></td>
        <td><button class="tiny-action" data-ni-retry="${it.id}" ${dis}>↻ Retry</button></td></tr>`).join('')
        || '<tr><td colspan="5" class="empty-inline">Nothing is held right now — every story in Review and Pipeline has a picture.</td></tr>';
      pager('ni-held', r.total, s.page);
    } catch (e) {
      $('#ni-held-body').innerHTML = `<tr><td colspan="5" class="empty-inline">${esc(e.message)}</td></tr>`;
    }
  }

  async function loadBriefs() {
    const s = st.briefs;
    try {
      const r = await call('/v1/content/no-image/briefs?' + qs(s));
      sites('#ni-br-site', r.sites, s.site);
      $('#ni-br-count').textContent = n(r.total);
      $('#ni-br-body').innerHTML = r.items.map(it => `<tr>
        <td><div class="story-cell"><span><b>${esc(it.title)}</b><small>${esc(it.source_name || '')}${it.source_url ? ` · <a href="${esc(it.source_url)}" target="_blank" rel="noopener">source ↗</a>` : ''}</small></span></div></td>
        <td>${esc(it.site)}</td>
        <td>${esc(it.category || '—')}<small class="pl-sub">${esc(it.kind || '')}</small></td>
        <td>${esc(ts(it.skipped_at))}<small class="pl-sub">${esc(it.skip_reason || r.reason)}</small></td></tr>`).join('')
        || '<tr><td colspan="4" class="empty-inline">No brief has been skipped for a missing picture.</td></tr>';
      pager('ni-br', r.total, s.page);
    } catch (e) {
      $('#ni-br-body').innerHTML = `<tr><td colspan="4" class="empty-inline">${esc(e.message)}</td></tr>`;
    }
  }

  async function loadDrafted() {
    const s = st.drafted;
    try {
      const r = await call('/v1/content/no-image/drafted?' + qs(s, { status: s.status }));
      sites('#ni-dr-site', r.sites, s.site);
      const c = r.counts || {};
      $('#ni-dr-count').textContent = n(r.total);
      $('#ni-dr-counts').textContent = `Draft on site: ${n(c.draft)} · Restored: ${n(c.restored)} · Published with image: ${n(c.published)}`;
      const dis = `disabled title="${esc(RO)}"`;
      $('#ni-dr-body').innerHTML = r.items.map(it => {
        const [label, cls] = STATUS[it.status] || [it.status, 'review'];
        const edit = `https://${it.site}/wp-admin/post.php?post=${it.post_id}&action=edit`;
        return `<tr>
          <td><input type="checkbox" data-ni-pick="${it.id}" ${dis}></td>
          <td><div class="story-cell"><span><b>${esc(it.title || '(title not recorded)')}</b><small>Post ID ${esc(it.post_id)}${it.url ? ` · <a href="${esc(it.url)}" target="_blank" rel="noopener">original link ↗</a>` : ''}</small></span></div></td>
          <td>${esc(it.site)}</td>
          <td>${esc(day(it.published_at))}</td>
          <td>${esc(ts(it.drafted_at))}${it.restored_at ? `<small class="pl-sub">restored ${esc(ts(it.restored_at))}</small>` : ''}</td>
          <td><span class="badge ${cls}">${esc(label)}</span><small class="pl-sub">${esc(it.reason || '')}</small></td>
          <td><div class="cell-actions"><a class="tiny-action" href="${esc(edit)}" target="_blank" rel="noopener">Open draft ↗</a>
            <button class="tiny-action" ${dis}>Restore to Published</button><button class="tiny-action" ${dis}>Try to find image</button></div></td></tr>`;
      }).join('') || `<tr><td colspan="7" class="empty-inline">No posts here with these filters.${s.status === 'draft' ? ' (The usaupdate24.com test posts were restored — choose "All" or "Restored" to see them.)' : ''}</td></tr>`;
      pager('ni-dr', r.total, s.page);
    } catch (e) {
      $('#ni-dr-body').innerHTML = `<tr><td colspan="7" class="empty-inline">${esc(e.message)}</td></tr>`;
    }
  }

  // Sidebar badge and page summary use the same two unfiltered numbers:
  // stories held (not yet published) + posts that are Draft on a site right now.
  async function loadCounts() {
    try {
      const [h, b, d] = await Promise.all([
        call('/v1/content/no-image/held?limit=1&offset=0'),
        call('/v1/content/no-image/briefs?limit=1&offset=0'),
        call('/v1/content/no-image/drafted?status=draft&limit=1&offset=0'),
      ]);
      const held = Number(h.total || 0), briefs = Number(b.total || 0), drafted = Number(d.total || 0);
      const total = held + briefs + drafted;
      const badge = $('#nav-noimage-count');
      badge.textContent = n(total);
      badge.title = `Held: ${n(held)} · Briefs skipped: ${n(briefs)} · Draft on sites: ${n(drafted)}`;
      const sum = $('#ni-summary');
      if (sum) sum.textContent = `Held, not yet published: ${n(held)} · Short briefs skipped: ${n(briefs)} · Draft on sites now: ${n(drafted)} · Total: ${n(total)}`;
    } catch (e) { /* the sections show their own errors */ }
  }

  function load() { loadCounts(); loadHeld(); loadBriefs(); loadDrafted(); }

  function init() {
    let t1, t2;
    $('#ni-held-site').onchange = e => { st.held.site = e.target.value; st.held.page = 0; loadHeld(); };
    $('#ni-held-q').oninput = e => { clearTimeout(t1); t1 = setTimeout(() => { st.held.q = e.target.value.trim(); st.held.page = 0; loadHeld(); }, 300); };
    $('#ni-held-prev').onclick = () => { st.held.page--; loadHeld(); };
    $('#ni-held-next').onclick = () => { st.held.page++; loadHeld(); };
    let t3;
    $('#ni-br-site').onchange = e => { st.briefs.site = e.target.value; st.briefs.page = 0; loadBriefs(); };
    $('#ni-br-q').oninput = e => { clearTimeout(t3); t3 = setTimeout(() => { st.briefs.q = e.target.value.trim(); st.briefs.page = 0; loadBriefs(); }, 300); };
    $('#ni-br-prev').onclick = () => { st.briefs.page--; loadBriefs(); };
    $('#ni-br-next').onclick = () => { st.briefs.page++; loadBriefs(); };
    $('#ni-dr-site').onchange = e => { st.drafted.site = e.target.value; st.drafted.page = 0; loadDrafted(); };
    $('#ni-dr-status').onchange = e => { st.drafted.status = e.target.value; st.drafted.page = 0; loadDrafted(); };
    $('#ni-dr-q').oninput = e => { clearTimeout(t2); t2 = setTimeout(() => { st.drafted.q = e.target.value.trim(); st.drafted.page = 0; loadDrafted(); }, 300); };
    $('#ni-dr-prev').onclick = () => { st.drafted.page--; loadDrafted(); };
    $('#ni-dr-next').onclick = () => { st.drafted.page++; loadDrafted(); };
    $('#ni-refresh').onclick = load;
    $('#nav-noimage').addEventListener('click', load);
    // fill the sidebar badge once the user is signed in (the nav item is shown only to admin/editor roles)
    const tryBadge = () => { const nav = $('#nav-noimage'); if (nav && !nav.classList.contains('hidden') && window.GPHAuth) loadCounts(); };
    new MutationObserver(tryBadge).observe($('#nav-noimage'), { attributes: true, attributeFilter: ['class'] });
    tryBadge();
  }
  window.GPHNoImage = { load, loadCounts };
  window.addEventListener('DOMContentLoaded', init);
})();
