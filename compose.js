// Write page: the team writes its own articles here — no WordPress login needed.
// Writer: write, save, send for approval. Editor / admin: also publish now, schedule, edit live, withdraw.
// The site's plugin picks a published article up within ~10 minutes (scheduled ones appear at their time).
(function () {
  const $ = s => document.querySelector(s);
  const call = (p, o) => window.GPHAuth.call(p, o);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const STATUS = { draft: 'Draft', pending: 'Waiting for approval', published: 'Published', withdrawn: 'Withdrawn' };
  const BADGE = { draft: 'source', pending: 'review', published: 'ready', withdrawn: 'failed' };
  let meta = null, cur = null, filter = '', loaded = false, dirty = false;

  function toast(m) { const el = $('#toast'); el.textContent = m; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3200); }
  const plain = html => new DOMParser().parseFromString(String(html || ''), 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
  const wordCount = html => { const t = plain(html); return t ? t.split(' ').length : 0; };
  const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);
  const fmtTime = ts => ts ? new Date(ts * 1000).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const utcToLocalInput = s => { if (!s) return ''; const d = new Date(s.replace(' ', 'T') + 'Z'); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  const localInputToUtc = v => v ? new Date(v).toISOString() : null;

  // ── list ──────────────────────────────────────────────────────────────────
  async function load() {
    try {
      if (!meta) meta = await call('/v1/compose/meta');
      const site = $('#wr-site-filter').value;
      const d = await call(`/v1/compose/articles?limit=100&status=${encodeURIComponent(filter)}&site=${encodeURIComponent(site)}&q=${encodeURIComponent($('#wr-q').value.trim())}`);
      paintFilters(d.counts);
      $('#wr-body').innerHTML = d.items.length ? d.items.map(a => `<tr data-wr-open="${a.id}" class="clickable">
        <td><div class="story-cell"><b>${esc(a.title)}</b><small>${esc(a.author_name || '—')}${a.sponsored ? ' · <span class="badge review">Sponsored</span>' : ''}</small></div></td>
        <td>${esc(a.site)}<br><small>${esc(a.category || '')}</small></td>
        <td><span class="badge ${BADGE[a.status] || ''}">${STATUS[a.status] || a.status}</span>${a.status === 'published' && a.publish_at && new Date(a.publish_at.replace(' ', 'T') + 'Z') > new Date() ? '<br><small>Scheduled ' + esc(new Date(a.publish_at.replace(' ', 'T') + 'Z').toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) + '</small>' : ''}</td>
        <td><small>${esc(a.updated_by || '')}<br>${fmtTime(a.updated_at)}</small></td>
        <td>${a.live_url ? `<a class="tiny-action" href="${esc(a.live_url)}" target="_blank" rel="noopener">View ↗</a>` : ''}</td></tr>`).join('')
        : `<tr><td colspan="5"><div class="empty-inline">No articles here yet. Click “＋ New article”.</div></td></tr>`;
      $('#nav-write-count').textContent = (d.counts.pending || 0) || '·';
      loaded = true;
    } catch (e) { $('#wr-body').innerHTML = `<tr><td colspan="5">Could not load: ${esc(e.message || e)}</td></tr>`; }
  }
  function paintFilters(c) {
    const all = Object.values(c || {}).reduce((a, b) => a + b, 0);
    const tabs = [['', 'All', all], ['draft', 'Drafts', c.draft], ['pending', 'Waiting for approval', c.pending], ['published', 'Published', c.published], ['withdrawn', 'Withdrawn', c.withdrawn]];
    $('#wr-tabs').innerHTML = tabs.map(([k, l, n]) => `<button class="tab ${filter === k ? 'active' : ''}" data-wr-tab="${k}">${l} <span>${n || 0}</span></button>`).join('');
    const sf = $('#wr-site-filter');
    if (sf.options.length <= 1 && meta) sf.innerHTML = '<option value="">All my sites</option>' + meta.sites.map(s => `<option value="${esc(s.site)}">${esc(s.name)}</option>`).join('');
  }

  // ── editor ────────────────────────────────────────────────────────────────
  function blank() {
    const s = meta.sites[0] || {};
    return { id: null, site: s.site || '', title: '', body_html: '', excerpt: '', category: '', author_name: '', seo_title: '', meta_desc: '', slug: '', focus_kw: '', tags: '', image_url: '', image_credit: '', image_alt: '', sponsored: 0, publish_at: null, status: 'draft' };
  }
  async function open(id) {
    if (!meta) meta = await call('/v1/compose/meta');
    if (!meta.sites.length) { toast('No site is assigned to you yet. Ask the admin.'); return; }
    cur = id ? await call(`/v1/compose/articles/${id}`) : blank();
    $('#wr-list').classList.add('hidden'); $('#wr-edit').classList.remove('hidden');
    paintEditor(); dirty = false; window.scrollTo(0, 0);
  }
  function close() {
    if (dirty && !confirmLeave()) return;
    $('#wr-edit').classList.add('hidden'); $('#wr-list').classList.remove('hidden'); cur = null; load();
  }
  function confirmLeave() { return window.confirm('You have unsaved changes. Leave without saving?'); }

  function paintEditor() {
    const a = cur, locked = a.status === 'published' && !meta.can_publish;
    const siteOpts = meta.sites.map(s => `<option value="${esc(s.site)}" ${s.site === a.site ? 'selected' : ''}>${esc(s.name)} (${esc(s.site)})</option>`).join('');
    $('#wr-edit').innerHTML = `
      <div class="page-heading"><div><div class="eyebrow">${a.id ? 'ARTICLE #' + a.id : 'NEW ARTICLE'} · <span class="badge ${BADGE[a.status]}">${STATUS[a.status]}</span>${a.live_url ? ` · <a href="${esc(a.live_url)}" target="_blank" rel="noopener">View on site ↗</a>` : ''}</div><h1>${a.id ? 'Edit article' : 'Write an article'}</h1>
        <p>Write in your own words. ${meta.can_publish ? 'You can publish now or schedule it.' : 'When it is ready, send it for approval — an editor publishes it.'}</p></div>
        <button class="button secondary" id="wr-back">← All articles</button></div>
      ${a.note ? `<div class="panel pl-info">Note: ${esc(a.note)}</div>` : ''}
      <div class="wr-grid">
        <div class="panel wr-main">
          <input id="wr-title" class="wr-title" maxlength="200" placeholder="Headline" value="${esc(a.title)}">
          <div class="wr-toolbar" id="wr-tools">
            <button type="button" data-cmd="formatBlock" data-val="H2" title="Section heading">H2</button>
            <button type="button" data-cmd="formatBlock" data-val="H3" title="Sub-heading">H3</button>
            <button type="button" data-cmd="formatBlock" data-val="P" title="Normal text">¶</button>
            <button type="button" data-cmd="bold" title="Bold"><b>B</b></button>
            <button type="button" data-cmd="italic" title="Italic"><i>I</i></button>
            <button type="button" data-cmd="insertUnorderedList" title="Bullet list">• List</button>
            <button type="button" data-cmd="insertOrderedList" title="Numbered list">1. List</button>
            <button type="button" data-cmd="formatBlock" data-val="BLOCKQUOTE" title="Quote">❝</button>
            <button type="button" data-cmd="link" title="Link">🔗</button>
            <button type="button" data-cmd="unlink" title="Remove link">⨯🔗</button>
            <span class="wr-words" id="wr-words"></span>
          </div>
          <div id="wr-body-ed" class="wr-body" contenteditable="true" data-placeholder="Start writing… Use H2 for section headings.">${a.body_html || ''}</div>
          <label class="wr-label">Short summary (shown in lists and shares)<textarea id="wr-excerpt" rows="2" maxlength="600" placeholder="One or two sentences">${esc(a.excerpt)}</textarea></label>
        </div>
        <div class="wr-side">
          <div class="panel wr-box"><h3>Publish</h3>
            <label>Website<select id="wr-site" ${a.status === 'published' ? 'disabled' : ''}>${siteOpts}</select></label>
            <label>Section (category)<select id="wr-cat"></select></label>
            <label>Byline (pen name)<input id="wr-author" maxlength="80" placeholder="e.g. Aisha Khan" value="${esc(a.author_name)}"></label>
            <label>Publish date &amp; time <small>(your local time; empty = now)</small><input id="wr-when" type="datetime-local" value="${utcToLocalInput(a.publish_at)}"></label>
            <label class="check-row"><input type="checkbox" id="wr-sponsored" ${a.sponsored ? 'checked' : ''}> Sponsored / paid article (shows a “Sponsored” label)</label>
            <div class="wr-actions" id="wr-actions"></div>
          </div>
          <div class="panel wr-box"><h3>Featured picture</h3>
            <div id="wr-img-prev" class="wr-img-prev">${a.image_url ? `<img src="${esc(a.image_url)}" alt="">` : '<span>No picture yet</span>'}</div>
            <label class="button secondary wr-upload">Upload picture<input type="file" id="wr-img-file" accept="image/jpeg,image/png,image/webp" hidden></label>
            <label>…or picture address<input id="wr-img-url" placeholder="https://…" value="${esc(a.image_url)}"></label>
            <label>Credit<input id="wr-img-credit" maxlength="200" placeholder="Photo: name / source" value="${esc(a.image_credit)}"></label>
            <label>Alt text (what the picture shows)<input id="wr-img-alt" maxlength="200" value="${esc(a.image_alt)}"></label>
            <p class="wr-hint">Use only your own photos or ones you have the right to use. Never copy pictures from other news sites.</p>
          </div>
          <div class="panel wr-box"><h3>SEO</h3>
            <label>Focus keyword<input id="wr-kw" maxlength="80" placeholder="e.g. dubai metro" value="${esc(a.focus_kw)}"></label>
            <label>SEO title <small id="wr-st-n"></small><input id="wr-seo-title" maxlength="120" placeholder="Defaults to the headline" value="${esc(a.seo_title)}"></label>
            <label>Meta description <small id="wr-md-n"></small><textarea id="wr-meta" rows="3" maxlength="320" placeholder="What the reader gets, 120–160 characters">${esc(a.meta_desc)}</textarea></label>
            <label>URL slug<input id="wr-slug" maxlength="120" placeholder="auto from headline" value="${esc(a.slug)}"></label>
            <label>Tags <small>(comma separated)</small><input id="wr-tags" maxlength="400" placeholder="Dubai, Transport" value="${esc(a.tags)}"></label>
            <div class="wr-serp" id="wr-serp"></div>
            <ul class="wr-checks" id="wr-checks"></ul>
          </div>
        </div>
      </div>`;
    paintCats(); paintActions(); refreshSeo();
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) {}
    if (locked) $('#wr-edit').querySelectorAll('input,textarea,select,[contenteditable]').forEach(el => { el.disabled = true; el.contentEditable = 'false'; });
  }
  function paintCats() {
    const s = meta.sites.find(x => x.site === $('#wr-site').value) || { cats: [] };
    const cats = s.cats.length ? s.cats : ['News'];
    const curCat = cur.category && !cats.includes(cur.category) ? [cur.category] : [];
    $('#wr-cat').innerHTML = cats.concat(curCat).map(c => `<option ${c === cur.category ? 'selected' : ''}>${esc(c)}</option>`).join('');
  }
  function paintActions() {
    const a = cur, p = meta.can_publish, when = $('#wr-when') && $('#wr-when').value;
    const future = when && new Date(when) > new Date();
    const b = [];
    if (a.status !== 'published') b.push(`<button class="button secondary" data-wr-act="save">💾 Save draft</button>`);
    if (a.status === 'draft' && !p) b.push(`<button class="button primary" data-wr-act="submit">Send for approval →</button>`);
    if (a.status === 'pending' && !p) b.push(`<button class="button secondary" data-wr-act="back_to_draft">↩ Back to draft</button>`);
    if (p && a.status !== 'published') b.push(`<button class="button primary" data-wr-act="publish">${future ? '🕒 Schedule' : '🚀 Publish now'}</button>`);
    if (a.status === 'published' && p) b.push(`<button class="button primary" data-wr-act="save">💾 Update live article</button>`, `<button class="button secondary danger" data-wr-act="withdraw">Withdraw from site</button>`);
    if (a.id && ['draft', 'pending'].includes(a.status)) b.push(`<button class="text-link danger" data-wr-act="delete">Delete draft</button>`);
    $('#wr-actions').innerHTML = b.join('');
  }

  // loose text typed straight into the editor becomes proper <p> paragraphs
  function normalizeBody() {
    const ed = $('#wr-body-ed'); const block = /^(P|H2|H3|H4|UL|OL|BLOCKQUOTE|FIGURE)$/;
    let p = null;
    [...ed.childNodes].forEach(n => {
      if (n.nodeType === 1 && block.test(n.tagName)) { p = null; return; }
      if (n.nodeType === 1 && n.tagName === 'DIV') { const np = document.createElement('p'); np.innerHTML = n.innerHTML; ed.replaceChild(np, n); p = null; return; }
      if (n.nodeType === 3 && !n.textContent.trim()) return;
      if (!p) { p = document.createElement('p'); ed.insertBefore(p, n); }
      p.appendChild(n);
    });
    ed.querySelectorAll('p').forEach(x => { if (!x.textContent.trim() && !x.querySelector('img')) x.remove(); });
  }
  function collect() {
    normalizeBody();
    return {
      site: $('#wr-site').value, title: $('#wr-title').value.trim(), body_html: $('#wr-body-ed').innerHTML,
      excerpt: $('#wr-excerpt').value.trim(), category: $('#wr-cat').value, author_name: $('#wr-author').value.trim(),
      seo_title: $('#wr-seo-title').value.trim(), meta_desc: $('#wr-meta').value.trim(), slug: $('#wr-slug').value.trim(),
      focus_kw: $('#wr-kw').value.trim(), tags: $('#wr-tags').value.trim(), image_url: $('#wr-img-url').value.trim(),
      image_credit: $('#wr-img-credit').value.trim(), image_alt: $('#wr-img-alt').value.trim(),
      sponsored: $('#wr-sponsored').checked, publish_at: localInputToUtc($('#wr-when').value),
    };
  }
  async function save(quiet) {
    const body = collect();
    if (body.title.length < 5) { toast('Write a headline first (at least 5 characters).'); return null; }
    if (!body.slug) body.slug = slugify(body.title);
    cur = cur.id ? await call(`/v1/compose/articles/${cur.id}`, { method: 'PATCH', body })
                 : await call('/v1/compose/articles', { method: 'POST', body });
    dirty = false;
    if (!quiet) toast(cur.status === 'published' ? 'Saved. The site updates within about 10 minutes.' : 'Draft saved.');
    return cur;
  }
  async function act(kind) {
    try {
      if (kind === 'save') { await save(); paintEditor(); return; }
      if (kind === 'delete') { if (!confirm('Delete this draft? This cannot be undone.')) return; await call(`/v1/compose/articles/${cur.id}`, { method: 'DELETE' }); dirty = false; toast('Draft deleted.'); close(); return; }
      if (kind === 'withdraw' && !confirm('Take this article off the website? It becomes a draft on the site; you can publish it again later.')) return;
      if (kind === 'publish') {
        const issues = checks().filter(c => c.must && !c.ok);
        if (issues.length) { toast('Fix first: ' + issues.map(c => c.label).join(', ')); return; }
      }
      if (kind !== 'withdraw') { if (!(await save(true))) return; }
      cur = await call(`/v1/compose/articles/${cur.id}/action`, { method: 'POST', body: { action: kind } });
      toast({ submit: 'Sent for approval.', back_to_draft: 'Back to draft.', publish: 'Published — it appears on the site within about 10 minutes.', withdraw: 'Withdrawn — the site takes it down within about 10 minutes.' }[kind]);
      paintEditor();
    } catch (e) { toast(e.message || String(e)); }
  }

  // ── SEO helpers ───────────────────────────────────────────────────────────
  function checks() {
    const t = $('#wr-title').value.trim(), st = $('#wr-seo-title').value.trim() || t, md = $('#wr-meta').value.trim();
    const kw = $('#wr-kw').value.trim().toLowerCase(), html = $('#wr-body-ed').innerHTML, words = wordCount(html);
    const first = plain((html.match(/<p[^>]*>[\s\S]*?<\/p>/i) || [html.slice(0, 600)])[0]).toLowerCase();
    return [
      { label: 'at least 300 words', ok: words >= 300, must: false, info: `${words} words` },
      { label: 'at least 150 words', ok: words >= 150, must: true },
      { label: 'featured picture', ok: !!$('#wr-img-url').value.trim(), must: true },
      { label: 'SEO title 30–60 characters', ok: st.length >= 30 && st.length <= 60, info: `${st.length}` },
      { label: 'meta description 120–160 characters', ok: md.length >= 120 && md.length <= 160, info: `${md.length}` },
      { label: 'focus keyword in SEO title', ok: !!kw && st.toLowerCase().includes(kw) },
      { label: 'focus keyword in first paragraph', ok: !!kw && first.includes(kw) },
      { label: 'at least one H2 section heading', ok: /<h2/i.test(html) },
      { label: 'picture alt text', ok: !!$('#wr-img-alt').value.trim() },
    ].filter((c, i) => !(i === 1 && words >= 300));
  }
  function refreshSeo() {
    if (!$('#wr-serp')) return;
    const t = $('#wr-title').value.trim(), st = $('#wr-seo-title').value.trim() || t, md = $('#wr-meta').value.trim() || plain($('#wr-body-ed').innerHTML).slice(0, 155);
    const slug = $('#wr-slug').value.trim() || slugify(t);
    $('#wr-st-n').textContent = `(${st.length}/60)`; $('#wr-md-n').textContent = `(${($('#wr-meta').value.trim()).length}/160)`;
    $('#wr-serp').innerHTML = `<div class="serp-url">${esc($('#wr-site').value)} › ${esc(slug)}</div><div class="serp-title">${esc(st.slice(0, 65))}${st.length > 65 ? '…' : ''}</div><div class="serp-desc">${esc(md.slice(0, 160))}${md.length > 160 ? '…' : ''}</div>`;
    $('#wr-checks').innerHTML = checks().map(c => `<li class="${c.ok ? 'ok' : c.must ? 'bad' : 'warn'}">${c.ok ? '✓' : c.must ? '✗' : '!'} ${esc(c.label)}${c.info ? ` <small>(${esc(c.info)})</small>` : ''}</li>`).join('');
    $('#wr-words').textContent = `${wordCount($('#wr-body-ed').innerHTML)} words`;
  }

  // ── picture upload: shrink in the browser (max 1600 px, JPEG) ─────────────
  async function upload(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast('Use a JPEG, PNG or WebP picture.'); return; }
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    let q = 0.85, data = cv.toDataURL('image/jpeg', q);
    while (data.length > 1_300_000 && q > 0.45) { q -= 0.1; data = cv.toDataURL('image/jpeg', q); }
    $('#wr-img-prev').innerHTML = '<span>Uploading…</span>';
    try {
      const r = await call('/v1/compose/image', { method: 'POST', body: { data } });
      $('#wr-img-url').value = r.url; $('#wr-img-prev').innerHTML = `<img src="${esc(r.url)}" alt="">`; dirty = true; refreshSeo();
      if (!$('#wr-img-alt').value) $('#wr-img-alt').focus();
    } catch (e) { $('#wr-img-prev').innerHTML = '<span>Upload failed</span>'; toast(e.message || String(e)); }
  }

  // ── events ────────────────────────────────────────────────────────────────
  function bind() {
    const page = $('#page-write');
    page.addEventListener('click', e => {
      const t = e.target;
      if (t.closest('#wr-new')) { open(null); return; }
      if (t.closest('#wr-back')) { close(); return; }
      const tab = t.closest('[data-wr-tab]'); if (tab) { filter = tab.dataset.wrTab; load(); return; }
      const row = t.closest('[data-wr-open]'); if (row && !t.closest('a')) { open(row.dataset.wrOpen); return; }
      const a = t.closest('[data-wr-act]'); if (a) { act(a.dataset.wrAct); return; }
      const tool = t.closest('#wr-tools [data-cmd]');
      if (tool) {
        e.preventDefault(); $('#wr-body-ed').focus();
        const c = tool.dataset.cmd;
        if (c === 'link') { const u = prompt('Link address (https://…)'); if (u && /^https?:\/\//.test(u)) document.execCommand('createLink', false, u); }
        else document.execCommand(c, false, tool.dataset.val ? `<${tool.dataset.val}>` : null);
        dirty = true; refreshSeo();
      }
    });
    page.addEventListener('input', e => { if (e.target.closest('#wr-edit')) { dirty = true; if (e.target.id === 'wr-title' && !cur.slug && !$('#wr-slug').dataset.touched) $('#wr-slug').value = slugify(e.target.value); if (e.target.id === 'wr-slug') e.target.dataset.touched = 1; refreshSeo(); } });
    page.addEventListener('change', e => {
      if (e.target.id === 'wr-site') { cur.category = ''; paintCats(); refreshSeo(); }
      if (e.target.id === 'wr-when') paintActions();
      if (e.target.id === 'wr-img-file') upload(e.target.files[0]);
      if (e.target.id === 'wr-img-url') { const u = e.target.value.trim(); $('#wr-img-prev').innerHTML = u ? `<img src="${esc(u)}" alt="">` : '<span>No picture yet</span>'; }
      if (e.target.id === 'wr-site-filter') load();
    });
    // paste as clean text paragraphs (no styles from Word / other sites)
    page.addEventListener('paste', e => {
      if (e.target.closest('#wr-body-ed')) {
        e.preventDefault();
        const txt = (e.clipboardData || window.clipboardData).getData('text/plain');
        const html = txt.split(/\n{2,}|\r\n\r\n/).map(p => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');
        document.execCommand('insertHTML', false, html); dirty = true; refreshSeo();
      }
    });
    document.querySelector('[data-page="write"]').addEventListener('click', () => { if (!cur) load(); });
    let qt; $('#wr-q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(load, 300); });
    window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  }

  window.GPHWrite = { load, open, get loaded() { return loaded; } };
  document.addEventListener('DOMContentLoaded', bind);
})();
