// Settings page (super admin only): change the DeepSeek API key used for AI rewrites, briefs, horoscopes and SEO.
// The key goes straight to our server, which tests it first. It is never stored in this browser or shown again.
(function () {
  const q = s => document.querySelector(s);
  const call = (path, opt) => window.GPHAuth.call(path, opt);
  const when = ts => new Date(ts * 1000).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const allowed = () => window.GPHAuthUser().role === 'super_admin';

  function show(s) {
    const b = q('#set-ai-badge');
    b.className = 'badge ' + (s.configured ? 'active' : 'failed');
    b.textContent = s.configured ? '● Key set' : '● No key';
    let t = 'No key is set. AI features are off until you add one.';
    if (s.configured) {
      t = `Current key: ••••${s.last4}`;
      t += s.source === 'cms' ? ` · changed ${when(s.updated_at)} by ${s.updated_by}` : ' · set on the server';
    }
    q('#set-ai-current').textContent = t;
    q('#set-ai-test').disabled = !s.configured;
  }

  function message(text, bad) {
    const m = q('#set-ai-msg');
    m.textContent = text;
    m.classList.toggle('ok', !bad);
  }

  function result(s, start) {
    const money = (s.balances || []).map(b => `${b.total} ${b.currency}`).join(', ');
    if (s.has_balance) message(`${start}${money ? ' Balance: ' + money + '.' : ''}`);
    else message(`${start} But the DeepSeek account has no balance${money ? ' (' + money + ')' : ''}, so AI will not run until you top it up.`, true);
  }

  async function load() {
    if (!allowed()) return;
    message('');
    try { show(await call('/v1/settings/ai')); }
    catch (err) { q('#set-ai-current').textContent = ''; message(err.message, true); }
  }

  async function run(btn, label, job) {
    const old = btn.textContent;
    btn.disabled = true; btn.textContent = label; message('');
    try { await job(); } catch (err) { message(err.message, true); }
    finally { btn.disabled = false; btn.textContent = old; }
  }

  function save(e) {
    e.preventDefault();
    const input = q('#set-ai-key');
    run(q('#set-ai-save'), 'Checking…', async () => {
      const s = await call('/v1/settings/ai', { method: 'POST', body: { api_key: input.value.trim() } });
      input.value = '';
      show(s); result(s, 'New key saved. It is in use now.');
    });
  }

  function test() {
    run(q('#set-ai-test'), 'Testing…', async () => {
      const s = await call('/v1/settings/ai/test', { method: 'POST' });
      show(s); result(s, 'The key works.');
    });
  }

  window.addEventListener('DOMContentLoaded', () => {
    q('#nav-settings').addEventListener('click', load);
    q('#set-ai-form').addEventListener('submit', save);
    q('#set-ai-test').addEventListener('click', test);
  });
})();
