// Review page: stories the auto matcher picked and AI rewrote for each site wait here.
// An editor reads or listens (browser speech, adjustable speed) and approves or rejects.
// Nothing reaches "Approved" without this step; approved stories are picked up by the site itself.
(function () {
  const $ = s => document.querySelector(s);
  const call = (p, o) => window.GPHAuth.call(p, o);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = v => Number(v || 0).toLocaleString('en-IN');
  let items = [], total = 0, cur = 0, picked = new Set(), site = '', kind = '', speaking = false, busy = false, loaded = false;
  const USD_INR = 88;
  // Rule: a story with no image is never approved or published.
  const hasImage = it => !!(it && (it.rw_image_url || it.image_url || (Array.isArray(it.images) && it.images.length)));
  const NO_IMG_MSG = 'No image yet — the picture bank will try at approval.';
  const isHeld = e => /^Held: no image/.test(String(e && (e.error || e.message || e) || ''));

  function toast(m) { const el = $('#toast'); el.textContent = m; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2600); }

  // only simple tags from the rewrite are shown (p, h2, h3, ul, ol, li, a, strong, em, b, i, br)
  function cleanHTML(html) {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    const ok = new Set(['P', 'H2', 'H3', 'UL', 'OL', 'LI', 'A', 'STRONG', 'EM', 'B', 'I', 'BR']);
    const walk = node => [...node.childNodes].map(ch => {
      if (ch.nodeType === 3) return esc(ch.textContent);
      if (ch.nodeType !== 1) return '';
      const inner = walk(ch);
      if (!ok.has(ch.tagName)) return inner;
      const t = ch.tagName.toLowerCase();
      if (t === 'a') { const h = ch.getAttribute('href') || ''; return /^https?:\/\//.test(h) ? `<a href="${esc(h)}" target="_blank" rel="noopener">${inner}</a>` : inner; }
      return t === 'br' ? '<br>' : `<${t}>${inner}</${t}>`;
    }).join('');
    return walk(doc.body);
  }
  const plain = html => new DOMParser().parseFromString(String(html || ''), 'text/html').body.textContent.replace(/\s+/g, ' ').trim();

  // ── speech ────────────────────────────────────────────────────────────────
  const synth = window.speechSynthesis;
  function voice() {
    const vs = synth ? synth.getVoices() : [];
    return vs.find(v => /en-IN/i.test(v.lang)) || vs.find(v => /en-GB/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null;
  }
  function stop() { if (synth) synth.cancel(); speaking = false; paintPlay(); }
  function speak() {
    if (!synth) { toast('This browser cannot read aloud. Use Chrome or Edge.'); return; }
    const it = items[cur]; if (!it) return;
    stop();
    const text = `${it.rw_title}. ${plain(it.rw_body)}`;
    // Chrome stops long utterances, so read sentence groups one after another
    const parts = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [text];
    const chunks = []; let buf = '';
    parts.forEach(p => { if ((buf + p).length > 220 && buf) { chunks.push(buf); buf = ''; } buf += p; });
    if (buf) chunks.push(buf);
    const rate = parseFloat($('#rv-rate').value) || 1.25, v = voice(), id = it.id;
    speaking = true; paintPlay();
    chunks.forEach((c, i) => {
      const u = new SpeechSynthesisUtterance(c.trim());
      u.rate = rate; if (v) u.voice = v;
      if (i === chunks.length - 1) u.onend = () => { if (items[cur] && items[cur].id === id) { speaking = false; paintPlay(); } };
      synth.speak(u);
    });
  }
  function paintPlay() { const b = $('#rv-play'); if (b) b.innerHTML = speaking ? '⏸ Stop <kbd>Space</kbd>' : '🔊 Listen <kbd>Space</kbd>'; }

  // ── data ──────────────────────────────────────────────────────────────────
  async function load(reset = true) {
    try {
      const d = await call(`/v1/content/review?limit=100&offset=${reset ? 0 : items.length}` + (site ? `&site=${encodeURIComponent(site)}` : '') + (kind ? `&kind=${kind}` : ''));
      total = d.total;
      items = reset ? d.items : items.concat(d.items.filter(x => !items.some(y => y.id === x.id)));
      if (reset) { cur = 0; picked.clear(); }
      paintHead(d);
      paintList(); paintReader();
      loaded = true;
    } catch (e) {
      $('#rv-reader').innerHTML = `<div class="empty-inline">Could not load: ${esc(e.message || e)}</div>`;
    }
  }

  function paintHead(d) {
    const s = d.sites, sum = k => s.reduce((a, x) => a + (x[k] || 0), 0);
    const inr = Math.round((d.ai_today.usd_estimate || 0) * USD_INR);
    $('#rv-cards').innerHTML = `
      <div class="mini-stat"><span>Waiting for review</span><b>${n(sum('waiting'))}</b></div>
      <div class="mini-stat"><span>Approved today</span><b class="positive">${n(sum('approved_today'))}</b></div>
      <div class="mini-stat"><span>Published today (picked up by sites)</span><b>${n(sum('published_today'))}</b></div>
      <div class="mini-stat"><span>AI today (estimate)</span><b>₹${n(inr)}</b><small>${n(d.ai_today.calls)} AI calls · $${(d.ai_today.usd_estimate || 0).toFixed(2)}</small></div>`;
    const cnt = $('#nav-review-count'); if (cnt) cnt.textContent = n(sum('waiting'));
    const opts = ['<option value="">All my sites</option>'].concat(s.filter(x => x.waiting || x.site === site)
      .sort((a, b) => b.waiting - a.waiting).map(x => `<option value="${esc(x.site)}" ${x.site === site ? 'selected' : ''}>${esc(x.site)} — ${n(x.waiting)} waiting</option>`));
    $('#rv-site').innerHTML = opts.join('');
    if (d.series_waiting != null) $('#rv-kind option[value="series"]').textContent = `Series articles — ${n(d.series_waiting)} waiting`;
  }

  function paintList() {
    $('#rv-list').innerHTML = items.map((it, i) => `<div class="rv-row ${i === cur ? 'active' : ''}" data-rv-i="${i}">
      <input type="checkbox" data-rv-pick="${it.id}" ${picked.has(it.id) ? 'checked' : ''} aria-label="Select">
      <span><b>${esc(it.rw_title)}</b><small>${hasImage(it) ? '' : '<span class="badge review">No image yet</span> '}${esc(it.target_site)} · ${esc(it.target_category || 'auto section')}</small></span></div>`).join('')
      || '<div class="empty-inline">Nothing is waiting. ' + (kind === 'series' ? 'The next series article is prepared tomorrow.' : 'New stories arrive every 30 minutes.') + '</div>';
    $('#rv-count').textContent = `${n(items.length)} of ${n(total)} shown`;
    $('#rv-bulk').disabled = !picked.size;
    $('#rv-bulk').textContent = `✓ Approve selected (${picked.size})`;
    const a = $('#rv-list .rv-row.active'); if (a) a.scrollIntoView({ block: 'nearest' });
  }

  function paintReader() {
    const it = items[cur];
    if (!it) { $('#rv-reader').innerHTML = '<div class="empty-state show"><div class="empty-icon">✓</div><h3>All caught up</h3><p>New stories are picked and rewritten every 30 minutes.</p></div>'; return; }
    const sim = it.rw_similarity != null ? Math.round(it.rw_similarity * 100) : null;
    $('#rv-reader').innerHTML = `
      <div class="rv-meta"><span class="badge destination">${esc(it.site_name)} · ${esc(it.target_site)}</span><span class="badge source">${esc(it.target_category || 'section chosen by the site')}</span>${it.origin === 'series' ? `<span class="badge active">Series: ${esc(it.category || '')}</span>` : it.license === 'open' ? '<span class="badge active">Full article (open licence)</span>' : '<span class="badge review">Short brief + source link</span>'}</div>
      ${it.rw_image_url ? `<figure class="rv-figure"><img src="${esc(it.rw_image_url)}" alt="" loading="lazy" referrerpolicy="no-referrer"><figcaption>${esc(it.rw_image_credit || '')}</figcaption></figure>` : `<div class="rv-noimg">${NO_IMG_MSG} If none matches the story's topic or country, it is held instead of approved.</div>`}
      <h2 class="rv-title">${esc(it.rw_title)}</h2>
      <div class="rv-body">${cleanHTML(it.rw_body)}</div>
      <div class="rv-actions">
        <button class="button secondary" id="rv-play"></button>
        <button class="button primary" data-rv-act="approve">✓ Approve <kbd>A</kbd></button>
        <button class="button secondary rv-reject" data-rv-act="reject">✕ Reject <kbd>R</kbd></button>
        <button class="button secondary" data-rv-act="next">Next <kbd>N</kbd></button>
      </div>
      <div class="rv-original"><div class="eyebrow">ORIGINAL REPORT (what the AI read)</div>
        <b>${esc(it.title)}</b><p>${esc((it.summary || '').slice(0, it.origin === 'series' ? 2000 : 600))}</p>
        <small>${esc(it.source_name)} · ${it.published ? new Date(it.published).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''} · ${esc(it.country || '')} / ${esc(it.category || '')}${sim !== null ? ` · wording overlap ${sim}% (max 25%)` : ''}</small></div>`;
    paintPlay();
  }

  function go(i) { stop(); cur = Math.max(0, Math.min(items.length - 1, i)); paintList(); paintReader(); }

  async function decide(ids, action) {
    if (busy || !ids.length) return;
    busy = true;
    try {
      const r = await call('/v1/content/review/decide', { method: 'POST', body: { ids, action } });
      const held = r.errors.filter(isHeld).map(e => e.id);
      const errs = r.errors.filter(e => !isHeld(e));
      const gone = new Set([...r.done, ...held]);
      const wasId = items[cur] && items[cur].id;
      items = items.filter(x => !gone.has(x.id));
      gone.forEach(id => picked.delete(id));
      total = Math.max(0, total - gone.size);
      const keep = items.findIndex(x => x.id === wasId);
      cur = keep >= 0 ? keep : Math.min(cur, items.length - 1);
      const heldMsg = held.length ? ` Held: no image (${held.length}) — no matching picture was found.` : '';
      if (errs.length) toast(`${errs.length} not changed: ${errs[0].error}` + heldMsg);
      else if (action === 'approve') toast(r.done.length ? `Approved ${r.done.length} — the site will publish it within 10 minutes.` + heldMsg : heldMsg.trim());
      else toast(`Rejected ${r.done.length}.`);
      paintList(); paintReader();
      if (items.length < 15 && total > items.length) load(false);
      if (ids.length === 1 && $('#rv-autoplay').checked && items[cur]) speak();
      refreshHead();
    } catch (e) {
      toast('Could not save: ' + (e.message || e));
    } finally { busy = false; }
  }
  async function refreshHead() { try { const d = await call('/v1/content/review?limit=1' + (site ? `&site=${encodeURIComponent(site)}` : '')); paintHead(d); } catch (e) { /* ignore */ } }

  function act(a) {
    const it = items[cur];
    if (a === 'next') return go(cur + 1);
    if (a === 'prev') return go(cur - 1);
    if (!it) return;
    stop();
    decide([it.id], a);
  }

  function init() {
    try { kind = localStorage.getItem('gph.review.kind') || ''; } catch (e) { /* private window */ }
    if (!['series', 'news'].includes(kind)) kind = '';
    $('#rv-kind').value = kind;
    $('#rv-kind').onchange = e => { setKind(e.target.value); stop(); load(true); };
    $('#rv-site').onchange = e => { site = e.target.value; stop(); load(true); };
    $('#rv-refresh').onclick = () => { stop(); load(true); };
    $('#rv-rate').onchange = () => { try { localStorage.setItem('gph.rv.rate', $('#rv-rate').value); } catch (e) { /* ignore */ } if (speaking) speak(); };
    $('#rv-autoplay').onchange = () => { try { localStorage.setItem('gph.rv.auto', $('#rv-autoplay').checked ? '1' : ''); } catch (e) { /* ignore */ } };
    try { const r = localStorage.getItem('gph.rv.rate'); if (r) $('#rv-rate').value = r; $('#rv-autoplay').checked = localStorage.getItem('gph.rv.auto') === '1'; } catch (e) { /* ignore */ }
    $('#rv-bulk').onclick = () => decide([...picked], 'approve');
    $('#rv-list').addEventListener('click', e => {
      const box = e.target.closest('[data-rv-pick]');
      if (box) { const id = +box.dataset.rvPick; box.checked ? picked.add(id) : picked.delete(id); paintList(); return; }
      const row = e.target.closest('[data-rv-i]'); if (row) go(+row.dataset.rvI);
    });
    $('#rv-all').onchange = e => { items.forEach(x => e.target.checked ? picked.add(x.id) : picked.delete(x.id)); paintList(); };
    $('#rv-reader').addEventListener('click', e => {
      if (e.target.closest('#rv-play')) { speaking ? stop() : speak(); return; }
      const b = e.target.closest('[data-rv-act]'); if (b) act(b.dataset.rvAct);
    });
    document.addEventListener('keydown', e => {
      if (!$('#page-review').classList.contains('active-page')) return;
      if (e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'a') { e.preventDefault(); act('approve'); }
      else if (k === 'r') { e.preventDefault(); act('reject'); }
      else if (k === 'n' || e.key === 'ArrowDown') { e.preventDefault(); act('next'); }
      else if (k === 'p' || e.key === 'ArrowUp') { e.preventDefault(); act('prev'); }
      else if (e.key === ' ') { e.preventDefault(); speaking ? stop() : speak(); }
    });
    document.querySelector('[data-page="review"]').addEventListener('click', () => load(true));
    document.querySelectorAll('.nav-item:not([data-page="review"])').forEach(b => b.addEventListener('click', stop));
    if (synth) synth.onvoiceschanged = () => {};
  }
  function setKind(k) { kind = k; $('#rv-kind').value = k; try { localStorage.setItem('gph.review.kind', k); } catch (e) { /* private window */ } }
  window.GPHReview = { load, refreshHead, showSeries: () => { setKind('series'); load(true); } };
  window.addEventListener('DOMContentLoaded', init);
})();
