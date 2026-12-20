// SEO page: add a website → the server crawls it every day, checks every page, reads Search Console + PageSpeed
// and writes an AI action plan with better titles / descriptions. Data: /v1/seo/* (CMS login token, no keys here).
(function () {
  const $ = s => document.querySelector(s);
  const call = (p, o) => window.GPHAuth.call(p, o);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = v => (v === null || v === undefined) ? '—' : Number(v).toLocaleString('en-IN');
  const when = ts => ts ? new Date(ts * 1000).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  const SEV = { critical: ['Critical', 'failed'], warning: ['Warning', 'review'], notice: ['Notice', 'source'] };
  const STATE = { queued: ['Waiting to run', 'review'], running: ['Checking…', 'ready'], done: ['Up to date', 'active'], error: ['Last run failed', 'failed'] };
  let status = null, sites = [], cur = null, report = null, tab = 'overview', timer = null;
  let pg = { issue: '', q: '', sort: 'score', page: 0, total: 0 };
  const LIMIT = 50;

  function toast(m) { const el = $('#toast'); el.textContent = m; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3200); }
  const scoreClass = s => s == null ? '' : s >= 80 ? 'good' : s >= 50 ? 'mid' : 'bad';
  const scoreBadge = (s, big) => `<span class="seo-score ${scoreClass(s)} ${big ? 'big' : ''}">${s == null ? '—' : s}</span>`;
  const change = c => c == null || c === 0 ? '' : `<small class="${c > 0 ? 'positive' : 'seo-neg'}">${c > 0 ? '▲' : '▼'} ${Math.abs(c)}</small>`;
  const short = u => { try { const x = new URL(u); return (x.pathname + x.search) || '/'; } catch (e) { return u; } };

  // ── list ──────────────────────────────────────────────────────────────────
  async function loadList() {
    try {
      [status, sites] = await Promise.all([status ? status : call('/v1/seo/status'), call('/v1/seo/sites')]);
    } catch (e) { $('#seo-list-body').innerHTML = `<tr><td colspan="8">${esc(e.message)}</td></tr>`; return; }
    paintStatus(); paintList(); poll();
  }

  function paintStatus() {
    const s = status;
    const item = (ok, label, note) => `<span class="seo-conn ${ok ? 'ok' : ''}">${ok ? '●' : '○'} ${label}${note ? ` <small>${note}</small>` : ''}</span>`;
    $('#seo-status').innerHTML = item(s.search_console, 'Search Console', s.search_console ? `add <b>${esc(s.service_account_email)}</b> as a user on each site's property` : 'not connected yet')
      + item(s.pagespeed_key, 'PageSpeed', s.pagespeed_key ? '' : 'works without a key, but slowly')
      + item(s.ai, 'AI plan', s.ai ? '' : 'DeepSeek key missing')
      + `<span class="seo-conn"><small>Every site is checked again automatically every day.</small></span>`;
  }

  function paintList() {
    $('#nav-seo-count').textContent = sites.length;
    $('#seo-list-body').innerHTML = sites.map(s => {
      const [sl, sc] = STATE[s.state] || [s.state, 'review'];
      return `<tr data-seo-open="${s.id}" class="seo-click">
        <td><div class="site-cell"><span class="site-favicon">${esc(s.domain[0].toUpperCase())}</span><span><b>${esc(s.name)}</b><small>${esc(s.domain)}</small></span></div></td>
        <td>${scoreBadge(s.score)} ${change(s.score_change)}</td>
        <td class="num">${n(s.pages)}</td>
        <td class="num"><span class="seo-c">${n(s.critical)}</span> / <span class="seo-w">${n(s.warning)}</span> / ${n(s.notice)}</td>
        <td class="num">${n(s.clicks_28d)}<small class="pl-sub">${s.position_28d ? 'avg pos ' + s.position_28d : ''}</small></td>
        <td><span class="badge ${sc}" title="${esc(s.error || '')}">● ${sl}${s.state === 'running' && s.running_pages ? ` (${n(s.running_pages)} pages)` : ''}</span></td>
        <td>${when(s.last_run_at)}</td>
        <td><div class="cell-actions"><button class="tiny-action" data-seo-run="${s.id}">Run now</button><button class="tiny-action" data-seo-open="${s.id}">Open</button></div></td></tr>`;
    }).join('') || '<tr><td colspan="8" class="empty-inline">No websites yet. Add one above — the first check starts within 15 minutes.</td></tr>';
  }

  function poll() {
    clearTimeout(timer);
    const busy = (cur ? [report && report.site] : sites).some(s => s && (s.state === 'queued' || s.state === 'running'));
    if (busy && $('#page-seo').classList.contains('active-page')) timer = setTimeout(() => cur ? loadSite(cur, true) : loadList(), 20000);
  }

  async function addSite(e) {
    e.preventDefault();
    const btn = $('#seo-add-btn'); btn.disabled = true;
    try {
      const s = await call('/v1/seo/sites', { method: 'POST', body: { url: $('#seo-add-url').value, name: $('#seo-add-name').value, max_pages: +$('#seo-add-max').value || 500 } });
      $('#seo-add-form').reset();
      toast(`${s.domain} added. The first full check starts within 15 minutes.`);
      loadList();
    } catch (err) { toast(err.message); } finally { btn.disabled = false; }
  }

  async function runNow(id) {
    try { await call(`/v1/seo/sites/${id}/run`, { method: 'POST' }); toast('Queued. The check starts within 15 minutes.'); cur ? loadSite(cur, true) : loadList(); }
    catch (e) { toast(e.message); }
  }

  // ── one site ──────────────────────────────────────────────────────────────
  async function loadSite(id, keepTab) {
    cur = id;
    if (!keepTab) { tab = 'overview'; pg = { issue: '', q: '', sort: 'score', page: 0, total: 0 }; }
    $('#seo-list').classList.add('hidden'); $('#seo-site').classList.remove('hidden');
    if (!keepTab) $('#seo-site-body').innerHTML = '<div class="panel empty-inline">Loading…</div>';
    try { report = await call(`/v1/seo/sites/${id}`); }
    catch (e) { $('#seo-site-body').innerHTML = `<div class="panel">${esc(e.message)}</div>`; return; }
    paintSite(); poll();
  }

  function back() { cur = null; report = null; $('#seo-site').classList.add('hidden'); $('#seo-list').classList.remove('hidden'); loadList(); }

  function paintSite() {
    const s = report.site, r = report.run;
    const [sl, sc] = STATE[s.state] || [s.state, 'review'];
    $('#seo-site-head').innerHTML = `
      <div class="seo-head-main">${scoreBadge(s.score, true)}
        <div><div class="eyebrow">SEO HEALTH SCORE</div><h1>${esc(s.name)}</h1>
        <p><a href="${esc(s.start_url)}" target="_blank" rel="noopener">${esc(s.domain)} ↗</a> · ${n(s.pages)} pages checked · last check ${when(s.last_run_at)}
        · <span class="badge ${sc}">● ${sl}</span>${s.error ? ` <small class="seo-neg">${esc(s.error)}</small>` : ''}</p></div></div>
      <div class="seo-head-actions"><button class="button secondary" id="seo-back">← All websites</button>
        <button class="button secondary" data-seo-settings="1">Settings</button>
        <button class="button primary" data-seo-run="${s.id}">↻ Run now</button></div>`;
    const tabs = [['overview', 'Today\u2019s plan'], ['issues', 'Problems', (report.issues || []).reduce((a, x) => a + x.pages, 0)], ['pages', 'Pages', s.pages],
      ['search', 'Search Console'], ['fixes', 'AI suggestions', report.ai ? report.ai.page_fixes.length : 0], ['speed', 'Speed']];
    $('#seo-tabs').innerHTML = tabs.map(([k, l, c]) => `<button class="tab ${k === tab ? 'active' : ''}" data-seo-tab="${k}">${l}${c != null ? ` <span>${n(c)}</span>` : ''}</button>`).join('');
    if (!r) { $('#seo-site-body').innerHTML = `<div class="panel empty-inline">The first check has not finished yet. It runs on the server (up to ${n(s.max_pages)} pages) and this page refreshes by itself.</div>`; return; }
    ({ overview: paintOverview, issues: paintIssues, pages: paintPages, search: paintSearch, fixes: paintFixes, speed: paintSpeed })[tab]();
  }

  function paintOverview() {
    const r = report.run, d = report.diff, a = report.ai, g = report.gsc;
    const cards = `<div class="content-summary seo-cards">
      <div class="mini-stat"><span>Critical</span><b class="seo-c">${n(r.critical)}</b><small>problems on pages</small></div>
      <div class="mini-stat"><span>Warnings</span><b class="seo-w">${n(r.warning)}</b><small>${n(r.notice)} smaller notices</small></div>
      <div class="mini-stat"><span>Google clicks (28 days)</span><b>${g ? n(g.clicks) : '—'}</b><small>${g ? pct(g.clicks, g.prev_clicks) + ' · ' + n(g.impressions) + ' impressions' : 'Search Console not connected'}</small></div>
      <div class="mini-stat"><span>Average position</span><b>${g ? g.position : '—'}</b><small>${r.sitemap_urls ? n(r.sitemap_urls) + ' URLs in sitemap' : 'no sitemap found'}</small></div></div>`;
    const plan = a ? `<article class="panel seo-plan"><div class="panel-heading"><div><h2>✦ AI plan for today</h2><p>Written ${when(a.created_at)} from this check${g ? ' and Search Console' : ''}</p></div></div>
        <p class="seo-summary">${esc(a.plan.summary || '')}</p>
        <ol class="seo-actions">${(a.plan.actions || []).map(x => `<li><b>${esc(x.title)}</b><p>${esc(x.why || '')}</p><p class="seo-how">${esc(x.how || '')}</p>
          ${(x.pages || []).length ? `<small>${x.pages.slice(0, 6).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(short(u))}</a>`).join(' · ')}</small>` : ''}</li>`).join('')}</ol></article>`
      : `<article class="panel seo-plan"><div class="panel-heading"><div><h2>✦ AI plan for today</h2><p>${status && status.ai ? 'Appears after the next check.' : 'Add the DeepSeek key on the server to get a daily plan.'}</p></div></div></article>`;
    const siteIss = (report.site_issues || []).map(x => ({ ...x, pages: 0 }));
    const top = siteIss.concat((report.issues || []).filter(x => x.severity !== 'notice').slice(0, 8));
    const probs = `<article class="panel"><div class="panel-heading"><div><h2>Most important problems</h2><p>Fix these first</p></div><button class="text-link" data-seo-tab="issues">All problems →</button></div>
      <div class="seo-issue-list">${top.map(x => issueRow(x)).join('') || '<div class="empty-inline">No important problems found. 🎉</div>'}</div></article>`;
    const ch = d ? `<article class="panel"><div class="panel-heading"><div><h2>Since the last check</h2><p>Score ${d.prev_score ?? '—'} → ${r.score} ${change(d.score_change)}</p></div></div>
      <div class="seo-diff"><div><b class="positive">Fixed</b>${Object.entries(d.fixed || {}).map(([k, v]) => `<div>${esc(label(k))} <span>${v}</span></div>`).join('') || '<div class="pl-sub">—</div>'}</div>
      <div><b class="seo-neg">New</b>${Object.entries(d.new || {}).map(([k, v]) => `<div>${esc(label(k))} <span>${v}</span></div>`).join('') || '<div class="pl-sub">—</div>'}</div></div>
      <p class="pl-sub">${n(d.new_pages)} new pages found · ${n(d.gone_pages)} pages gone</p></article>` : '';
    $('#seo-site-body').innerHTML = cards + `<div class="seo-grid">${plan}<div>${probs}${ch}${history()}</div></div>`;
  }

  const label = code => (report.labels || {})[code] || code.replace(/_/g, ' ');
  const pct = (a, b) => b ? `${a >= b ? '▲' : '▼'} ${Math.abs(Math.round((a - b) / b * 100))}% vs previous 28 days` : 'first 28 days';
  function issueRow(x) {
    const [sl, sc] = SEV[x.severity];
    return `<div class="seo-issue ${x.pages ? 'seo-click' : ''}" ${x.pages ? `data-seo-issue="${x.code}"` : ''}><span class="badge ${sc}">${sl}</span>
      <span class="seo-issue-main"><b>${esc(x.label)}</b><small>${esc(x.fix)}</small></span>${x.pages ? `<span class="seo-issue-n">${n(x.pages)} page${x.pages === 1 ? '' : 's'} →</span>` : x.pages === undefined ? '' : '<span class="seo-issue-n">whole site</span>'}</div>`;
  }
  function history() {
    const h = report.history || [];
    if (h.length < 2) return '';
    return `<article class="panel"><div class="panel-heading"><div><h2>Score history</h2><p>Last ${h.length} checks</p></div></div>
      <div class="seo-spark">${h.map(x => `<i style="height:${Math.max(4, x.score || 0)}%" class="${scoreClass(x.score)}" title="${when(x.finished_at)}: ${x.score}"></i>`).join('')}</div></article>`;
  }

  function paintIssues() {
    $('#seo-site-body').innerHTML = `${(report.site_issues || []).length ? `<article class="panel"><div class="panel-heading"><div><h2>Whole-site problems</h2></div></div><div class="seo-issue-list">${report.site_issues.map(x => issueRow({ ...x, pages: 0 })).join('')}</div></article>` : ''}
      <article class="panel"><div class="panel-heading"><div><h2>Problems on pages</h2><p>Click a problem to see the pages</p></div></div>
      <div class="seo-issue-list">${(report.issues || []).map(issueRow).join('') || '<div class="empty-inline">No problems found.</div>'}</div></article>`;
  }

  async function paintPages() {
    const opts = '<option value="">All pages</option>' + (report.issues || []).map(i => `<option value="${i.code}" ${i.code === pg.issue ? 'selected' : ''}>${esc(i.label)} (${i.pages})</option>`).join('');
    $('#seo-site-body').innerHTML = `<div class="pl-filters seo-filters"><select id="seo-pg-issue" class="select-small">${opts}</select>
      <select id="seo-pg-sort" class="select-small">${[['score', 'Worst score first'], ['inlinks', 'Fewest internal links'], ['words', 'Least text'], ['ms', 'Slowest'], ['url', 'Address']].map(([v, l]) => `<option value="${v}" ${v === pg.sort ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label class="search"><span>⌕</span><input id="seo-pg-q" placeholder="Search address or title..." value="${esc(pg.q)}"></label></div>
      <div class="panel table-panel"><table class="tight"><thead><tr><th>PAGE</th><th>SCORE</th><th class="num">STATUS</th><th class="num">WORDS</th><th class="num">LINKS IN</th><th class="num">LOAD</th><th>PROBLEMS</th></tr></thead><tbody id="seo-pg-body"><tr><td colspan="7">Loading…</td></tr></tbody></table></div>
      <div class="pager"><button class="button secondary" id="seo-pg-prev">← Previous</button><span id="seo-pg-range">—</span><button class="button secondary" id="seo-pg-next">Next →</button></div>`;
    const p = new URLSearchParams({ sort: pg.sort, limit: LIMIT, offset: pg.page * LIMIT });
    if (pg.issue) p.set('issue', pg.issue);
    if (pg.q) p.set('q', pg.q);
    try {
      const d = await call(`/v1/seo/sites/${cur}/pages?` + p);
      pg.total = d.total;
      $('#seo-pg-body').innerHTML = d.items.map(x => `<tr class="seo-click" data-seo-page="${x.id}">
        <td><div class="story-cell"><span><b>${esc(x.title || short(x.url))}</b><small>${esc(short(x.url))}</small></span></div></td>
        <td>${scoreBadge(x.score)}</td><td class="num">${x.status ?? 'blocked'}</td><td class="num">${n(x.words)}</td><td class="num">${n(x.inlinks)}</td>
        <td class="num">${x.ms ? (x.ms / 1000).toFixed(1) + ' s' : '—'}</td>
        <td><span class="seo-tags">${x.issues.slice(0, 4).map(c => `<i>${esc(label(c))}</i>`).join('')}${x.issues.length > 4 ? `<i>+${x.issues.length - 4}</i>` : ''}</span></td></tr>`).join('') || '<tr><td colspan="7">No pages match.</td></tr>';
      const a = d.total ? pg.page * LIMIT + 1 : 0;
      $('#seo-pg-range').textContent = `${n(a)}–${n(Math.min(d.total, (pg.page + 1) * LIMIT))} of ${n(d.total)}`;
      $('#seo-pg-prev').disabled = pg.page === 0; $('#seo-pg-next').disabled = (pg.page + 1) * LIMIT >= d.total;
    } catch (e) { $('#seo-pg-body').innerHTML = `<tr><td colspan="7">${esc(e.message)}</td></tr>`; }
  }

  function paintSearch() {
    const g = report.gsc;
    if (!g) {
      $('#seo-site-body').innerHTML = `<div class="panel seo-help"><h2>Connect Google Search Console</h2>
        <p>${esc(report.run.gsc_note || '')}</p>
        ${status.search_console ? `<ol><li>Open <a href="https://search.google.com/search-console" target="_blank" rel="noopener">Search Console</a> and choose the property for <b>${esc(report.site.domain)}</b>.</li>
        <li>Settings → Users and permissions → Add user.</li><li>Email: <b>${esc(status.service_account_email)}</b> · Permission: Full.</li>
        <li>Press <b>Run now</b> here. Keywords, clicks and positions appear after the check.</li></ol>` : '<p>The server does not have a Google service account yet. Ask the admin to add it (see the SEO section of the server README).</p>'}</div>`;
      return;
    }
    const max = Math.max(1, ...g.daily.map(x => x.clicks || 0));
    $('#seo-site-body').innerHTML = `<div class="content-summary seo-cards">
        <div class="mini-stat"><span>Clicks (28 days)</span><b>${n(g.clicks)}</b><small>${pct(g.clicks, g.prev_clicks)}</small></div>
        <div class="mini-stat"><span>Impressions</span><b>${n(g.impressions)}</b><small>${pct(g.impressions, g.prev_impressions)}</small></div>
        <div class="mini-stat"><span>Average position</span><b>${g.position}</b><small>lower is better</small></div>
        <div class="mini-stat"><span>Keywords on page 2</span><b>${n(g.opportunities.length)}</b><small>quickest wins</small></div></div>
      <article class="panel"><div class="panel-heading"><div><h2>Clicks from Google per day</h2><p>Last ${g.daily.length} days</p></div></div>
        <div class="seo-spark tall">${g.daily.map(x => `<i style="height:${Math.max(2, (x.clicks || 0) / max * 100)}%" title="${x.day}: ${x.clicks} clicks, ${x.impressions} impressions, pos ${(x.position || 0).toFixed(1)}"></i>`).join('')}</div></article>
      <article class="panel"><div class="panel-heading"><div><h2>Quickest wins: keywords at position 4–20</h2><p>A small push moves these onto the first page</p></div></div>
        ${table(['KEYWORD', 'PAGE', 'POSITION', 'IMPRESSIONS', 'CLICKS'], g.opportunities.map(x => [esc(x.query), link(x.page), x.position, n(x.impressions), n(x.clicks)]))}</article>
      <div class="seo-grid even"><article class="panel"><div class="panel-heading"><div><h2>Top keywords</h2></div></div>
        ${table(['KEYWORD', 'CLICKS', 'IMPR.', 'POS.'], g.top_queries.map(x => [esc(x.query), n(x.clicks), n(x.impressions), x.position]))}</article>
      <article class="panel"><div class="panel-heading"><div><h2>Top pages</h2></div></div>
        ${table(['PAGE', 'CLICKS', 'IMPR.'], g.top_pages.map(x => [link(x.page), n(x.clicks), n(x.impressions)]))}</article></div>`;
  }
  const link = u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(short(u))}</a>`;
  const table = (head, rows) => `<div class="table-panel seo-inner"><table class="tight"><thead><tr>${head.map((h, i) => `<th class="${i ? 'num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i ? 'num' : ''}">${c ?? '—'}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}">Nothing yet.</td></tr>`}</tbody></table></div>`;

  function paintFixes() {
    const a = report.ai;
    if (!a || !a.page_fixes.length) { $('#seo-site-body').innerHTML = '<div class="panel empty-inline">No AI suggestions in this check.</div>'; return; }
    $('#seo-site-body').innerHTML = `<div class="panel pl-info">Better titles and descriptions written by AI from each page's text and its Google keywords. Copy them into the page (automatic apply on our WordPress sites comes in the next step).</div>`
      + a.page_fixes.map(f => `<article class="panel seo-fix"><div class="seo-fix-url">${link(f.url)}<small>${esc(f.reason || '')}</small></div>
        <div class="seo-fix-grid"><div><div class="eyebrow">NOW</div><b>${esc(f.current_title || '(no title)')}</b><p>${esc(f.current_meta_description || '(no description)')}</p></div>
        <div><div class="eyebrow">SUGGESTED</div><b>${esc(f.title)} <small class="pl-sub">${(f.title || '').length} chars</small></b><p>${esc(f.meta_description)} <small class="pl-sub">${(f.meta_description || '').length} chars</small></p>
        <button class="tiny-action" data-seo-copy="${esc(f.title)}">Copy title</button> <button class="tiny-action" data-seo-copy="${esc(f.meta_description)}">Copy description</button></div></div></article>`).join('');
  }

  function paintSpeed() {
    const p = report.psi || [];
    $('#seo-site-body').innerHTML = p.map(x => x.error ? `<article class="panel"><b>${link(x.url)}</b><p class="pl-sub">${esc(x.error)}</p></article>` : `
      <article class="panel"><div class="panel-heading"><div><h2>${link(x.url)}</h2><p>Mobile · Google PageSpeed</p></div></div>
      <div class="seo-psi">${[['Performance', x.performance], ['SEO', x.seo], ['Best practices', x.best_practices], ['Accessibility', x.accessibility]].map(([l, v]) => `<div>${scoreBadge(v)}<small>${l}</small></div>`).join('')}
        <div><b>${esc(x.lcp || '—')}</b><small>Largest paint</small></div><div><b>${esc(x.cls || '—')}</b><small>Layout shift</small></div><div><b>${esc(x.tbt || '—')}</b><small>Blocking time</small></div></div>
      ${(x.opportunities || []).length ? `<p class="pl-sub">Biggest savings: ${x.opportunities.map(esc).join(' · ')}</p>` : ''}</article>`).join('') || '<div class="panel empty-inline">No speed data in this check.</div>';
  }

  // the story modal is shared with Pipeline; show the right label and put it back when it closes
  const modalEyebrow = t => { const e = document.querySelector('#pl-backdrop .modal-head .eyebrow'); if (e) e.textContent = t; };

  // ── page detail modal ─────────────────────────────────────────────────────
  async function openPage(id) {
    let d;
    try { d = await call(`/v1/seo/pages/${id}`); } catch (e) { toast(e.message); return; }
    const x = d.data || {};
    modalEyebrow('SEO'); $('#pl-modal-title').textContent = 'Page check';
    $('#pl-modal-body').innerHTML = `<div class="pl-source">${scoreBadge(d.score)} <a href="${esc(d.final_url || d.url)}" target="_blank" rel="noopener">${esc(d.url)} ↗</a>
        <h3>${esc(d.title || '(no title)')}</h3><p>${esc(d.meta_desc || '(no meta description)')}</p>
        <p class="pl-sub">Status ${d.status ?? 'blocked'} · ${n(d.words)} words · ${n(d.inlinks)} internal links point here · ${d.ms ? (d.ms / 1000).toFixed(1) + ' s' : '—'} · ${d.in_sitemap ? 'in sitemap' : 'not in sitemap'} · H1: ${esc(d.h1 || '—')}${x.schema && x.schema.length ? ' · schema: ' + esc(x.schema.join(', ')) : ''}</p></div>
      ${d.ai_fix ? `<div class="modal-note"><b>AI suggestion</b><br>Title: ${esc(d.ai_fix.title)}<br>Description: ${esc(d.ai_fix.meta_description)}</div>` : ''}
      <div class="seo-issue-list">${d.issues.map(issueRow).join('') || '<div class="empty-inline">No problems on this page. 🎉</div>'}</div>
      ${(x.broken_links || []).length ? `<p class="pl-sub"><b>Broken links on this page:</b><br>${x.broken_links.map(link).join('<br>')}</p>` : ''}
      ${(x.broken_ext || []).length ? `<p class="pl-sub"><b>Broken outside links:</b><br>${x.broken_ext.map(link).join('<br>')}</p>` : ''}
      ${(x.images_no_alt || []).length ? `<p class="pl-sub"><b>Images without alt text (${n(x.images_no_alt_count)}):</b><br>${x.images_no_alt.slice(0, 8).map(link).join('<br>')}</p>` : ''}
      ${d.queries.length ? `<div class="eyebrow">GOOGLE KEYWORDS FOR THIS PAGE</div>${table(['KEYWORD', 'POS.', 'IMPR.', 'CLICKS'], d.queries.map(q => [esc(q.query), q.position, n(q.impressions), n(q.clicks)]))}` : ''}`;
    $('#pl-backdrop').classList.add('open');
  }

  // ── settings modal ────────────────────────────────────────────────────────
  function openSettings() {
    const s = report.site;
    modalEyebrow('SEO'); $('#pl-modal-title').textContent = 'SEO settings · ' + s.domain;
    $('#pl-modal-body').innerHTML = `<label>Name<input id="seo-set-name" value="${esc(s.name)}"></label>
      <label>Most pages to check<input id="seo-set-max" type="number" min="10" max="5000" value="${s.max_pages}"></label>
      <label>Search Console property (leave empty to find it automatically)<input id="seo-set-gsc" value="${esc(s.gsc_property || '')}" placeholder="sc-domain:${esc(s.domain)}"></label>
      <label class="check-row"><input type="checkbox" id="seo-set-active" ${s.active ? 'checked' : ''}> Check this site every day</label>
      <div class="login-error" id="seo-set-err"></div>
      <div class="modal-actions">${status.can_delete ? '<button type="button" class="button secondary delete-action" id="seo-set-del">Remove site</button>' : ''}
        <button type="button" class="button primary" id="seo-set-save">Save</button></div>`;
    $('#pl-backdrop').classList.add('open');
    $('#seo-set-save').onclick = async () => {
      try {
        await call(`/v1/seo/sites/${s.id}`, { method: 'PATCH', body: { name: $('#seo-set-name').value, max_pages: +$('#seo-set-max').value, gsc_property: $('#seo-set-gsc').value, active: $('#seo-set-active').checked } });
        $('#pl-backdrop').classList.remove('open'); toast('Saved.'); loadSite(cur, true);
      } catch (e) { $('#seo-set-err').textContent = e.message; }
    };
    const del = $('#seo-set-del');
    if (del) del.onclick = async () => {
      if (del.dataset.confirm !== '1') { del.dataset.confirm = '1'; del.textContent = 'Click again to remove all its SEO data'; return; }
      try { await call(`/v1/seo/sites/${s.id}`, { method: 'DELETE' }); $('#pl-backdrop').classList.remove('open'); toast('Removed.'); back(); }
      catch (e) { $('#seo-set-err').textContent = e.message; }
    };
  }

  // ── events ────────────────────────────────────────────────────────────────
  function init() {
    const restore = () => modalEyebrow('PIPELINE');
    $('#pl-close').addEventListener('click', restore);
    $('#pl-backdrop').addEventListener('click', e => { if (e.target.id === 'pl-backdrop') restore(); });
    $('#seo-add-form').addEventListener('submit', addSite);
    $('#seo-refresh').onclick = () => cur ? loadSite(cur, true) : loadList();
    document.querySelector('[data-page="seo"]').addEventListener('click', () => { cur ? loadSite(cur, true) : loadList(); });
    $('#page-seo').addEventListener('click', e => {
      const t = e.target;
      if (t.closest('#seo-back')) return back();
      const run = t.closest('[data-seo-run]'); if (run) { e.stopPropagation(); return runNow(+run.dataset.seoRun); }
      if (t.closest('a')) return;
      const open = t.closest('[data-seo-open]'); if (open) return loadSite(+open.dataset.seoOpen);
      const tb = t.closest('[data-seo-tab]'); if (tb) { tab = tb.dataset.seoTab; return paintSite(); }
      const is = t.closest('[data-seo-issue]'); if (is) { tab = 'pages'; pg.issue = is.dataset.seoIssue; pg.page = 0; return paintSite(); }
      const pgr = t.closest('[data-seo-page]'); if (pgr) return openPage(+pgr.dataset.seoPage);
      if (t.closest('[data-seo-settings]')) return openSettings();
      const cp = t.closest('[data-seo-copy]'); if (cp) { navigator.clipboard.writeText(cp.dataset.seoCopy).then(() => toast('Copied.'), () => toast('Could not copy.')); return; }
      if (t.id === 'seo-pg-prev' && pg.page > 0) { pg.page--; paintPages(); }
      if (t.id === 'seo-pg-next') { pg.page++; paintPages(); }
    });
    $('#page-seo').addEventListener('change', e => {
      if (e.target.id === 'seo-pg-issue') { pg.issue = e.target.value; pg.page = 0; paintPages(); }
      if (e.target.id === 'seo-pg-sort') { pg.sort = e.target.value; pg.page = 0; paintPages(); }
    });
    let qt; $('#page-seo').addEventListener('input', e => {
      if (e.target.id !== 'seo-pg-q') return;
      clearTimeout(qt); qt = setTimeout(() => { pg.q = e.target.value.trim(); pg.page = 0; paintPages().then(() => { const i = $('#seo-pg-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }); }, 400);
    });
    // the pages-modal is shared with Pipeline; clicks inside it on a problem row filter the Pages tab
    $('#pl-modal-body').addEventListener('click', e => {
      const is = e.target.closest('[data-seo-issue]'); if (!is || !cur) return;
      $('#pl-backdrop').classList.remove('open'); tab = 'pages'; pg.issue = is.dataset.seoIssue; pg.page = 0; paintSite();
    });
  }
  window.GPHSeo = { loadList };
  window.addEventListener('DOMContentLoaded', init);
})();
