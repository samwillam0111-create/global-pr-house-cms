// Live numbers from the API (CMS login token, no keys here):
//  • Websites → "Post counts" tab: total + today's posts on each of our sites, and items per source (auto-refresh 60 s)
//  • Content page: the scraper archive (/v1/posts), paged, with search and source filter — read-only
//  • Overview cards + pipeline panel: real counts instead of browser-only preview data
(function () {
  const $ = s => document.querySelector(s);
  const call = p => window.GPHAuth.call(p);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = v => (v === null || v === undefined) ? '—' : Number(v).toLocaleString('en-IN');
  const ago = iso => {
    if (!iso) return '—';
    const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
    return new Date(iso).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const istDay = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

  // ── Post counts ────────────────────────────────────────────────────────────
  let stats = null, timer = null, countsOn = false, destSort = 'today';

  function sortDest(rows) {
    const key = { today: r => -(r.today ?? -1), total: r => -(r.total ?? -1), site: r => r.site };
    return [...rows].sort((a, b) => { const f = key[destSort]; const x = f(a), y = f(b); return x < y ? -1 : x > y ? 1 : a.site.localeCompare(b.site); });
  }

  function renderCounts() {
    if (!stats) return;
    const t = stats.totals;
    $('#cnt-cards').innerHTML = `
      <div class="mini-stat"><span>Our sites</span><b>${n(t.dest_ok)} / ${n(t.dest_sites)}</b><small>answering now</small></div>
      <div class="mini-stat"><span>Posts on our sites</span><b>${n(t.dest_posts)}</b><small>all time</small></div>
      <div class="mini-stat"><span>Posted today</span><b class="positive">${n(t.dest_today)}</b><small>since 12:00 am IST</small></div>
      <div class="mini-stat"><span>Collected today</span><b>${n(t.src_today)}</b><small>${n(t.src_items)} items from ${n(t.src_count)} sources</small></div>`;
    $('#cnt-dest-body').innerHTML = sortDest(stats.destinations).map(d => `<tr>
      <td><div class="site-cell"><span class="site-favicon">${esc(d.site[0].toUpperCase())}</span><span><b><a href="https://${esc(d.site)}" target="_blank" rel="noopener">${esc(d.site)}</a></b><small>${esc(d.name)}</small></span></div></td>
      <td>${esc(d.country || '—')}</td>
      <td class="num">${n(d.total)}</td>
      <td class="num">${d.today ? `<b class="positive">${n(d.today)}</b>` : n(d.today)}</td>
      <td>${ago(d.last_post)}</td>
      <td>${d.ok ? '<span class="badge active">● Live</span>' : `<span class="badge failed" title="The site did not answer">● ${esc(d.error || 'No answer')}</span>`}</td></tr>`).join('');
    $('#cnt-src-body').innerHTML = stats.sources.map(s => `<tr>
      <td><b>${esc(s.name)}</b></td>
      <td><span class="badge ${s.kind === 'rss' ? 'source' : 'destination'}">${s.kind === 'rss' ? 'RSS feed' : 'Scraper'}</span></td>
      <td class="num">${n(s.total)}</td>
      <td class="num">${s.today ? `<b class="positive">${n(s.today)}</b>` : '0'}</td>
      <td>${ago(s.latest)}</td></tr>`).join('') || '<tr><td colspan="5">No sources yet.</td></tr>';
    $('#cnt-updated').textContent = `Updated ${new Date(stats.generated_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · refreshes every minute`;
    $$('[data-cnt-sort]').forEach(b => b.classList.toggle('active', b.dataset.cntSort === destSort));
  }

  async function loadStats(fresh) {
    try {
      $('#cnt-refresh').disabled = true;
      stats = await call('/v1/network/stats' + (fresh ? '?fresh=1' : ''));
      renderCounts();
      renderOverview();
    } catch (e) {
      $('#cnt-updated').textContent = 'Could not load counts: ' + (e.message || e);
    } finally {
      $('#cnt-refresh').disabled = false;
    }
  }

  function showCounts(on) {
    countsOn = on;
    $('#counts-panel').classList.toggle('hidden', !on);
    $('#sites-table-panel').classList.toggle('hidden', on);
    $('#site-search').closest('.search').classList.toggle('hidden', on);
    clearInterval(timer);
    if (on) {
      loadStats();
      timer = setInterval(() => { if (countsOn && !document.hidden && $('#page-websites').classList.contains('active-page')) loadStats(); }, 60000);
    }
  }

  // ── Overview (real numbers) ────────────────────────────────────────────────
  let pipe = null;
  function renderOverview() {
    if (stats) {
      const t = stats.totals;
      $('#stat-sites').textContent = n(t.dest_sites + t.src_count);
      $('#stat-role-count').textContent = `${n(t.src_count)} sources · ${n(t.dest_sites)} our sites`;
      $('#stat-active').textContent = n(t.dest_posts);
      $('#stat-active-foot').textContent = 'Posts on our sites';
      $('#stat-today').textContent = n(t.dest_today);
      $('#stat-attention').textContent = n(t.dest_sites - t.dest_ok);
      $('#stat-attention-foot').textContent = 'Sites not answering';
    }
    if (pipe) {
      const sc = pipe.status_counts || {}, total = Object.values(sc).reduce((a, b) => a + b, 0) || 1;
      const rows = [['Imported', sc.imported], ['Selected', sc.selected], ['Rewritten', sc.rewritten], ['Approved', sc.approved], ['Published', sc.published], ['Rejected', sc.rejected]];
      $('#pipeline').innerHTML = rows.map(([l, v]) => `<div class="pipe-row"><span>${l}</span><div class="pipe-track"><div class="pipe-fill" style="width:${Math.max(v ? 2 : 0, (v || 0) / total * 100)}%"></div></div><b>${n(v || 0)}</b></div>`).join('');
    }
  }
  async function loadOverview() {
    try { pipe = await call('/v1/content/meta'); } catch (e) { pipe = null; }
    renderOverview();
    if (!stats) loadStats();
  }

  // ── Content page: scraper archive ──────────────────────────────────────────
  const LIMIT = 50;
  let cPage = 0, cTotal = 0, cTimer = null, sourcesLoaded = false;

  async function loadContent() {
    const q = $('#ct-q').value.trim(), src = $('#ct-source').value, from = $('#ct-from').value;
    const p = new URLSearchParams({ limit: LIMIT, offset: cPage * LIMIT });
    if (q) p.set('q', q);
    if (src) p.set('source', src);
    if (from) p.set('date_from', from);
    $('#ct-body').innerHTML = '<tr><td colspan="4">Loading…</td></tr>';
    try {
      const d = await call('/v1/posts?' + p);
      cTotal = d.total;
      $('#ct-body').innerHTML = d.items.map(it => `<tr>
        <td><div class="story-cell"><span><b><a href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title || '(no title)')}</a></b><small>${esc((it.excerpt || '').slice(0, 160))}</small></span></div></td>
        <td>${esc(it.source)}</td>
        <td>${it.published ? new Date(it.published).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}</td>
        <td class="num">${it.images && it.images.length ? it.images.length : '—'}</td></tr>`).join('') || '<tr><td colspan="4">No articles match.</td></tr>';
      const a = cTotal ? cPage * LIMIT + 1 : 0, b = Math.min(cTotal, (cPage + 1) * LIMIT);
      $('#ct-range').textContent = `${n(a)}–${n(b)} of ${n(cTotal)}`;
      $('#ct-prev').disabled = cPage === 0;
      $('#ct-next').disabled = (cPage + 1) * LIMIT >= cTotal;
      $('#ct-showing').textContent = n(cTotal);
    } catch (e) {
      $('#ct-body').innerHTML = `<tr><td colspan="4">Could not load: ${esc(e.message || e)}</td></tr>`;
    }
  }

  async function loadContentTotals() {
    try {
      const [all, today, srcs] = await Promise.all([
        call('/v1/posts?limit=1'), call('/v1/posts?limit=1&date_from=' + istDay()), sourcesLoaded ? null : call('/v1/sources')]);
      $('#ct-total').textContent = n(all.total);
      $('#nav-content-count').textContent = n(all.total);
      $('#ct-today').textContent = n(today.total);
      if (srcs) {
        sourcesLoaded = true;
        $('#ct-sources').textContent = n(srcs.length);
        $('#ct-source').innerHTML = '<option value="">All sources</option>' + srcs.map(s => `<option value="${esc(s.source)}">${esc(s.source)} (${n(s.posts)})</option>`).join('');
      }
    } catch (e) { /* the table shows the error */ }
  }

  function openContent() { loadContentTotals(); loadContent(); }

  const $$ = s => [...document.querySelectorAll(s)];
  function init() {
    // Websites: the "Post counts" tab
    $$('.tab[data-filter]').forEach(b => b.addEventListener('click', () => showCounts(b.dataset.filter === 'counts')));
    $('#cnt-refresh').onclick = () => loadStats(true);
    document.addEventListener('click', e => { const b = e.target.closest('[data-cnt-sort]'); if (b) { destSort = b.dataset.cntSort; renderCounts(); } });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && countsOn) loadStats(); });
    // Content page
    $('#ct-prev').onclick = () => { if (cPage > 0) { cPage--; loadContent(); } };
    $('#ct-next').onclick = () => { cPage++; loadContent(); };
    $('#ct-q').addEventListener('input', () => { clearTimeout(cTimer); cTimer = setTimeout(() => { cPage = 0; loadContent(); }, 400); });
    $('#ct-source').onchange = () => { cPage = 0; loadContent(); };
    $('#ct-from').onchange = () => { cPage = 0; loadContent(); };
    $('#ct-refresh').onclick = openContent;
    document.querySelector('[data-page="content"]').addEventListener('click', openContent);
    $$('[data-goto="content"]').forEach(b => b.addEventListener('click', openContent));
    document.querySelector('[data-page="overview"]').addEventListener('click', loadOverview);
  }
  window.GPHLive = { loadOverview, loadContentTotals };
  window.addEventListener('DOMContentLoaded', init);
})();
