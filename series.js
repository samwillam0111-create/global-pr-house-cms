// Series page: add, view, edit and delete series, each on one website with its own page address.
// Every entry follows the normal road: AI rewrite -> Review -> approved by an editor -> the site publishes it.
// This page never publishes. All rules are enforced by the API (/v1/series, series.py).
(function () {
  const $ = s => document.querySelector(s);
  const call = (p, o) => window.GPHAuth.call(p, o);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TYPE = { people: 'People', places: 'Places', products: 'Products', events: 'Events', other: 'Other' };
  const LABEL = { people: 'Designation', places: 'City and state', products: 'Brand', events: 'Date and place', other: 'Short line' };
  const STAGE = {
    needs_facts: ['Needs facts', 'review'], needs_photo: ['Needs photo', 'review'], ready: ['Ready for AI', 'source'], review: ['In Review', 'destination'],
    approved: ['Approved', 'active'], published: ['Published', 'active'], rejected: ['Rejected', 'failed'],
  };
  let meta = null, list = [], cur = null, entry = null, tab = '', deleted = false, busy = false;

  function toast(m) { const el = $('#toast'); el.textContent = m; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3400); }
  const badge = k => { const [l, c] = STAGE[k] || [k, 'review']; return `<span class="badge ${c}">${l}</span>`; };
  const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
  const plain = html => new DOMParser().parseFromString(String(html || ''), 'text/html').body.textContent.trim();
  const words = t => (String(t || '').trim().match(/\S+/g) || []).length;
  const opts = (a, v) => a.map(([k, l]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('');

  // ── list ──
  async function load() {
    try {
      meta = await call('/v1/series' + (deleted ? '?deleted=true' : ''));
      list = meta.series;
    } catch (e) { $('#sr-list').innerHTML = `<div class="panel"><div class="empty-inline">${esc(e.message)}</div></div>`; return; }
    $('#sr-add').classList.toggle('hidden', !meta.can_manage);
    $('#sr-deleted-row').classList.toggle('hidden', !meta.can_manage);
    if (!deleted) $('#nav-series-count').textContent = list.length;
    const keep = $('#sr-site').value;
    $('#sr-site').innerHTML = '<option value="">All websites</option>' + [...new Set(list.map(s => s.site))].map(d => `<option ${d === keep ? 'selected' : ''}>${esc(d)}</option>`).join('');
    paintList();
  }
  function paintList() {
    const site = $('#sr-site').value, q = $('#sr-q').value.trim().toLowerCase();
    const rows = list.filter(s => (!site || s.site === site) && (!q || (s.name + ' ' + s.path).toLowerCase().includes(q)));
    $('#sr-body').innerHTML = rows.map(s => {
      const c = s.counts, wait = (c.needs_facts || 0) + (c.needs_photo || 0) + (c.ready || 0);
      return `<tr>
        <td><b>${esc(s.name)}</b><small class="pl-sub">${esc(TYPE[s.type] || s.type)} · /${esc(s.path)}/</small></td>
        <td>${esc(s.site_name)}<small class="pl-sub">${esc(s.site)}</small></td>
        <td>${s.total}<small class="pl-sub">${wait} to prepare · ${c.review || 0} in Review · ${c.published || 0} published</small></td>
        <td>${s.status === 'active' ? '<span class="badge active">Active</span>' : s.status === 'deleted' ? '<span class="badge failed">Deleted</span>' : '<span class="badge disabled">Paused</span>'}
          <small class="pl-sub">${s.per_day ? s.per_day + ' a day prepared' + (s.find_in ? ', names found automatically' : '') : 'Prepared by hand'}</small></td>
        <td class="sr-acts">${s.status === 'deleted' ? `<button class="tiny-action" data-sr="restore" data-id="${s.id}">Restore</button>` : `
          <button class="tiny-action" data-sr="view" data-id="${s.id}">View</button>
          ${meta.can_manage ? `<button class="tiny-action" data-sr="edit" data-id="${s.id}">Edit</button><button class="tiny-action sr-del" data-sr="delete" data-id="${s.id}">Delete</button>` : ''}`}</td></tr>`;
    }).join('') || `<tr><td colspan="5" class="empty-inline">${deleted ? 'No deleted series.' : list.length ? 'No series match.' : meta.can_manage ? 'No series yet. Use “Add series” to make the first one.' : 'No series on your websites yet.'}</td></tr>`;
  }

  // ── one series ──
  async function view(id) {
    try { cur = await call('/v1/series/' + id); } catch (e) { toast(e.message); return; }
    $('#sr-list').classList.add('hidden'); $('#sr-one').classList.remove('hidden');
    paintOne();
  }
  function back() { cur = null; tab = ''; $('#sr-one').classList.add('hidden'); $('#sr-list').classList.remove('hidden'); load(); }
  function paintOne() {
    const s = cur, c = s.counts, rows = s.entries.filter(e => !tab || e.stage === tab);
    const stat = (l, n) => `<div class="mini-stat"><span>${l}</span><b>${n || 0}</b></div>`;
    $('#sr-one').innerHTML = `
      <button class="text-link sr-back" data-sr="back">← All series</button>
      <div class="sr-head"><div><h2>${esc(s.name)}</h2>
        <p>${esc(s.site_name)} · <a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url)} ↗</a></p>${s.description ? `<p>${esc(s.description)}</p>` : ''}${s.find_in ? `<p><b>Names are found automatically.</b> ${esc(s.find_note || 'The first search runs within the hour.')}</p>` : ''}</div>
        <div class="sr-head-acts">${s.can_manage ? '<button class="button secondary" data-sr="edit">Edit series</button>' : ''}
          ${c.review ? '<button class="button secondary" data-sr="review-all">Go to Review →</button>' : ''}<button class="button secondary" data-sr="bulk">Add many names</button><button class="button primary" data-sr="new">＋ Add entry</button></div></div>
      <div class="sr-stats">${stat('To prepare', (c.needs_facts || 0) + (c.needs_photo || 0) + (c.ready || 0))}${stat('In Review', c.review)}${stat('Approved, waiting for the site', c.approved)}${stat('Published', c.published)}</div>
      <div class="tabs sr-tabs">${[['', 'All']].concat(Object.keys(STAGE).filter(k => c[k]).map(k => [k, STAGE[k][0]])).map(([k, l]) => `<button class="tab ${k === tab ? 'active' : ''}" data-sr-tab="${k}">${l} <span>${k ? c[k] : s.total}</span></button>`).join('')}</div>
      <div class="panel table-panel"><table><thead><tr><th>ENTRY</th><th>STAGE</th><th>LAST CHANGE</th><th></th></tr></thead><tbody>${rows.map(e => `<tr>
        <td><div class="story-cell sr-cell">${e.image_url ? `<img src="${esc(e.image_url)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<i>No photo</i>'}<span><b>${esc(e.name)}</b><small>${esc(e.label || e.rw_title || '')}</small></span></div></td>
        <td>${badge(e.stage)}${e.error ? `<small class="pl-sub warn">${esc(e.error)}</small>` : ''}${e.published_url ? `<small class="pl-sub"><a href="${esc(e.published_url)}" target="_blank" rel="noopener">View live ↗</a></small>` : ''}</td>
        <td>${new Date(e.updated_at * 1000).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}<small class="pl-sub">${esc(e.updated_by || '')}</small></td>
        <td class="sr-acts"><button class="tiny-action" data-sr="open" data-id="${e.id}">${e.stage === 'published' ? 'View' : 'Open'}</button></td></tr>`).join('') || '<tr><td colspan="4" class="empty-inline">Nothing here yet.</td></tr>'}</tbody></table></div>`;
  }

  // ── dialogs ──
  function dialog(title, html, small) { $('#sr-title').textContent = title; $('#sr-form').innerHTML = html; $('#sr-backdrop .modal').classList.toggle('pl-modal', !small); $('#sr-backdrop').classList.add('open'); $('#sr-backdrop .modal').scrollTop = 0; }
  function close() { $('#sr-backdrop').classList.remove('open'); entry = null; }
  const err = m => { const el = $('#sr-err'); if (el) { el.textContent = m; if (m) el.scrollIntoView({ block: 'nearest' }); } };
  function note(m) { $('#sr-note').textContent = m; $('#sr-note').classList.toggle('hidden', !m); $('#sr-backdrop .modal').scrollTop = 0; }
  const actions = b => `<div class="login-error" id="sr-err"></div><div class="modal-actions pl-actions">${b}</div>`;

  function seriesForm(s) {
    const n = s || { name: '', site: '', path: '', type: 'people', label_name: 'Designation', description: '', category: '', guide: '', per_day: 0, status: 'active', find_in: '', max_age: 0, find_words: '', find_skip: '' };
    const auto = !!n.find_in;
    dialog(s ? 'Edit series' : 'Add a series', `<input type="hidden" id="sr-id" value="${s ? s.id : ''}">
      <label>Series name<input id="sr-name" maxlength="120" value="${esc(n.name)}" placeholder="e.g. 30 Founders to Watch"></label>
      <label>Website<select id="sr-f-site"><option value="">Choose a website…</option>${opts(meta.sites.map(x => [x.site, `${x.name} — ${x.site}`]), n.site)}</select></label>
      <label>Page address<input id="sr-path" maxlength="200" value="${esc(n.path)}" placeholder="founders-to-watch"></label><small class="pl-sub" id="sr-url"></small>
      <div class="pl-grid"><label>Type<select id="sr-type">${opts(meta.types.map(t => [t, TYPE[t]]), n.type)}</select></label>
        <label>Line under each name is called<input id="sr-label" maxlength="40" value="${esc(n.label_name)}"></label>
        <label>Section on the website<input id="sr-cat" maxlength="60" value="${esc(n.category)}" placeholder="Empty: the site chooses"></label></div>
      <label>Short description (shown on the series page)<textarea id="sr-desc" rows="2" maxlength="500">${esc(n.description)}</textarea></label>
      <label>Writing notes for the AI<textarea id="sr-guide" rows="2" maxlength="1000" placeholder="e.g. Start with what the company does.">${esc(n.guide)}</textarea></label>
      <label>Where do the names come from?<select id="sr-auto">${opts([['', 'I add the names myself'], ['1', 'Find names automatically (Wikipedia)']], auto ? '1' : '')}</select></label>
      <div id="sr-find" class="sr-find ${auto ? '' : 'hidden'}">
        <label>Search for a topic</label>
        <div class="sr-photo-tools"><input id="sr-tq" maxlength="100" placeholder="e.g. Museums in Chicago" aria-label="Search for a topic"><button type="button" class="tiny-action" data-sr="topics">Search</button></div>
        <div id="sr-topics" class="sr-topics"></div>
        <label>Topics to use, one per line (the first is used first)<textarea id="sr-in" rows="4" maxlength="2000">${esc(n.find_in)}</textarea></label>
        <label>Only use names described with one of these words<input id="sr-words" maxlength="300" value="${esc(n.find_words)}" placeholder="e.g. founder, entrepreneur, executive"></label><small class="pl-sub">Wikipedia describes every person and place in one line. Separate words with commas. Empty: no limit.</small>
        <div class="sr-two"><label id="sr-age-box">Only people under this age<input id="sr-age" type="number" min="20" max="100" value="${n.max_age || ''}" placeholder="Empty: any age"></label>
          <label>Never add these names, one per line<textarea id="sr-skip" rows="2" maxlength="4000">${esc(n.find_skip)}</textarea></label></div>
        <button type="button" class="tiny-action" data-sr="test-topics">Test: show what it finds</button><div id="sr-test" class="pl-sub" role="status"></div>
      </div>
      <div class="pl-grid"><label>Entries to prepare a day<select id="sr-day">${opts([[0, 'None, I do it by hand']].concat([1, 2, 3, 5, 10].concat([1, 2, 3, 5, 10, 0].includes(n.per_day) ? [] : [n.per_day]).sort((a, b) => a - b).map(x => [x, String(x)])), n.per_day)}</select></label>
        <label>Status<select id="sr-status">${opts([['active', 'Active'], ['paused', 'Paused']], n.status === 'paused' ? 'paused' : 'active')}</select></label></div>
      <div class="modal-note">Daily preparing finds the facts and a free photo and writes the article. With automatic names, it also chooses the person or place. It then waits in Review. Nothing is published until an editor approves it.</div>
      ${actions('<button type="button" class="button secondary" data-sr="close">Cancel</button><button type="button" class="button primary" data-sr="save-series">Save series</button>')}`);
    paintUrl();
    const findBox = () => { $('#sr-find').classList.toggle('hidden', !$('#sr-auto').value); $('#sr-age-box').classList.toggle('hidden', $('#sr-type').value !== 'people'); };
    findBox();
    $('#sr-auto').addEventListener('change', () => { findBox(); if ($('#sr-auto').value && $('#sr-day').value === '0') $('#sr-day').value = '1'; });
    $('#sr-type').addEventListener('change', findBox);
    $('#sr-tq').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('[data-sr="topics"]').click(); } });
    let touched = !!s;
    $('#sr-path').addEventListener('input', () => { touched = true; paintUrl(); });
    $('#sr-name').addEventListener('input', () => { if (!touched) { $('#sr-path').value = slug($('#sr-name').value); paintUrl(); } });
    $('#sr-f-site').addEventListener('change', paintUrl);
    $('#sr-type').addEventListener('change', () => { if (Object.values(LABEL).includes($('#sr-label').value) || !$('#sr-label').value) $('#sr-label').value = LABEL[$('#sr-type').value]; });
  }
  function paintUrl() {
    const p = $('#sr-path').value.trim();
    $('#sr-url').textContent = !p ? '' : /^https?:/i.test(p) ? p : `https://${$('#sr-f-site').value || 'website'}/${p.replace(/^\/|\/$/g, '')}/`;
  }
  const readFind = () => { const on = !!$('#sr-auto').value; return { find_in: on ? $('#sr-in').value : '', max_age: on && $('#sr-type').value === 'people' ? +$('#sr-age').value || 0 : 0, find_words: $('#sr-words').value, find_skip: $('#sr-skip').value }; };
  async function searchTopics() {
    const q = $('#sr-tq').value.trim(); if (q.length < 2) return err('Type a topic to search for.');
    const r = await call('/v1/series/topics?q=' + encodeURIComponent(q));
    $('#sr-topics').innerHTML = r.topics.map(t => `<button type="button" class="tiny-action" data-sr="add-topic" data-name="${esc(t.name)}">＋ ${esc(t.name)} (${t.pages})</button>`).join('') || '<small class="pl-sub">Nothing found. Try other words.</small>';
  }
  function addTopic(b) {
    const have = $('#sr-in').value.split('\n').map(x => x.trim()).filter(Boolean);
    if (!have.includes(b.dataset.name)) $('#sr-in').value = have.concat(b.dataset.name).join('\n');
    b.remove();
  }
  async function testTopics() {
    $('#sr-test').textContent = '';
    const r = await call('/v1/series/topics/test', { method: 'POST', body: { type: $('#sr-type').value, ...readFind() } });
    $('#sr-test').textContent = r.possible ? `${r.possible} possible names from ${r.looked_at} pages, for example: ${r.names.join(', ')}. Each one is checked again (facts, licence, still open, fits the series) before it is used.` : `No usable names in ${r.looked_at} pages. Try another topic.`;
  }
  async function saveSeries() {
    const id = $('#sr-id').value;
    const body = { name: $('#sr-name').value, site: $('#sr-f-site').value, path: $('#sr-path').value, type: $('#sr-type').value, label_name: $('#sr-label').value, category: $('#sr-cat').value,
      description: $('#sr-desc').value, guide: $('#sr-guide').value, per_day: +$('#sr-day').value, status: $('#sr-status').value, ...readFind() };
    if ($('#sr-auto').value && !body.find_in.trim()) return err('Add at least one topic, or choose “I add the names myself”.');
    if (!body.name.trim()) return err('Give the series a name.');
    if (!body.site) return err('Choose a website.');
    if (!body.path.trim()) return err('Add the page address.');
    const s = await call('/v1/series' + (id ? '/' + id : ''), { method: id ? 'PATCH' : 'POST', body });
    toast('Series saved.'); close(); await load(); await view(s.id);
  }
  function askDelete(s) {
    const live = s.counts.published || 0;
    dialog('Delete this series?', `<p>“${esc(s.name)}” on ${esc(s.site)} will be removed, and its page on the website will close.</p>
      <p>${s.total - live} unpublished entries leave the Pipeline and Review. ${live ? `${live} published posts stay on the website as normal posts.` : ''} You can bring it back with “Show deleted” → Restore.</p>
      ${actions(`<button type="button" class="button secondary" data-sr="close">Keep it</button><button type="button" class="button primary sr-danger" data-sr="delete-yes" data-id="${s.id}">Delete series</button>`)}`, true);
  }
  function bulkForm() {
    dialog('Add many names', `<label>One per line: Name | ${esc(cur.label_name)}<textarea id="sr-lines" rows="9" placeholder="Name of person or place | ${esc(cur.label_name)}"></textarea></label>
      <div class="modal-note">Up to 100 at a time. Names already in this series are skipped. Each one still needs facts and a photo before the AI can write it.</div>
      ${actions('<button type="button" class="button secondary" data-sr="close">Cancel</button><button type="button" class="button primary" data-sr="save-bulk">Add names</button>')}`, true);
  }

  // ── entry ──
  async function openEntry(id) {
    try { entry = id ? await call('/v1/series/entries/' + id) : { name: '', label: '', facts: '', source_name: '', source_url: '', image_url: '', image_credit: '', image_link: '', image_license: '', rw_title: '', rw_body: '', stage: '', label_name: cur.label_name, events: [] }; }
    catch (e) { toast(e.message); return; }
    paintEntry();
  }
  function paintEntry() {
    const e = entry, live = e.stage === 'published', ro = live ? 'disabled' : '';
    dialog(e.id ? e.name : 'Add entry', `<div id="sr-note" class="modal-note sr-note hidden"></div>
      ${e.stage ? `<div class="rv-meta">${badge(e.stage)}${e.error ? `<small class="warn">${esc(e.error)}</small>` : ''}</div>` : ''}
      ${live ? '<div class="modal-note">This entry is on the website. Change or remove it in WordPress.</div>' : e.stage === 'approved' ? '<div class="modal-note">Approved. If you save a change now, it goes back to Review.</div>' : ''}
      <div class="sr-two"><label>Name<input id="se-name" maxlength="160" value="${esc(e.name)}" ${ro}></label><label>${esc(e.label_name)}<input id="se-label" maxlength="160" value="${esc(e.label)}" ${ro}></label></div>
      <h3 class="sr-h">1. Facts</h3>
      ${live ? '' : '<button type="button" class="tiny-action" data-sr="fill">Find facts and photo on Wikipedia</button>'}
      <label>What is known (the AI may only use this)<textarea id="se-facts" class="sr-text" rows="6" ${ro}>${esc(e.facts)}</textarea></label><small class="pl-sub" id="se-count"></small>
      <div class="sr-two"><label>Source link<input id="se-src" value="${esc(e.source_url)}" placeholder="https://" ${ro}></label><label>Source name<input id="se-srcn" maxlength="100" value="${esc(e.source_name === 'Not added yet' ? '' : e.source_name)}" ${ro}></label></div>
      <h3 class="sr-h">2. Photo</h3>
      <div id="se-prev"></div>
      ${live ? '' : `<div class="sr-photo-tools"><input id="se-q" value="${esc(e.name)}" aria-label="Search free photos"><button type="button" class="tiny-action" data-sr="photos">Search free photos</button><label class="tiny-action sr-up">Upload my photo<input type="file" id="se-file" accept="image/jpeg,image/png,image/webp" hidden></label></div><div id="se-photos" class="sr-photos"></div>`}
      <div class="sr-two"><label>Photo link<input id="se-img" value="${esc(e.image_url)}" ${ro}></label><label>Licence<select id="se-lic" ${ro}><option value="">Choose…</option>${opts(meta.licences.map(l => [l, l]), e.image_license)}</select></label></div>
      <div class="sr-two"><label>Photo credit<input id="se-credit" maxlength="250" value="${esc(e.image_credit)}" ${ro}></label><label>Photo page link<input id="se-ilink" value="${esc(e.image_link)}" ${ro}></label></div>
      <h3 class="sr-h">3. Article</h3>
      <label>Title<input id="se-rwt" maxlength="200" value="${esc(e.rw_title)}" ${ro}></label>
      <label>Text (HTML)<textarea id="se-rwb" rows="9" ${ro}>${esc(e.rw_body)}</textarea></label>
      ${e.similarity != null ? `<small class="pl-sub">Overlap with the facts: ${Math.round(e.similarity * 100)}% (must be under 25% to approve)</small>` : ''}
      ${e.events && e.events.length ? `<details class="sr-hist"><summary>History</summary>${e.events.map(v => `<div class="pl-sub">${new Date(v.at * 1000).toLocaleString('en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${esc(v.user)} · ${esc(String(v.action).replace(/_/g, ' '))}</div>`).join('')}</details>` : ''}
      ${live ? actions('<button type="button" class="button secondary" data-sr="close">Close</button>') : actions(`
        ${e.id ? '<button type="button" class="button secondary sr-del" data-sr="delete-entry">Delete</button>' : ''}
        <button type="button" class="button secondary" data-sr="save-entry">Save</button>
        <button type="button" class="button ${e.stage === 'review' ? 'secondary' : 'primary'}" data-sr="rewrite">✦ AI rewrite</button>
        ${e.stage === 'review' ? '<button type="button" class="button primary" data-sr="to-review">Go to Review →</button>' : ''}`)}`);
    paintPhoto(); count();
    if (!live) {
      $('#se-facts').addEventListener('input', count);
      $('#se-img').addEventListener('change', paintPhoto);
      $('#se-file').addEventListener('change', ev => upload(ev.target.files[0]));
      $('#se-q').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('[data-sr="photos"]').click(); } });
    }
  }
  function count() { const n = words(plain($('#se-facts').value)); $('#se-count').textContent = `${n} words (the AI needs at least ${meta.min_fact_words})`; }
  function paintPhoto() {
    const u = $('#se-img').value.trim(), box = $('#se-prev');
    if (!/^https?:\/\//.test(u)) { box.innerHTML = '<div class="rv-noimg">No photo yet. Without a photo, credit and allowed licence this entry cannot be approved.</div>'; return; }
    box.innerHTML = `<figure class="rv-figure sr-fig"><img src="${esc(u)}" alt="" referrerpolicy="no-referrer"><figcaption>${esc($('#se-credit').value)}</figcaption></figure>`;
    box.querySelector('img').onerror = () => { box.innerHTML = '<div class="rv-noimg rv-noimg-block">This photo link does not open. Choose another photo.</div>'; };
  }
  const readEntry = () => ({ name: $('#se-name').value, label: $('#se-label').value, facts: $('#se-facts').value, source_url: $('#se-src').value, source_name: $('#se-srcn').value, image_url: $('#se-img').value, image_credit: $('#se-credit').value,
    image_link: $('#se-ilink').value, image_license: $('#se-lic').value, rw_title: $('#se-rwt').value, rw_body: $('#se-rwb').value });
  const FIELDS = ['name', 'label', 'facts', 'source_url', 'source_name', 'image_url', 'image_credit', 'image_link', 'image_license', 'rw_title', 'rw_body'];
  function changed() {
    if (!entry.id) return true;
    const v = readEntry(), old = { ...entry, source_name: entry.source_name === 'Not added yet' ? '' : entry.source_name };
    const norm = x => String(x || '').replace(/\r\n/g, '\n').trim();
    return FIELDS.some(k => norm(v[k]) !== norm(old[k]));
  }
  async function save() {
    if ($('#se-name').value.trim().length < 2) throw new Error('Add the name.');
    if (!changed()) return;
    const more = { label_name: entry.label_name, events: entry.events };
    entry = { ...more, ...await call(entry.id ? `/v1/series/entries/${entry.id}` : `/v1/series/${cur.id}/entries`, { method: entry.id ? 'PATCH' : 'POST', body: readEntry() }) };
  }
  async function refresh() { if (cur) { try { cur = await call('/v1/series/' + cur.id); paintOne(); } catch (e) { toast(e.message); } } }
  async function searchPhotos() {
    const box = $('#se-photos'); box.innerHTML = '<small class="pl-sub">Searching…</small>';
    const r = await call('/v1/series/photos?q=' + encodeURIComponent($('#se-q').value.trim()));
    box.hits = r.photos;
    box.innerHTML = r.photos.map((h, i) => `<button type="button" data-sr="pick" data-id="${i}" title="${esc(h.credit)}"><img src="${esc(h.url)}" alt="${esc(h.credit)}" loading="lazy" referrerpolicy="no-referrer"></button>`).join('') || '<small class="pl-sub">No free photo found. Try other words or upload one you own.</small>';
    if (r.photos.length) box.insertAdjacentHTML('afterbegin', '<small class="pl-sub sr-wide">Check that the photo really shows this person or place before you choose it.</small>');
  }
  function pick(i) {
    const h = $('#se-photos').hits[i];
    $('#se-img').value = h.url; $('#se-credit').value = h.credit; $('#se-ilink').value = h.link; $('#se-lic').value = h.license;
    paintPhoto();
  }
  async function upload(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return err('Use a JPEG, PNG or WebP photo.');
    try {
      const src = URL.createObjectURL(file);
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('This photo could not be read.')); i.src = src; });
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(src);
      let q = 0.85, data = cv.toDataURL('image/jpeg', q);
      while (data.length > 900_000 && q > 0.35) { q -= 0.1; data = cv.toDataURL('image/jpeg', q); }   // the server accepts 1 MB requests
      const r = await call('/v1/compose/image', { method: 'POST', body: { data } });
      $('#se-img').value = r.url; $('#se-credit').value = ''; $('#se-ilink').value = ''; $('#se-lic').value = ''; paintPhoto(); err('');
      toast('Photo uploaded. Add its credit and licence.'); $('#se-credit').focus();
    } catch (e) { err(e.message); }
  }

  // ── clicks ──
  const RUN = {
    back: () => back(), close: () => close(),
    view: id => view(id), edit: id => seriesForm(id ? list.find(s => s.id === id) : cur),
    delete: id => askDelete(list.find(s => s.id === id)),
    'delete-yes': async id => { const r = await call('/v1/series/' + id, { method: 'DELETE' }); close(); toast(`Series deleted.${r.still_on_website ? ` ${r.still_on_website} published posts stay on the website.` : ''}`); await load(); },
    restore: async id => { await call(`/v1/series/${id}/restore`, { method: 'POST' }); deleted = false; $('#sr-deleted').checked = false; toast('Series restored. It is paused until you switch it on.'); await load(); },
    'save-series': saveSeries, topics: searchTopics, 'add-topic': (_, b) => addTopic(b), 'test-topics': testTopics, bulk: () => bulkForm(), new: () => openEntry(0), open: id => openEntry(id),
    'save-bulk': async () => {
      const lines = $('#sr-lines').value.split('\n').filter(l => l.trim());
      if (!lines.length) return err('Type at least one name.');
      if (lines.length > 100) return err('Add up to 100 names at a time.');
      const r = await call(`/v1/series/${cur.id}/entries/bulk`, { method: 'POST', body: { lines } });
      close(); toast(`${r.added} added${r.skipped ? `, ${r.skipped} skipped` : ''}.`); await refresh();
    },
    'save-entry': async () => { await save(); toast(entry.stage === 'review' ? 'Saved. It is waiting in Review.' : 'Saved.'); close(); await refresh(); },
    fill: async () => {
      await save();
      const r = await call(`/v1/series/entries/${entry.id}/fill`, { method: 'POST' });
      const page = `Wikipedia page “${r.page}”${r.about ? ` (${r.about})` : ''}`;
      await openEntry(entry.id); await refresh();
      note(r.added.length ? `Added ${r.added.join(' and ')} from the ${page}. Check that it is the right one.${r.photo_found || entry.image_url ? '' : ' It has no photo we may use.'}` : `Nothing to add from the ${page}.${r.photo_found || entry.image_url ? '' : ' It has no photo we may use.'}`);
    },
    photos: searchPhotos, pick: i => pick(i),
    rewrite: async () => {
      if (words(plain($('#se-facts').value)) < meta.min_fact_words) return err(`Add at least ${meta.min_fact_words} words of facts first.`);
      if ($('#se-rwb').value.trim() && !window.GPHSeriesAgain) { window.GPHSeriesAgain = true; setTimeout(() => { window.GPHSeriesAgain = false; }, 6000); return err('This replaces the article text. Press AI rewrite again to go ahead.'); }
      window.GPHSeriesAgain = false;
      await save();
      await call(`/v1/series/entries/${entry.id}/rewrite`, { method: 'POST' });
      await openEntry(entry.id); await refresh();
      $('#se-rwt').scrollIntoView({ block: 'center' });
      toast(entry.stage === 'review' ? 'Article ready. It is waiting in Review.' : 'Article ready. Add a photo to send it to Review.');
    },
    'delete-entry': async (id, b) => {
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Press again to delete'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Delete'; }, 5000); return; }
      await call('/v1/series/entries/' + entry.id, { method: 'DELETE' }); close(); toast('Entry deleted.'); await refresh();
    },
    'to-review': async () => { await save(); close(); document.querySelector('[data-page="review"]').click(); if (window.GPHReview) window.GPHReview.showSeries(); },
    'review-all': () => { document.querySelector('[data-page="review"]').click(); window.GPHReview.showSeries(); },
  };
  async function onClick(e) {
    const t = e.target.closest('[data-sr-tab]'); if (t) { tab = t.dataset.srTab; paintOne(); return; }
    const b = e.target.closest('[data-sr]'); if (!b || busy) return;
    const kind = b.dataset.sr, slow = ['fill', 'rewrite', 'save-entry', 'save-series', 'save-bulk', 'photos', 'topics', 'test-topics', 'delete-yes', 'to-review'].includes(kind), label = b.textContent;
    if (kind === 'edit' && !cur) { /* list row */ }
    busy = true; err('');
    if (slow) { b.disabled = true; b.textContent = { rewrite: 'Writing…', fill: 'Searching…', photos: 'Searching…', topics: 'Searching…', 'test-topics': 'Testing…' }[kind] || 'Saving…'; }
    try { await RUN[kind](b.dataset.id ? +b.dataset.id : 0, b); }
    catch (x) { if ($('#sr-backdrop').classList.contains('open')) err(x.message); else toast(x.message); }
    finally { busy = false; if (slow && b.isConnected) { b.disabled = false; b.textContent = label; } }
  }

  function init() {
    $('#page-series').addEventListener('click', onClick);
    $('#sr-backdrop').addEventListener('click', e => { if (e.target.id === 'sr-backdrop' && !$('#se-name') && !$('#sr-name')) close(); else onClick(e); });
    $('#sr-close').onclick = close;
    $('#sr-add').onclick = () => seriesForm(null);
    $('#sr-site').onchange = paintList; $('#sr-q').oninput = paintList;
    $('#sr-deleted').onchange = e => { deleted = e.target.checked; load(); };
    document.querySelector('[data-page="series"]').addEventListener('click', () => { if (cur) back(); else load(); });
  }
  window.GPHSeries = { load };
  window.addEventListener('DOMContentLoaded', init);
})();
