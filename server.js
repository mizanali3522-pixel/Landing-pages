// Mizan Ads Builder — backend (no external packages needed, Node 18+)
// Run: SECRET_KEY=your-long-secret node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const SECRET = process.env.SECRET_KEY || 'change-this-secret-key';
const TG_BOT = process.env.TELEGRAM_BOT_TOKEN || '';
const TG_CHAT = process.env.TELEGRAM_CHAT_ID || '';
const ADMIN_KEY = process.env.ADMIN_KEY || 'admin123';
const PAGE_PRICE = Number(process.env.PAGE_PRICE || 499); // 28 din ka page
const BASE_DOMAIN = process.env.BASE_DOMAIN || ''; // jaise mizanads.in
const SUPPORT_USERNAME = process.env.SUPPORT_USERNAME || 'mizansupport';
const UPI_ID = process.env.UPI_ID || 'yourupi@paytm';
const PLANS = { trial7: { days: 7, price: 199, label: '7-Day Trial' },
  d30: { days: 30, price: 499, label: '30 Days' },
  d90: { days: 90, price: 1199, label: '90 Days' },
  y1: { days: 365, price: 3499, label: '1 Year' } };
const DB_FILE = path.join(__dirname, 'data.json');

let db = { pages: {}, clicks: [], joins: [], invites: {}, wallets: {}, topups: [], usedTokens: {} };
try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) {}
function save() { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); }

// --- token encryption (AES-256-GCM) ---
const key = crypto.createHash('sha256').update(SECRET).digest();
function encrypt(text) {
  if (!text) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return iv.toString('base64') + ':' + cipher.getAuthTag().toString('base64') + ':' + enc.toString('base64');
}
function decrypt(data) {
  if (!data) return '';
  const [iv, tag, enc] = data.split(':').map(s => Buffer.from(s, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
}

// --- fake click protection ---
const BOT_UA = /bot|crawl|spider|headless|python|curl|wget|scrapy|phantom|selenium/i;
function isBot(req) { return BOT_UA.test(req.headers['user-agent'] || ''); }
function clientIp(req) {
  return (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
}
function isDuplicate(slug, ip) {
  const now = Date.now();
  return db.clicks.some(c => c.slug === slug && c.ip === ip && now - c.at < 10 * 60 * 1000);
}
function velocityFake(ip) { // ek IP se 1 minute me 8+ click = bot pattern
  const now = Date.now();
  return db.clicks.filter(c => c.ip === ip && now - c.at < 60 * 1000).length >= 8;
}
function makeToken(slug) {
  const exp = Date.now() + 10 * 60 * 1000;
  const sig = crypto.createHmac('sha256', SECRET).update(slug + '.' + exp).digest('hex').slice(0, 24);
  return exp + '.' + sig;
}
function validToken(slug, token) {
  if (!token || db.usedTokens[token]) return false;
  const [exp, sig] = token.split('.');
  if (!exp || Date.now() > Number(exp)) return false;
  const calc = crypto.createHmac('sha256', SECRET).update(slug + '.' + exp).digest('hex').slice(0, 24);
  return calc === sig;
}

// --- telegram alert ---
async function telegramAlert(text) {
  if (!TG_BOT || !TG_CHAT) return;
  try {
    await fetch(`https://api.telegram.org/bot${TG_BOT}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: TG_CHAT, text })
    });
  } catch (e) {}
}

// --- Meta Conversions API event ---
async function sendCapiEvent(page, req, eventName) {
  const token = decrypt(page.tokenEnc);
  if (!token || !page.pixelId) return;
  const payload = {
    data: [{
      event_name: eventName,
      event_time: Math.floor(Date.now() / 1000),
      action_source: 'website',
      event_source_url: `https://${req.headers.host}/p/${page.slug}`,
      user_data: {
        client_ip_address: clientIp(req),
        client_user_agent: req.headers['user-agent'] || ''
      }
    }]
  };
  try {
    await fetch(`https://graph.facebook.com/v21.0/${page.pixelId}/events?access_token=${encodeURIComponent(token)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch (e) {}
}

// --- landing page templates ---
const DESIGNS = {
  'Telegram Official': { bg: 'linear-gradient(180deg,#f8fbff,#e8f1ff)', accent: '#2563eb', btn: '#229ed9', light: true },
  'Golden Premium': { bg: 'linear-gradient(160deg,#171106,#0a0c18)', accent: '#ffcd46', btn: '#ffb300' },
  'Blue Trust':     { bg: 'linear-gradient(160deg,#061a33,#0a0c18)', accent: '#2e9bff', btn: '#2e9bff' },
  'Pink Offer':     { bg: 'linear-gradient(160deg,#2b0a1c,#0a0c18)', accent: '#ff4d94', btn: '#ff4d94' },
  'Royal Purple':   { bg: 'linear-gradient(160deg,#1d0a33,#0a0c18)', accent: '#a855f7', btn: '#9333ea' },
  'Emerald Pro':    { bg: 'linear-gradient(160deg,#052e22,#0a0c18)', accent: '#34d399', btn: '#10b981' },
  'Crimson Bold':   { bg: 'linear-gradient(160deg,#330a0a,#0a0c18)', accent: '#f87171', btn: '#dc2626' }
};
function landingHtml(page) {
  const d = DESIGNS[page.design] || DESIGNS['Golden Premium'];
  return `<!DOCTYPE html><html lang="hi"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${page.name}</title>
<script>
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init','${page.pixelId}');fbq('track','PageView');
</script>
<style>
*{margin:0;box-sizing:border-box;font-family:'Segoe UI',system-ui,sans-serif}
body{background:${d.bg};color:${d.light?'#0f172a':'#fff'};min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}
.box{max-width:520px;text-align:center}
h1{font-size:44px;line-height:1.15}h1 span{color:${d.accent}}
p{color:${d.light?'#475569':'#c6d2f2'};font-size:19px;margin:18px 0 30px;line-height:1.6}
a.btn{display:block;background:${d.btn};color:#141000;font-size:22px;font-weight:900;
padding:19px;border-radius:16px;text-decoration:none;box-shadow:0 14px 36px rgba(0,0,0,.45)}
.small{margin-top:16px;color:#8fa0c8;font-size:14px}
</style></head><body><div class="box">
<div style="width:110px;height:110px;margin:0 auto 18px;border-radius:50%;background:${d.btn};
display:flex;align-items:center;justify-content:center;font-size:48px;font-weight:900;color:#141000;
box-shadow:0 0 0 5px rgba(255,255,255,.12),0 16px 40px rgba(0,0,0,.5)">${(page.channelName||'M').charAt(0).toUpperCase()}</div>
<h1>${page.headline || page.channelName || 'Special <span>Offer</span>'}</h1>
<div style="color:${d.accent};font-weight:700;margin-top:6px">✔ Official Telegram Channel</div>
<p>${page.subtext || 'Neeche button dabao aur apna offer abhi claim karo. Limited time ke liye hai.'}</p>
<a class="btn" id="joinBtn" href="#" style="opacity:.55;pointer-events:none">⏳ Checking…</a>
<div style="display:flex;gap:10px;margin-top:24px">
<div style="flex:1;background:${d.light?'#ffffff':'rgba(255,255,255,.06)'};border:1px solid ${d.light?'#e2e8f0':'#2a3358'};border-radius:14px;padding:13px 6px;font-size:13px;font-weight:700">🆓<br>Free to join</div>
<div style="flex:1;background:${d.light?'#ffffff':'rgba(255,255,255,.06)'};border:1px solid ${d.light?'#e2e8f0':'#2a3358'};border-radius:14px;padding:13px 6px;font-size:13px;font-weight:700">📅<br>Daily posts</div>
<div style="flex:1;background:${d.light?'#ffffff':'rgba(255,255,255,.06)'};border:1px solid ${d.light?'#e2e8f0':'#2a3358'};border-radius:14px;padding:13px 6px;font-size:13px;font-weight:700">⚡<br>1-tap access</div>
</div>
</div>
<script>
(function(){
  var human = !navigator.webdriver && navigator.languages && navigator.languages.length>0
    && screen.width>0 && ('ontouchstart' in window || navigator.maxTouchPoints>0 || screen.width>800);
  var moved=false;
  function enable(){
    if(!human) return;
    fetch('/api/token/${page.slug}').then(function(r){return r.json()}).then(function(d){
      var b=document.getElementById('joinBtn');
      b.href='/join/${page.slug}?t='+d.token;
      b.textContent='✈️ JOIN COMMUNITY NOW';
      b.style.opacity='1'; b.style.pointerEvents='auto';
    }).catch(function(){});
  }
  window.addEventListener('touchstart',function(){moved=true;enable()},{once:true});
  window.addEventListener('mousemove',function(){moved=true;enable()},{once:true});
  setTimeout(function(){ if(human) enable(); }, 1200);
})();
</script></body></html>`;
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise(resolve => {
    let data = '';
    req.on('data', c => data += c);
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const parts = url.pathname.split('/').filter(Boolean);

  // Builder panel
  if (url.pathname === '/' || url.pathname === '/panel') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(__dirname, 'panel.html')));
  }



  // --- Telegram Mini App login (initData verify) ---
  function verifyInitData(initData, botToken) {
    try {
      const params = new URLSearchParams(initData);
      const hash = params.get('hash'); params.delete('hash');
      const check = [...params.entries()].sort().map(([k, v]) => k + '=' + v).join('\n');
      const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
      const calc = crypto.createHmac('sha256', secret).update(check).digest('hex');
      if (calc !== hash) return null;
      return JSON.parse(params.get('user') || '{}');
    } catch (e) { return null; }
  }
  if (url.pathname === '/api/plans') return json(res, 200, { plans: PLANS });
  if (url.pathname === '/api/config') return json(res, 200, { upiId: UPI_ID, support: SUPPORT_USERNAME });
  if (url.pathname === '/api/me' && req.method === 'POST') {
    const b = await readBody(req);
    let user = null;
    if (b.initData && process.env.MAIN_BOT_TOKEN) user = verifyInitData(b.initData, process.env.MAIN_BOT_TOKEN);
    const uid = user ? String(user.id) : (b.user || 'guest');
    const w = walletOf(uid); save();
    return json(res, 200, { id: uid, name: user ? user.first_name : uid,
      username: user ? user.username : '', balance: w.balance, plans: PLANS,
      history: w.history.slice(-10).reverse(),
      myPages: Object.values(db.pages).filter(pg => pg.owner === uid)
        .map(pg => ({ slug: pg.slug, name: pg.name, live: Date.now() < pg.expiresAt,
          expiresAt: new Date(pg.expiresAt).toISOString(),
          joins: db.joins.filter(j => j.slug === pg.slug).length,
          clicks: db.clicks.filter(c => c.slug === pg.slug && !c.fake).length })) });
  }
  // Analytics page data
  if (url.pathname === '/api/analytics') {
    const pageSlug = url.searchParams.get('page');
    if (pageSlug && db.pages[pageSlug]) {
      const pg = db.pages[pageSlug];
      if (url.searchParams.get('key') !== pg.analyticsKey)
        return json(res, 403, { error: 'Galat analytics link' });
      return json(res, 200, { pages: [{ slug: pg.slug, name: pg.name, design: pg.design,
        live: Date.now() < pg.expiresAt, expiresAt: new Date(pg.expiresAt).toISOString(),
        realClicks: db.clicks.filter(c => c.slug === pg.slug && !c.fake).length,
        fakeStopped: db.clicks.filter(c => c.slug === pg.slug && c.fake).length,
        realJoins: db.joins.filter(j => j.slug === pg.slug).length }] });
    }
    const uid = url.searchParams.get('user') || '';
    const pages = Object.values(db.pages).filter(pg => pg.owner === uid);
    return json(res, 200, { pages: pages.map(pg => ({
      slug: pg.slug, name: pg.name, design: pg.design,
      live: Date.now() < pg.expiresAt,
      expiresAt: new Date(pg.expiresAt).toISOString(),
      realClicks: db.clicks.filter(c => c.slug === pg.slug && !c.fake).length,
      fakeStopped: db.clicks.filter(c => c.slug === pg.slug && c.fake).length,
      realJoins: db.joins.filter(j => j.slug === pg.slug).length })) });
  }
  // Admin: saare users track karo
  if (url.pathname === '/api/admin/users') {
    if (url.searchParams.get('key') !== ADMIN_KEY) return json(res, 403, { error: 'Galat admin key' });
    const users = Object.entries(db.wallets).map(([id, w]) => ({
      id, balance: w.balance,
      pages: Object.values(db.pages).filter(pg => pg.owner === id).length,
      livePages: Object.values(db.pages).filter(pg => pg.owner === id && Date.now() < pg.expiresAt).length,
      totalJoins: db.joins.filter(j => db.pages[j.slug] && db.pages[j.slug].owner === id).length
    }));
    return json(res, 200, { users, pendingTopups: db.topups.filter(t => t.status === 'pending'),
      totalPages: Object.keys(db.pages).length, totalJoins: db.joins.length,
      pages: Object.values(db.pages).map(pg => ({ slug: pg.slug, name: pg.name, owner: pg.owner,
        live: Date.now() < pg.expiresAt, expiresAt: new Date(pg.expiresAt).toISOString(),
        joins: db.joins.filter(j => j.slug === pg.slug).length,
        fakeStopped: db.clicks.filter(c => c.slug === pg.slug && c.fake).length })) });
  }
  if (url.pathname === '/api/admin/action' && req.method === 'POST') {
    const b = await readBody(req);
    if (b.adminKey !== ADMIN_KEY) return json(res, 403, { error: 'Galat admin key' });
    if (b.action === 'addBalance') {
      const w = walletOf(b.user); w.balance += Number(b.amount) || 0;
      w.history.push({ type: 'topup', amount: Number(b.amount) || 0, at: Date.now() });
      save(); return json(res, 200, { ok: true, balance: w.balance });
    }
    const page = db.pages[b.slug];
    if (!page) return json(res, 404, { error: 'Page nahi mila' });
    if (b.action === 'pause') page.expiresAt = Date.now() - 1000;
    if (b.action === 'extend') page.expiresAt = Math.max(Date.now(), page.expiresAt) + (Number(b.days)||30) * 86400000;
    save();
    return json(res, 200, { ok: true, expiresAt: new Date(page.expiresAt).toISOString() });
  }
  if (url.pathname === '/admin') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(__dirname, 'admin.html')));
  }
  if (url.pathname === '/analytics') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(__dirname, 'analytics.html')));
  }

  // --- Wallet ---
  function walletOf(user) {
    if (!db.wallets[user]) db.wallets[user] = { balance: 0, history: [] };
    return db.wallets[user];
  }
  if (url.pathname === '/api/wallet' && req.method === 'GET') {
    const user = url.searchParams.get('user') || '';
    if (!user) return json(res, 400, { error: 'user chahiye' });
    const w = walletOf(user); save();
    return json(res, 200, { user, balance: w.balance, pagePrice: PAGE_PRICE,
      history: w.history.slice(-10).reverse() });
  }
  // User paisa bhejkar top-up request karta hai (UPI screenshot ke baad)
  if (url.pathname === '/api/wallet/topup' && req.method === 'POST') {
    const b = await readBody(req);
    if (!b.user || !b.amount) return json(res, 400, { error: 'user aur amount chahiye' });
    const t = { id: crypto.randomBytes(4).toString('hex'), user: b.user,
      amount: Number(b.amount), utr: b.utr || '', status: 'pending', at: Date.now() };
    db.topups.push(t); save();
    telegramAlert(`💰 Top-up request: ${b.user} ne ₹${t.amount} bheja (UTR: ${t.utr || '-'})\nApprove ID: ${t.id}`);
    return json(res, 200, { ok: true, id: t.id, message: 'Request mil gayi, approve hote hi balance badh jayega' });
  }
  // Admin approve karta hai
  if (url.pathname === '/api/admin/approve' && req.method === 'POST') {
    const b = await readBody(req);
    if (b.adminKey !== ADMIN_KEY) return json(res, 403, { error: 'Galat admin key' });
    const t = db.topups.find(x => x.id === b.id && x.status === 'pending');
    if (!t) return json(res, 404, { error: 'Request nahi mili' });
    t.status = 'approved';
    const w = walletOf(t.user);
    w.balance += t.amount;
    w.history.push({ type: 'topup', amount: t.amount, at: Date.now() });
    save();
    return json(res, 200, { ok: true, user: t.user, balance: w.balance });
  }
  if (url.pathname === '/api/admin/pending' && req.method === 'GET') {
    if (url.searchParams.get('key') !== ADMIN_KEY) return json(res, 403, { error: 'Galat admin key' });
    return json(res, 200, { pending: db.topups.filter(t => t.status === 'pending') });
  }
  // Page renew: wallet se paisa katkar din badhao
  if (url.pathname === '/api/renew' && req.method === 'POST') {
    const b = await readBody(req);
    const page = db.pages[b.slug];
    if (!page) return json(res, 404, { error: 'Page nahi mila' });
    const w = walletOf(b.user || page.owner || '');
    if (w.balance < PAGE_PRICE) return json(res, 402, { error: 'Balance kam hai, pehle top-up karo', balance: w.balance });
    w.balance -= PAGE_PRICE;
    w.history.push({ type: 'renew', amount: -PAGE_PRICE, slug: page.slug, at: Date.now() });
    const from = Math.max(Date.now(), page.expiresAt || 0);
    page.expiresAt = from + (page.planDays || 28) * 24 * 60 * 60 * 1000;
    save();
    return json(res, 200, { ok: true, balance: w.balance,
      expiresAt: new Date(page.expiresAt).toISOString() });
  }

  // Build a new landing page
  if (url.pathname === '/api/build' && req.method === 'POST') {
    const b = await readBody(req);
    if (!b.pixelId) return json(res, 400, { error: 'Pixel ID zaroori hai' });
    const owner = b.user || 'guest';
    const plan = PLANS[b.plan] || PLANS.d30;
    b.planDays = plan.days;
    const w = walletOf(owner);
    if (owner !== 'guest' && w.balance < plan.price) {
      return json(res, 402, { error: 'Wallet balance kam hai (₹' + w.balance + '), ' + plan.label + ' plan ke liye ₹' + plan.price + ' chahiye', balance: w.balance });
    }
    if (owner !== 'guest') {
      w.balance -= plan.price;
      w.history.push({ type: 'build', amount: -plan.price, plan: b.plan || 'd30', at: Date.now() });
    }
    const slug = (b.name || 'page').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      + '-' + crypto.randomBytes(3).toString('hex');
    db.pages[slug] = {
      slug, name: b.name || 'Mera Page', pixelId: String(b.pixelId).trim(),
      tokenEnc: encrypt(b.token || ''), design: b.design || 'Golden Premium',
      headline: b.headline || '', subtext: b.subtext || '',
      redirectUrl: b.redirectUrl || '', indiaOnly: !!b.indiaOnly,
      botTokenEnc: encrypt(b.botToken || ''), channel: (b.channel || '').replace('@',''),
      channelName: b.channelName || b.name || 'My Channel',
      planDays: Number(b.planDays) || 28,
      expiresAt: Date.now() + (Number(b.planDays) || 28) * 24 * 60 * 60 * 1000,
      owner, analyticsKey: crypto.randomBytes(6).toString('hex'), createdAt: Date.now()
    };
    save();
    telegramAlert(`✅ Naya page bana: ${db.pages[slug].name}\nDesign: ${db.pages[slug].design}`);
    const subLink = BASE_DOMAIN ? `https://${slug.split('-').slice(0,-1).join('-')}.${BASE_DOMAIN}` : '';
    return json(res, 200, { ok: true, slug, link: `/p/${slug}`, subdomainLink: subLink,
      analyticsLink: `/analytics?page=${slug}&key=${db.pages[slug].analyticsKey}`,
      balance: w.balance, expiresAt: new Date(db.pages[slug].expiresAt).toISOString() });
  }

  // Subdomain routing: naam.tumharadomain.in -> wahi page
  if (BASE_DOMAIN && req.headers.host && req.headers.host.endsWith('.' + BASE_DOMAIN)
      && url.pathname === '/') {
    const sub = req.headers.host.slice(0, -(BASE_DOMAIN.length + 1));
    const found = Object.values(db.pages).find(pg => pg.slug.startsWith(sub + '-'));
    if (found) { parts[0] = 'p'; parts[1] = found.slug; }
  }

  // Serve landing page
  if (parts[0] === 'p' && db.pages[parts[1]]) {
    const page = db.pages[parts[1]];
    if (page.expiresAt && Date.now() > page.expiresAt) {
      res.writeHead(410, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<body style="font-family:sans-serif;text-align:center;padding:60px"><h2>Ye page expire ho gaya hai</h2><p>Renew karne par page phir live ho jayega.</p></body>');
    }
    if (isBot(req)) { res.writeHead(403); return res.end('Blocked'); }
    if (page.indiaOnly) {
      const country = req.headers['cf-ipcountry'] || '';
      if (country && country !== 'IN') { res.writeHead(403); return res.end('Not available in your region'); }
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(landingHtml(page));
  }

  // Click tracking + redirect
  if (parts[0] === 'click' && db.pages[parts[1]]) {
    const page = db.pages[parts[1]];
    const ip = clientIp(req);
    const fake = isBot(req) || isDuplicate(page.slug, ip);
    db.clicks.push({ slug: page.slug, ip, at: Date.now(), fake });
    save();
    if (!fake) {
      sendCapiEvent(page, req, 'Lead');
      telegramAlert(`🔥 Naya lead! Page: ${page.name}`);
    }
    res.writeHead(302, { Location: page.redirectUrl || 'https://t.me/' });
    return res.end();
  }


  if (parts[0] === 'api' && parts[1] === 'token' && db.pages[parts[2]]) {
    if (isBot(req)) return json(res, 403, { error: 'Blocked' });
    return json(res, 200, { token: makeToken(parts[2]) });
  }

  // Personal invite link: har visitor ko apna alag Telegram invite link
  if (parts[0] === 'join' && db.pages[parts[1]]) {
    const page = db.pages[parts[1]];
    if (page.expiresAt && Date.now() > page.expiresAt) { res.writeHead(410); return res.end('Page expired'); }
    const ip = clientIp(req);
    const token = url.searchParams.get('t') || '';
    const fake = isBot(req) || isDuplicate(page.slug, ip) || velocityFake(ip)
      || !validToken(page.slug, token);
    if (!fake) db.usedTokens[token] = Date.now();
    db.clicks.push({ slug: page.slug, ip, at: Date.now(), fake });
    let invite = page.channel ? `https://t.me/${page.channel}` : 'https://t.me/';
    const botToken = decrypt(page.botTokenEnc);
    if (botToken && page.channel && !fake) {
      try {
        const r = await fetch(`https://api.telegram.org/bot${botToken}/createChatInviteLink`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: '@' + page.channel, member_limit: 1,
            expire_date: Math.floor(Date.now() / 1000) + 3600, name: page.slug })
        });
        const data = await r.json();
        if (data.ok && data.result && data.result.invite_link) {
          invite = data.result.invite_link;
          db.invites[invite] = { slug: page.slug, ip, at: Date.now(),
            ua: req.headers['user-agent'] || '' };
        }
      } catch (e) {}
    }
    save();
    res.writeHead(302, { Location: invite });
    return res.end();
  }

  // Telegram webhook: asli join hone par hi Subscribe event Meta ko
  if (url.pathname === '/telegram/webhook' && req.method === 'POST') {
    const update = await readBody(req);
    // Bot commands: /start, /analytics, /support
    if (update.message && update.message.text && process.env.MAIN_BOT_TOKEN) {
      const chatId = update.message.chat.id;
      const text = update.message.text.trim();
      const host = 'https://' + req.headers.host;
      let reply = null, keyboard = null;
      if (text.startsWith('/start')) {
        reply = 'Namaste! Neeche button se app kholo — design chuno, plan lo, page live karo.';
        keyboard = [[{ text: '🚀 App Kholo', web_app: { url: host + '/' } }],
                    [{ text: '📊 Analytics', web_app: { url: host + '/analytics' } }],
                    [{ text: '🆘 Support', url: 'https://t.me/' + SUPPORT_USERNAME }]];
      } else if (text.startsWith('/analytics')) {
        reply = 'Apna data yahan dekho:';
        keyboard = [[{ text: '📊 Analytics Kholo', web_app: { url: host + '/analytics' } }]];
      } else if (text.startsWith('/support')) {
        reply = 'Support ke liye yahan message karo: @' + SUPPORT_USERNAME;
      }
      if (reply) {
        try {
          await fetch(`https://api.telegram.org/bot${process.env.MAIN_BOT_TOKEN}/sendMessage`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, text: reply,
              reply_markup: keyboard ? { inline_keyboard: keyboard } : undefined })
          });
        } catch (e) {}
      }
      return json(res, 200, { ok: true });
    }
    const cm = update.chat_member;
    if (cm && cm.new_chat_member && cm.new_chat_member.status === 'member'
        && cm.invite_link && cm.invite_link.invite_link) {
      const inv = db.invites[cm.invite_link.invite_link];
      if (inv && db.pages[inv.slug]) {
        const page = db.pages[inv.slug];
        db.joins.push({ slug: inv.slug, at: Date.now(), userId: cm.new_chat_member.user.id });
        save();
        const fakeReq = { headers: { host: req.headers.host, 'user-agent': inv.ua },
          socket: { remoteAddress: inv.ip } };
        sendCapiEvent(page, fakeReq, 'Subscribe');
        telegramAlert(`🎉 Asli join! Page: ${page.name} (kul joins: ${db.joins.filter(j => j.slug === inv.slug).length})`);
      }
    }
    return json(res, 200, { ok: true });
  }

  // Stats
  if (parts[0] === 'api' && parts[1] === 'stats' && db.pages[parts[2]]) {
    const clicks = db.clicks.filter(c => c.slug === parts[2]);
    return json(res, 200, {
      page: db.pages[parts[2]].name,
      totalClicks: clicks.length,
      realClicks: clicks.filter(c => !c.fake).length,
      fakeClicks: clicks.filter(c => c.fake).length,
      realJoins: db.joins.filter(j => j.slug === parts[2]).length,
      expiresAt: new Date(db.pages[parts[2]].expiresAt).toISOString(),
      live: Date.now() < db.pages[parts[2]].expiresAt
    });
  }

  res.writeHead(404); res.end('Not found');
});

server.listen(PORT, () => console.log('Mizan Ads Builder chal raha hai port ' + PORT + ' par'));
