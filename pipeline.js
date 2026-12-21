// Content pipeline page: ① Imported → ② Selected → ③ Rewritten → ④ Approved → ⑤ Published
// Data comes from the API (/v1/content/*) with the CMS login token. No keys live here.
(function () {
  const $ = s => document.querySelector(s);
  const call = (p, o) => window.GPHAuth.call(p, o);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const STATUS = [['imported', '① Imported'], ['selected', '② Selected'], ['rewritten', '③ Rewritten'], ['approved', '④ Approved'], ['published', '⑤ Published'], ['held_no_image', 'Held: no image'], ['rejected', 'Rejected']];
  const LIC = { own: ['Own', 'active'], open: ['Open licence', 'active'], signal: ['Signal only', 'review'] };
  const ORIGIN = { network: 'Our sites', rss: 'RSS', scraper: 'Scraper' };
  let meta = null, status = 'imported', page = 0, items = [], total = 0, picked = new Set(), current = null;
  const LIMIT = 50;
  // Rule: a story with no image is never approved or published.
  // Only judged when the API sent image fields for the item; the server enforces it for real.
  const IMG_KEYS = ['rw_image_url', 'image_url', 'images'];
  const imageKnown = it => !!it && IMG_KEYS.some(k => k in it);
  const hasImage = it => !!(it && (it.rw_image_url || it.image_url || (Array.isArray(it.images) && it.images.length)));
  const noImage = it => imageKnown(it) && !hasImage(it);
  const NO_IMG_MSG = 'No image yet — the picture bank will try at approval.';
  const isHeld = e => /^Held: no image/.test(String(e && (e.message || e) || ''));

  function toast(m) { const el = $('#toast'); el.textContent = m; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3200); }
  function day(iso) { return iso ? new Date(iso).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; }

  async function loadMeta() {
    meta = await call('/v1/content/meta');
    const opt = (v, l) => `<option value="${esc(v)}">${esc(l ?? v)}</option>`;
    $('#pl-country').innerHTML = opt('', 'All countries') + meta.countries.map(c => opt(c)).join('');
    $('#pl-category').innerHTML = opt('', 'All categories') + meta.categories.map(c => opt(c)).join('');
    $('#pl-site').innerHTML = opt('', 'All sites') + meta.sites.map(s => opt(s.domain, s.name)).join('');
    $('#pl-tabs').innerHTML = STATUS.map(([k, l]) => `<button class="tab ${k === status ? 'active' : ''}" data-pl-status="${k}">${l} <span>${(meta.status_counts[k] || 0).toLocaleString()}</span></button>`).join('');
    const o = meta.origin_counts;
    const runs = meta.runs.filter(r => r.error).slice(0, 4).map(r => `${esc(r.source)}: ${esc(r.error)}`).join(' · ');
    $('#pl-info').innerHTML = `<b>${(o.network || 0).toLocaleString()}</b> from our sites · <b>${(o.rss || 0).toLocaleString()}</b> RSS · <b>${(o.scraper || 0).toLocaleString()}</b> scraper`
      + ` · AI rewrite: ${meta.ai_ready ? '<span class="positive">ready</span>' : '<span class="warn">not set up</span>'}`
      + ' · Publishing: each site picks up approved stories itself (every 10 minutes)'
      + (runs ? `<br><small>Import problems: ${runs}</small>` : '');
    $('#pl-bulk').classList.toggle('hidden', !meta.me.master);
    $('#nav-pipeline-count').textContent = Object.values(meta.status_counts).reduce((a, b) => a + b, 0).toLocaleString();
  }

  async function loadItems() {
    const p = new URLSearchParams({ status, limit: LIMIT, offset: page * LIMIT });
    for (const [id, key] of [['#pl-origin', 'origin'], ['#pl-country', 'country'], ['#pl-category', 'category'], ['#pl-license', 'license'], ['#pl-site', 'site'], ['#pl-q', 'q'], ['#pl-from', 'date_from']]) {
      const v = $(id).value.trim(); if (v) p.set(key, v);
    }
    if ($('#pl-spam').checked) p.set('flag', 'spam');
    $('#pl-body').innerHTML = '<tr><td colspan="6" class="empty-inline">Loading…</td></tr>';
    try { const r = await call('/v1/content/items?' + p); items = r.items; total = r.total; }
    catch (e) { $('#pl-body').innerHTML = `<tr><td colspan="6" class="empty-inline">${esc(e.message)}</td></tr>`; return; }
    picked.clear(); render();
  }

  function render() {
    const site = d => (meta.sites.find(s => s.domain === d) || {}).name || d || '—';
    $('#pl-body').innerHTML = items.map(it => {
      const [ll, lc] = LIC[it.license] || [it.license, 'review'];
      return `<tr>
        <td><input type="checkbox" data-pl-pick="${it.id}" ${picked.has(it.id) ? 'checked' : ''}></td>
        <td><div class="story-cell"><span><b><a href="${esc(it.source_url)}" target="_blank" rel="noopener" class="pl-link">${esc(it.rw_title || it.title)}</a></b>
          <small>${esc(ORIGIN[it.origin] || it.origin)} · ${esc(it.source_name)} · ${day(it.published)}${it.story_size > 1 ? ` · <b>${it.story_size} sources</b>` : ''}</small></span></div></td>
        <td><span class="badge ${lc}">${ll}</span>${it.flag === 'spam' ? ' <span class="badge failed">Spam</span>' : ''}${it.status === 'held_no_image' ? ' <span class="badge failed">Held: no image</span>' : noImage(it) ? ' <span class="badge review">No image yet</span>' : ''}</td>
        <td>${esc(it.country || '—')}<small class="pl-sub">${esc(it.category || '')}</small></td>
        <td>${esc(site(it.target_site))}${it.published_url ? `<small class="pl-sub"><a href="${esc(it.published_url)}" target="_blank" rel="noopener">View live ↗</a></small>` : ''}</td>
        <td><button class="tiny-action" data-pl-open="${it.id}">Open</button></td></tr>`;
    }).join('') || '<tr><td colspan="6" class="empty-inline">Nothing here with these filters.</td></tr>';
    const from = total ? page * LIMIT + 1 : 0;
    $('#pl-page').textContent = `${from.toLocaleString()}–${Math.min(total, (page + 1) * LIMIT).toLocaleString()} of ${total.toLocaleString()}`;
    $('#pl-prev').disabled = page === 0; $('#pl-next').disabled = (page + 1) * LIMIT >= total;
    $('#pl-bulk-btn').disabled = status !== 'rewritten';
    $('#pl-bulk-btn').textContent = `Approve selected (${picked.size})`;
  }

  // ── Editor modal ──
  async function open(id) {
    try { current = await call('/v1/content/items/' + id); } catch (e) { toast(e.message); return; }
    const c = current, signal = c.license === 'signal';
    const opts = meta.sites.filter(s => s.publish !== false).map(s => `<option value="${esc(s.domain)}" ${s.domain === c.target_site ? 'selected' : ''}>${esc(s.name)} — ${esc(s.country)}</option>`).join('');
    $('#pl-modal-body').innerHTML = `
      <div class="pl-source"><span class="badge ${LIC[c.license]?.[1] || 'review'}">${esc(LIC[c.license]?.[0] || c.license)}</span>
        <a href="${esc(c.source_url)}" target="_blank" rel="noopener">${esc(c.source_name)} ↗</a> · ${day(c.published)} · ${esc(c.country || '')} ${esc(c.category || '')}
        <h3>${esc(c.title)}</h3><p>${esc(c.summary || '')}</p>
        ${signal ? '<div class="modal-note">Signal only: this came from a news publisher. AI writes only a short original brief with credit and a link, never a copy of their article.</div>' : ''}
        ${c.story.length > 1 ? `<details><summary>${c.story.length} sources on this story</summary>${c.story.map(s => `<div class="pl-sub">${esc(s.source_name)} · ${esc(s.status)}${s.target_site ? ' → ' + esc(s.target_site) : ''} — <a href="${esc(s.source_url)}" target="_blank" rel="noopener">${esc(s.title)}</a></div>`).join('')}</details>` : ''}
      </div>
      <div class="pl-grid">
        <label>Publish to site<select id="pl-target"><option value="">Choose a site…</option>${opts}</select></label>
        <label>Category on that site<input id="pl-cat" value="${esc(c.target_category || c.category || '')}" placeholder="e.g. Business"></label>
        <label>Pen-name author (username)<input id="pl-pen" value="${esc(c.pen_author || '')}" placeholder="e.g. mariam-al-nuaimi"></label>
      </div>
      <label>Rewritten title<input id="pl-rwt" value="${esc(c.rw_title || '')}"></label>
      <label>Rewritten article (HTML)<textarea id="pl-rwb" rows="10">${esc(c.rw_body || '')}</textarea></label>
      ${(c.rw_image_url || c.image_url) ? `<figure class="rv-figure"><img src="${esc(c.rw_image_url || c.image_url)}" alt="" loading="lazy" referrerpolicy="no-referrer"><figcaption>${esc(c.rw_image_credit || '')}</figcaption></figure>` : ''}
      ${c.status === 'held_no_image' ? '<div class="rv-noimg rv-noimg-block">Held: no image. No own image and no picture-bank photo matching its topic or country. Approving again retries the picture bank.</div>' : noImage(c) ? `<div class="rv-noimg">${NO_IMG_MSG} If none matches, it is held instead of approved.</div>` : ''}
      ${c.rw_similarity != null ? `<small class="pl-sub">Overlap with the original: ${Math.round(c.rw_similarity * 100)}% (must be under 25% to approve)</small>` : ''}
      <div class="login-error" id="pl-err"></div>
      <div class="modal-actions pl-actions">
        <button type="button" class="button secondary" data-pl-act="reject">Reject</button>
        <button type="button" class="button secondary" data-pl-act="select">Save &amp; select</button>
        <button type="button" class="button secondary" data-pl-act="rewrite">✦ AI rewrite</button>
        <button type="button" class="button primary" data-pl-act="approve">Approve</button>
      </div>`;
    $('#pl-backdrop').classList.add('open');
  }
  function closeModal() { $('#pl-backdrop').classList.remove('open'); current = null; }

  async function act(kind, btn) {
    const body = { target_site: $('#pl-target').value, target_category: $('#pl-cat').value, pen_author: $('#pl-pen').value };
    const rwt = $('#pl-rwt').value, rwb = $('#pl-rwb').value;
    if (rwt || current.rw_title) body.rw_title = rwt;
    if (rwb || current.rw_body) body.rw_body = rwb;
    $('#pl-err').textContent = ''; btn.disabled = true; const label = btn.textContent;
    try {
      if (kind === 'reject') { await call(`/v1/content/items/${current.id}`, { method: 'PATCH', body: { status: 'rejected' } }); toast('Rejected.'); }
      else if (kind === 'select') { await call(`/v1/content/items/${current.id}`, { method: 'PATCH', body: { ...body, status: rwb ? 'rewritten' : 'selected' } }); toast('Saved.'); }
      else if (kind === 'rewrite') {
        await call(`/v1/content/items/${current.id}`, { method: 'PATCH', body: { ...body, status: 'selected' } });
        btn.textContent = 'Writing…';
        await call(`/v1/content/items/${current.id}/rewrite`, { method: 'POST' });
        toast('AI rewrite ready — read it before approving.'); await open(current.id); await refresh(); return;
      }
      else if (kind === 'approve') { await call(`/v1/content/items/${current.id}`, { method: 'PATCH', body: { ...body, status: 'approved' } }); toast('Approved. The site will publish it within about 10 minutes.'); }
      closeModal(); await refresh();
    } catch (e) {
      if (isHeld(e)) { toast('Held: no image — no matching picture was found.'); closeModal(); await refresh(); return; }
      $('#pl-err').textContent = e.message;
    }
    finally { btn.disabled = false; btn.textContent = label; }
  }

  async function bulkApprove() {
    if (!picked.size) { toast('Select rewritten stories first.'); return; }
    const btn = $('#pl-bulk-btn'); btn.disabled = true;
    let ok = 0; const fails = [];
    const ids = [...picked]; let held = 0;
    try {
      for (const id of ids) {
        try { await call(`/v1/content/items/${id}`, { method: 'PATCH', body: { status: 'approved' } }); ok++; }
        catch (e) { if (isHeld(e)) held++; else fails.push(e.message); }
      }
      toast(`Approved ${ok}. Sites publish them within about 10 minutes.` + (held ? ` Held: no image (${held}).` : '') + (fails.length ? ` ${fails.length} held back: ${fails[0]}` : ''));
      await refresh();
    } finally { btn.disabled = false; }
  }

  // ── Editor ↔ site assignment (Users page, super admin) ──
  async function openSites(userId, name) {
    let mine = [];
    try { mine = await call(`/v1/content/users/${userId}/sites`); if (!meta) await loadMeta(); } catch (e) { toast(e.message); return; }
    $('#pl-modal-title').textContent = `Sites for ${name}`;
    $('#pl-modal-body').innerHTML = `<p class="pl-sub">Editors see and publish only on these sites. Admins and super admins see everything.</p>
      <div class="pl-sites">${meta.sites.map(s => `<label class="check-row"><input type="checkbox" value="${esc(s.domain)}" ${mine.includes(s.domain) ? 'checked' : ''}> ${esc(s.name)} <small>${esc(s.country)}</small></label>`).join('')}</div>
      <div class="login-error" id="pl-err"></div>
      <div class="modal-actions"><button type="button" class="button primary" id="pl-save-sites">Save sites</button></div>`;
    $('#pl-backdrop').classList.add('open');
    $('#pl-save-sites').onclick = async () => {
      const sites = [...document.querySelectorAll('.pl-sites input:checked')].map(i => i.value);
      try { await call(`/v1/content/users/${userId}/sites`, { method: 'PUT', body: { sites } }); toast('Sites saved.'); closeModal(); }
      catch (e) { $('#pl-err').textContent = e.message; }
    };
  }

  async function refresh() { try { await loadMeta(); } catch (e) { toast(e.message); return; } await loadItems(); }

  function init() {
    $('#pl-tabs').addEventListener('click', e => { const b = e.target.closest('[data-pl-status]'); if (!b) return; status = b.dataset.plStatus; page = 0; document.querySelectorAll('[data-pl-status]').forEach(x => x.classList.toggle('active', x === b)); loadItems(); });
    ['#pl-origin', '#pl-country', '#pl-category', '#pl-license', '#pl-site', '#pl-from', '#pl-spam'].forEach(id => $(id).addEventListener('change', () => { page = 0; loadItems(); }));
    let t; $('#pl-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { page = 0; loadItems(); }, 400); });
    $('#pl-prev').onclick = () => { page--; loadItems(); }; $('#pl-next').onclick = () => { page++; loadItems(); };
    $('#pl-refresh').onclick = refresh;
    $('#pl-all').onchange = e => { items.forEach(i => e.target.checked ? picked.add(i.id) : picked.delete(i.id)); render(); };
    $('#pl-bulk-btn').onclick = bulkApprove;
    $('#pl-body').addEventListener('change', e => { const c = e.target.closest('[data-pl-pick]'); if (!c) return; const id = +c.dataset.plPick; c.checked ? picked.add(id) : picked.delete(id); render(); });
    $('#pl-body').addEventListener('click', e => { const b = e.target.closest('[data-pl-open]'); if (b) { $('#pl-modal-title').textContent = 'Story'; open(+b.dataset.plOpen); } });
    $('#pl-modal-body').addEventListener('click', e => { const b = e.target.closest('[data-pl-act]'); if (b) act(b.dataset.plAct, b); });
    $('#pl-close').onclick = closeModal;
    $('#pl-backdrop').addEventListener('click', e => { if (e.target.id === 'pl-backdrop') closeModal(); });
    document.addEventListener('click', e => { const b = e.target.closest('[data-user-sites]'); if (b) openSites(+b.dataset.userSites, b.dataset.userName); });
    document.querySelector('[data-page="pipeline"]').addEventListener('click', () => { if (!meta) refresh(); });
  }
  window.GPHPipeline = { refresh };
  window.addEventListener('DOMContentLoaded', init);
})();
