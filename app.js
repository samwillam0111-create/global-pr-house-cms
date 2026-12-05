const DB_KEY = 'presspilot.preview.v2';

// ── Live API configuration ──────────────────────────────────────────────────
const API_BASE = 'https://api.globalprhouse.com';
// The API key is NOT stored in this file. It is asked for once and kept only
// in this browser (localStorage). A wrong or old key is cleared and asked again.
const API_KEY_STORE = 'gph.apiKey';

function getApiKey(forceAsk = false) {
  let key = '';
  try { key = localStorage.getItem(API_KEY_STORE) || ''; } catch (e) {}
  if (!key || forceAsk) {
    key = (window.prompt('Enter the Global PR House API key (saved only in this browser):') || '').trim();
    if (key) { try { localStorage.setItem(API_KEY_STORE, key); } catch (e) {} }
  }
  return key;
}

async function apiFetch(path, retried = false) {
  const key = getApiKey();
  if (!key) throw new Error('API key required');
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'X-API-Key': key }
  });
  if ((res.status === 401 || res.status === 403) && !retried) {
    try { localStorage.removeItem(API_KEY_STORE); } catch (e) {}
    getApiKey(true);
    return apiFetch(path, true);
  }
  if (!res.ok) throw new Error(`API ${res.status}: ${res.statusText}`);
  return res.json();
}

async function loadArticlesFromAPI(limit = 50, offset = 0) {
  const data = await apiFetch(`/v1/posts?limit=${limit}&offset=${offset}`);
  return data; // { total, limit, offset, items: [{id, source, title, author, published, url, images, excerpt}] }
}

async function loadSourcesFromAPI() {
  const data = await apiFetch('/v1/sources');
  return data; // array of source names
}

// Convert an API article item to a local content object
function articleToContent(item) {
  const pubDate = item.published ? item.published.slice(0, 10) : todayISO();
  return {
    id:          `api-${item.id}`,
    apiId:       item.id,
    title:       item.title || '(no title)',
    source:      item.source || 'Unknown source',
    destination: '',
    status:      'Review',
    date:        pubDate,
    url:         item.url || '',
    author:      item.author || '',
    excerpt:     item.excerpt || '',
    image:       item.images && item.images[0] ? item.images[0].url : '',
    fromApi:     true
  };
}

// Pull latest articles from the live API and merge into db.content
// (skips any article whose apiId is already present)
async function syncFromAPI() {
  try {
    showToast('Fetching live articles…');
    const existing = new Set(db.content.filter(c => c.apiId).map(c => c.apiId));
    const data = await loadArticlesFromAPI(100, 0);
    const fresh = data.items
      .filter(item => !existing.has(item.id))
      .map(articleToContent);
    if (fresh.length) {
      db.content = [...fresh, ...db.content];
      log(`Fetched <b>${fresh.length}</b> new article${fresh.length === 1 ? '' : 's'} from live API.`, '↓');
      save();
      showToast(`${fresh.length} new article${fresh.length === 1 ? '' : 's'} loaded from API.`);
    } else {
      showToast('No new articles — already up to date.');
    }
  } catch (err) {
    console.error('API sync failed:', err);
    showToast('API fetch failed. Check console for details.');
  }
}
// ───────────────────────────────────────────────────────────────────────────
// Initial website inventory supplied by Global PR House. These are directory
// entries only; no crawling or publishing connection is implied by listing a URL.
const inventory = [
  ['arabtimestoday.com','UAE / Arab region','WAM|https://www.wam.ae/','The National|https://www.thenationalnews.com/'],
  ['asiascope360.com','Asia','Nikkei Asia|https://asia.nikkei.com/','The Straits Times|https://www.straitstimes.com/'],
  ['australiascope360.com','Australia','ABC News Australia|https://www.abc.net.au/news/','SBS News|https://www.sbs.com.au/news'],
  ['barlinepresse.com','France?','AFP|https://www.afp.com/en','Le Monde|https://www.lemonde.fr/en/'],
  ['brazilianoutlook.com','Brazil','Agência Brasil|https://agenciabrasil.ebc.com.br/en','Folha de S.Paulo|https://www.folha.uol.com.br/internacional/en/'],
  ['britishmirror.com','United Kingdom','BBC News|https://www.bbc.com/news','Sky News|https://news.sky.com/'],
  ['canadiantimesnow.com','Canada','CBC News|https://www.cbc.ca/news','CTV News|https://www.ctvnews.ca/'],
  ['dubainews24.com','UAE / Dubai','Khaleej Times|https://www.khaleejtimes.com/','Dubai Media Office|https://mediaoffice.ae/'],
  ['dubainewstime.com','UAE / Dubai','Gulf News|https://gulfnews.com/','Emirates 24 (URL needed)|'],
  ['dubaiprimetime.com','UAE / Dubai','Arabian Business|https://www.arabianbusiness.com/','Lovin Dubai|https://lovindubai.com/'],
  ['euroscope360.com','Europe','Euronews|https://www.euronews.com/','Politico Europe|https://www.politico.eu/'],
  ['fashionsworlds.com','Global fashion','Business of Fashion|https://www.businessoffashion.com/','WWD|https://wwd.com/'],
  ['francefashionnews.com','France / fashion','Vogue France|https://www.vogue.fr/','Les Échos|https://www.lesechos.fr/'],
  ['frenchheadlines.com','France','France 24|https://www.france24.com/en/','Libération|https://www.liberation.fr/'],
  ['germanchronicles.com','Germany','dpa|https://www.dpa.com/','Deutsche Welle|https://www.dw.com/en/'],
  ['gulfscope360.com','Gulf region','Arab News|https://www.arabnews.com/','Zawya|https://www.zawya.com/'],
  ['indianupdates.in','India','Press Trust of India|https://www.ptinews.com/','The Hindu|https://www.thehindu.com/'],
  ['italiangazette.com','Italy','ANSA|https://www.ansa.it/english/','Rai News|https://www.rainews.it/'],
  ['londonnewsblog.com','United Kingdom / London','PA Media|https://pa.media/','The Independent|https://www.independent.co.uk/'],
  ['madridchronicle.com','Spain / Madrid','EFE|https://efe.com/en/','El Mundo|https://www.elmundo.es/'],
  ['moscowbulletin.com','Russia / Moscow','TASS|https://tass.com/','Meduza|https://meduza.io/en'],
  ['news24emirates.com','UAE','Al Bayan|https://www.albayan.ae/','Abu Dhabi Media Office|https://www.mediaoffice.abudhabi/'],
  ['newsbuzzus.com','United States','Associated Press|https://apnews.com/','NPR|https://www.npr.org/'],
  ['russianpublication.com','Russia','Interfax|https://interfax.com/','The Moscow Times|https://www.themoscowtimes.com/'],
  ['scopenews360.com','Global','The Guardian|https://www.theguardian.com/international','Deutsche Welle|https://www.dw.com/en/'],
  ['spainmirror.com','Spain','RTVE|https://www.rtve.es/noticias/','La Vanguardia|https://www.lavanguardia.com/'],
  ['spanishpulse.com','Spain','El País|https://english.elpais.com/','El Confidencial|https://www.elconfidencial.com/'],
  ['sydnetimesnow.com','Australia / Sydney','The Sydney Morning Herald|https://www.smh.com.au/','The Guardian Australia|https://www.theguardian.com/au'],
  ['thedubaiheadlines.com','UAE / Dubai','Al Khaleej|https://www.alkhaleej.ae/','Gulf Today|https://www.gulftoday.ae/'],
  ['thefrancenow.com','France','Franceinfo|https://www.francetvinfo.fr/','BFMTV|https://www.bfmtv.com/'],
  ['theirishoutlook.com','Ireland','RTÉ News|https://www.rte.ie/news/','The Irish Times|https://www.irishtimes.com/'],
  ['thenetherlandsjournal.com','Netherlands','NOS|https://nos.nl/','NRC|https://www.nrc.nl/'],
  ['theswissmirror.com','Switzerland','SWI swissinfo.ch|https://www.swissinfo.ch/eng/','Keystone-SDA|https://www.keystone-sda.ch/'],
  ['theusafuture.com','United States','CNN|https://www.cnn.com/','NBC News|https://www.nbcnews.com/'],
  ['theusastory.com','United States','CBS News|https://www.cbsnews.com/','ABC News|https://abcnews.go.com/'],
  ['ukmediahub.com','United Kingdom','ITV News|https://www.itv.com/news','Channel 4 News|https://www.channel4.com/news'],
  ['uktimeslive.com','United Kingdom','The Telegraph|https://www.telegraph.co.uk/','The Times|https://www.thetimes.com/'],
  ['usabiznews.com','United States / business','Bloomberg|https://www.bloomberg.com/','CNBC|https://www.cnbc.com/'],
  ['usabloger.com','United States','USA Today|https://www.usatoday.com/','Newsweek|https://www.newsweek.com/'],
  ['usabusinessmedia.com','United States / business','The Wall Street Journal|https://www.wsj.com/','Fortune|https://fortune.com/'],
  ['usadailyhunt.com','United States','The Washington Post|https://www.washingtonpost.com/','Los Angeles Times|https://www.latimes.com/'],
  ['usaforthcoming.com','United States','Axios|https://www.axios.com/','Semafor|https://www.semafor.com/'],
  ['usainterviewer.com','United States','Politico|https://www.politico.com/','The Hill|https://thehill.com/'],
  ['usamediawatch.com','United States','Fox News|https://www.foxnews.com/','MSNBC|https://www.msnbc.com/'],
  ['usanewexpress.com','United States','The Boston Globe|https://www.bostonglobe.com/','The Philadelphia Inquirer|https://www.inquirer.com/'],
  ['usatechniques.com','United States / technology','Wired|https://www.wired.com/','TechCrunch|https://techcrunch.com/'],
  ['usatimeahead.com','United States','TIME|https://time.com/','The Atlantic|https://www.theatlantic.com/'],
  ['usaupdate24.com','United States','ProPublica|https://www.propublica.org/','PBS NewsHour|https://www.pbs.org/newshour/']
];
const initialSites = (() => {
  const sources = new Map();
  const destinations = inventory.map(([domain, topic, ...refs], i) => ({id:`dest-${i+1}`,name:domain,url:`https://${domain}`,role:'destination',topic,method:'CMS connection needed',status:'Setup needed',checked:'Not checked',today:0}));
  inventory.forEach(([domain, topic, ...refs]) => refs.forEach((ref, j) => {
    const [name, url] = ref.split('|'), key = url ? new URL(url).hostname.replace(/^www\./,'').toLowerCase() : `missing:${name.toLowerCase()}`;
    const access = key === 'dw.com' ? 'DW RSS access requires registration' : key === 'dpa.com' ? 'GNS access requires registration' : 'Review needed';
    if (!sources.has(key)) sources.set(key,{id:`source-${sources.size+1}`,name,url,role:'source',method:'Public-site review required',status:url?'Setup needed':'Needs URL',rightsStatus:access,checked:'Not checked',today:0,usedBy:[]});
    sources.get(key).usedBy.push(domain);
  }));
  return [...destinations,...sources.values()];
})();
const sample = {
  sites: initialSites,
  content: [], activity: []
};
function todayISO(){return new Date().toISOString().slice(0,10)}
function renderTodayLabel(){const el=document.getElementById('today-label');if(!el)return;const now=new Date();const label=now.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'}).toUpperCase();el.textContent=label;}
function load(){try{const raw=localStorage.getItem(DB_KEY);const data=raw?JSON.parse(raw):structuredClone(sample);data.sites=(data.sites||[]).map(s=>{if(s.role!=='source')return s;const host=hostname(s.url);return{...s,rightsStatus:s.rightsStatus||(host==='dw.com'?'DW RSS access requires registration':host==='dpa.com'?'GNS access requires registration':'Review needed')}});return data}catch{return structuredClone(sample)}}
let db=load(), siteFilter='all', contentFilter='all', toastTimer;
function save(){localStorage.setItem(DB_KEY,JSON.stringify(db));render()}
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function hostname(url){try{return new URL(url).hostname.replace(/^www\./,'')}catch{return url}}
function when(iso){if(iso===todayISO())return 'Today';const d=new Date(iso+'T12:00:00');return d.toLocaleDateString('en',{month:'short',day:'numeric'})}
function showToast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2600)}
function counts(){const today=db.content.filter(c=>c.status==='Published'&&c.date===todayISO()).length;return{sources:db.sites.filter(s=>s.role==='source').length,dests:db.sites.filter(s=>s.role==='destination').length,today,active:db.content.filter(c=>c.status!=='Failed').length,review:db.content.filter(c=>c.status==='Review').length,ready:db.content.filter(c=>c.status==='Ready').length,published:db.content.filter(c=>c.status==='Published').length,failed:db.content.filter(c=>c.status==='Failed').length}}
function render(){const c=counts();$('#stat-sites').textContent=db.sites.length;$('#stat-role-count').textContent=`${c.sources} sources · ${c.dests} destinations`;$('#stat-active').textContent=c.active;$('#stat-today').textContent=c.today;$('#stat-attention').textContent=c.review+c.failed;$('#nav-site-count').textContent=db.sites.length;$('#nav-content-count').textContent=db.content.length;$('#content-total').textContent=db.content.length;$('#content-review').textContent=c.review;$('#content-published').textContent=c.today;$('#content-failed').textContent=c.failed;$('#all-count').textContent=db.sites.length;$('#source-count').textContent=c.sources;$('#destination-count').textContent=c.dests;
  renderSites();renderContent();renderPipeline(c);renderHealth();renderActivity();renderChart();
}
function renderSites(){const query=$('#site-search').value.toLowerCase();const list=db.sites.filter(s=>(siteFilter==='all'||s.role===siteFilter)&&(`${s.name} ${s.url} ${s.role} ${s.rightsStatus||''}`).toLowerCase().includes(query));$('#sites-body').innerHTML=list.map(s=>`<tr><td><div class="site-cell"><span class="site-favicon">${esc(s.name.slice(0,1).toUpperCase())}</span><span><b>${esc(s.name)}</b><small>${esc(hostname(s.url))}</small></span></div></td><td><span class="badge ${s.role}">${s.role==='source'?'Source':'Destination'}</span></td><td><span class="badge ${s.status==='Active'||s.status==='Connected'?'active':'review'}">● ${esc(s.status)}</span></td><td>${s.role==='source'?`<span class="badge ${s.rightsStatus==='Authorized'||s.rightsStatus==='Open license verified'?'active':'review'}">${esc(s.rightsStatus||'Permission review needed')}</span>`:'—'}</td><td>${s.role==='destination'?publishedTo(s.name,todayISO()):'—'}</td><td>${esc(s.checked||'Not checked')}</td><td><div class="cell-actions"><button class="tiny-action" data-edit-site="${s.id}">Edit</button><button class="tiny-action delete-action" data-delete-site="${s.id}" aria-label="Delete ${esc(s.name)}">Delete</button></div></td></tr>`).join('');$('#sites-empty').classList.toggle('show',db.sites.length===0);$('#sites-body').style.display=db.sites.length===0?'none':'';}
function publishedTo(name,date){return db.content.filter(c=>c.destination===name&&c.status==='Published'&&c.date===date).length}
function renderContent(){const q=$('#content-search').value.toLowerCase();const list=db.content.filter(c=>(contentFilter==='all'||c.status===contentFilter)&&(`${c.title} ${c.source} ${c.destination}`).toLowerCase().includes(q));$('#content-body').innerHTML=list.map(c=>`<tr><td><div class="story-cell"><span><b>${c.url?`<a href="${esc(c.url)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none;">${esc(c.title)}</a>`:esc(c.title)}</b><small>${c.demo?'Preview item · ':''}${esc(c.source)}${c.fromApi?' · Live API':''}</small></span></div></td><td>${esc(c.source)}</td><td>${esc(c.destination||'—')}</td><td><span class="badge ${c.status.toLowerCase()}">${esc(c.status)}</span></td><td>${when(c.date)}</td><td><div class="cell-actions">${c.status==='Review'?`<button class="tiny-action" data-approve="${c.id}">Mark ready</button>`:''}${c.status==='Ready'?`<button class="tiny-action" data-publish="${c.id}">Publish</button>`:''}${c.status==='Failed'?`<button class="tiny-action" data-retry="${c.id}">Retry</button>`:''}${c.status==='Published'?'<span class="positive">✓</span>':''}</div></td></tr>`).join('');$('#content-empty').classList.toggle('show',db.content.length===0);$('#content-body').style.display=db.content.length===0?'none':'';}
function renderPipeline(c){const total=db.content.length||1;const rows=[['Published',c.published,'#7187f2'],['Ready',c.ready,'#34ae80'],['Needs review',c.review,'#d9a13d'],['Failed',c.failed,'#da7d6b']];$('#pipeline').innerHTML=rows.map(([label,n])=>`<div class="pipe-row"><span>${label}</span><div class="pipe-track"><div class="pipe-fill" style="width:${Math.max(n?6:0,n/total*100)}%"></div></div><b>${n}</b></div>`).join('')+(!db.content.length?'<div class="empty-inline">No content in the pipeline yet.</div>':'');}
function renderHealth(){const sites=db.sites.slice(0,4);$('#health-list').innerHTML=sites.map(s=>`<div class="health-row"><span class="site-favicon">${esc(s.name[0].toUpperCase())}</span><span class="health-main"><b>${esc(s.name)}</b><small>${s.role==='source'?'Source':'Destination'} · ${esc(hostname(s.url))}</small></span><span class="badge ${s.status==='Active'||s.status==='Connected'?'active':'review'}">● ${esc(s.status)}</span></div>`).join('')||'<div class="empty-inline">Add a website to see its health here.</div>'}
function renderActivity(){const items=[...db.activity].reverse().slice(0,4);$('#activity-list').innerHTML=items.map(a=>`<div class="activity-row"><span class="activity-symbol">${a.icon||'↗'}</span><span class="activity-copy">${a.html}</span><span class="activity-time">${a.time}</span></div>`).join('')||'<div class="empty-inline">Your latest updates will appear here.</div>'}
function log(html,icon='↗'){db.activity.push({html,time:'Just now',icon})}
function renderChart(){const days=Number($('#chart-range').value||7), data=[];for(let i=days-1;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const iso=d.toISOString().slice(0,10);data.push({iso,label:i===0?'Today':d.toLocaleDateString('en',{weekday:'short'}),n:db.content.filter(c=>c.status==='Published'&&c.date===iso).length})}$('#chart').innerHTML=data.map(x=>`<div class="chart-column"><div class="bar ${x.iso===todayISO()?'today':''}" style="height:${Math.max(3,Math.min(100,x.n/8*100))}%" title="${x.n} published"></div><span class="day-label">${x.label}</span></div>`).join('');const total=data.reduce((s,x)=>s+x.n,0);$('#chart-total').textContent=total;}
function navigate(page){$$('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.page===page));$$('.page').forEach(p=>p.classList.toggle('active-page',p.id===`page-${page}`));$('#crumb').textContent={overview:'Overview',websites:'Websites',content:'Content'}[page];window.scrollTo(0,0)}
function openModal(site){$('#site-form').reset();$('#site-id').value=site?.id||'';$('#modal-title').textContent=site?'Edit website':'Add a website';$('#site-name').value=site?.name||'';$('#site-url').value=site?.url||'';$('#site-role').value=site?.role||'source';$('#site-method').value=site?.method||'Public pages (preview only)';$('#site-rights').value=site?.rightsStatus||'Review needed';$('#site-cms').value=site?.method||'WordPress';updateModalFields();$('#modal-backdrop').classList.add('open');setTimeout(()=>$('#site-name').focus(),50)}
function closeModal(){$('#modal-backdrop').classList.remove('open')}
function updateModalFields(){const role=$('#site-role').value;$('#method-label').classList.toggle('hidden',role!=='source');$('#rights-label').classList.toggle('hidden',role!=='source');$('#cms-label').classList.toggle('hidden',role!=='destination')}
async function checkSources(){const sources=db.sites.filter(s=>s.role==='source');if(!sources.length){navigate('websites');openModal();showToast('Add a source website to start checking.');return}// Pull live articles from the API
await syncFromAPI();
const authorized=sources.filter(s=>['Authorized','Open license verified'].includes(s.rightsStatus));const blocked=sources.length-authorized.length;db.activity.push({html:`Source review: <b>${authorized.length} authorized</b>, ${blocked} waiting for rights confirmation.`,time:'Just now',icon:'⌕'});save();}
function setStatus(id,status){const c=db.content.find(x=>x.id===id);if(!c)return;c.status=status;c.date=todayISO();if(status==='Published'){const dest=db.sites.find(s=>s.role==='destination');if(dest)c.destination=dest.name;log(`Published <b>${esc(c.title)}</b> to <b>${esc(c.destination)}</b> (preview).`,'↗')}else log(`Moved <b>${esc(c.title)}</b> to <b>${status}</b>.`,'✓');save();showToast(status==='Published'?'Marked as published in preview.':'Content updated.')}
function initialize(){renderTodayLabel();render();$$('.nav-item').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)));$$('[data-goto]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.goto)));$('#add-site').onclick=()=>openModal();$('#add-site-top').onclick=()=>openModal();$('#quick-add').onclick=()=>openModal();$('#empty-add').onclick=()=>openModal();$('#close-modal').onclick=closeModal;$('#cancel-modal').onclick=closeModal;$('#modal-backdrop').addEventListener('click',e=>{if(e.target.id==='modal-backdrop')closeModal()});$('#site-role').addEventListener('change',updateModalFields);
  $('#site-form').addEventListener('submit',e=>{e.preventDefault();const id=$('#site-id').value,role=$('#site-role').value;const site={id:id||`site-${Date.now()}`,name:$('#site-name').value.trim(),url:$('#site-url').value.trim(),role,method:role==='source'?$('#site-method').value:$('#site-cms').value,rightsStatus:role==='source'?$('#site-rights').value:undefined,status:role==='destination'?'Setup needed':'Review needed',checked:'Not checked',today:0};if(id){const old=db.sites.find(s=>s.id===id);if(old)Object.assign(site,{checked:old.checked,usedBy:old.usedBy});const idx=db.sites.findIndex(s=>s.id===id);if(idx>=0)db.sites[idx]=site}else db.sites.unshift(site);log(`${id?'Updated':'Added'} ${site.role} website <b>${esc(site.name)}</b>.`,'◎');save();closeModal();showToast(id?'Website updated.':'Website added to your workspace.');});
  $$('.tab[data-filter]').forEach(b=>b.addEventListener('click',()=>{$$('.tab[data-filter]').forEach(x=>x.classList.remove('active'));b.classList.add('active');siteFilter=b.dataset.filter;renderSites()}));$$('.tab[data-content-filter]').forEach(b=>b.addEventListener('click',()=>{$$('.tab[data-content-filter]').forEach(x=>x.classList.remove('active'));b.classList.add('active');contentFilter=b.dataset.contentFilter;renderContent()}));$('#site-search').addEventListener('input',renderSites);$('#content-search').addEventListener('input',renderContent);$('#chart-range').addEventListener('change',renderChart);$('#scan-sources').addEventListener('click',()=>checkSources());
  // Auto-sync from live API on load (non-blocking)
  syncFromAPI();
  document.addEventListener('click',e=>{const edit=e.target.closest('[data-edit-site]');if(edit){const s=db.sites.find(x=>x.id===edit.dataset.editSite);openModal(s);return}const del=e.target.closest('[data-delete-site]');if(del){const s=db.sites.find(x=>x.id===del.dataset.deleteSite);db.sites=db.sites.filter(x=>x.id!==del.dataset.deleteSite);if(s)db.content.forEach(c=>{if(c.source===s.name&&s.role==='source')c.source='Removed source';if(c.destination===s.name&&s.role==='destination')c.destination='No destination'});log(`Removed website <b>${esc(s?.name||'')}</b>.`,'−');save();showToast('Website removed.');return}const approve=e.target.closest('[data-approve]');if(approve){setStatus(approve.dataset.approve,'Ready');return}const publish=e.target.closest('[data-publish]');if(publish){if(!db.sites.some(s=>s.role==='destination')){showToast('Add a destination website before publishing.');navigate('websites');return}setStatus(publish.dataset.publish,'Published');return}const retry=e.target.closest('[data-retry]');if(retry){setStatus(retry.dataset.retry,'Ready');return}});
}
initialize();
