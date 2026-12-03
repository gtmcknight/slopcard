// Slopcard (taylor.fyi/slopcard): a badge for sites built with AI agents, counted from the agents' own logs. Proof of slop.
// Routes (the taylor-fyi router strips /slopcard, so they arrive bare):
//   GET  /                 the landing page and the wall of sites with slopcards
//   GET  /r/<slug>         one site's slopcard (?embed: inside the modal)
//   GET  /art/<slug>       the card's picture: the site's own share image
//   GET  /badge/<slug>.svg the badge (?theme=dark)
//   GET  /api/r/<slug>     one slopcard as JSON
//   POST /api/submit       slopcard.mjs sends a site's counts here
// Static files (skill.md, slopcard.mjs, embed.js, og.png, favicon.svg) come from public/.

const NAME = 'Slopcard';
const RESERVED = new Set(['example', 'api', 'art', 'badge', 'r', 'skill', 'slopcard', 'embed']);

// The example on the landing page: taylor.fyi/parade, measured 2026-12-01 by slopcard.mjs from Taylor's own logs.
const EXAMPLE = {
  slug: 'example', name: '100 Parades', url: 'https://taylor.fyi/parade',
  prompts: 169, hours: 28.8, days: 7, tokens_written: 12506978, first: '2026-11-25', last: '2026-12-01',
  tools: ['claude-code'], updated: '2026-12-01T23:27:43Z', image: 'https://taylor.fyi/parade/og-100.png',
  by_day: { '2026-11-25': { prompts: 23, hours: 3.8 }, '2026-11-26': { prompts: 50, hours: 7.5 }, '2026-11-27': { prompts: 14, hours: 2.3 }, '2026-11-28': { prompts: 53, hours: 9.9 }, '2026-11-29': { prompts: 7, hours: 0.9 }, '2026-11-30': { prompts: 21, hours: 4.3 }, '2026-12-01': { prompts: 1, hours: 0.2 } },
};

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (n) => new Intl.NumberFormat('en-US').format(n);
const compact = (n) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const hrs = (h) => (h < 10 ? String(Math.round(h * 10) / 10) : num(Math.round(h)));
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
const day = (d, year) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
const span = (a, b) => (a === b ? day(a, true) : `${day(a)} to ${day(b, true)}`);
const host = (url) => url.replace(/^https:\/\//, '').replace(/^www\./, '');
const TOOLS = { 'claude-code': 'Claude Code', codex: 'Codex' };
const tools = (t) => (t || []).map((x) => TOOLS[x]).filter(Boolean).join(' and ') || 'AI agents';

// (taylor.fyi's Cloudflare Web Analytics adds its beacon to every page; the policy lets that one script in)
function html(body, status = 200, extra = {}) {
  return new Response(body, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com; frame-src 'self'; base-uri 'self'; form-action 'none'",
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      ...extra,
    },
  });
}
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

// ---------- storage ----------
let ready = false;
async function db(env) {
  if (!ready) {
    try { await env.DB.prepare('ALTER TABLE receipts RENAME TO cards').run(); } catch {} // (its name before 2026-12-02)
    await env.DB.batch([
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS cards (
        slug TEXT PRIMARY KEY, url TEXT NOT NULL, name TEXT NOT NULL, key_hash TEXT NOT NULL,
        prompts INTEGER, hours REAL, days INTEGER, tokens_written INTEGER, first TEXT, last TEXT,
        by_day TEXT, tools TEXT, listed INTEGER DEFAULT 0, created TEXT, updated TEXT, image TEXT)`),
      env.DB.prepare('DROP INDEX IF EXISTS receipts_url'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS cards_url ON cards (url, key_hash)'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS hits (ip TEXT, ts INTEGER)'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS hits_ip ON hits (ip, ts)'),
    ]);
    try { await env.DB.prepare('ALTER TABLE cards ADD COLUMN checked INTEGER').run(); } catch {} // tables made before auto-listing
    ready = true;
  }
  return env.DB;
}

async function getCard(env, slug) {
  if (slug === 'example') return EXAMPLE;
  const row = await (await db(env)).prepare('SELECT * FROM cards WHERE slug = ?').bind(slug).first();
  if (!row) return null;
  return { ...row, by_day: JSON.parse(row.by_day || '{}'), tools: JSON.parse(row.tools || '[]') };
}

async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ---------- the card ----------
// At small sizes the eyes get bigger, like a font's hinting, so they still read at 16px.
// The mark: a pig made of slop (slop is what pigs eat), traced from a drawing. Below 40px the eyes, snout and
// nostrils are drawn bigger so they still read in a 24px badge.
const PIG_VB = '14 13 794 635';
const PIG_W = 794, PIG_H = 635;
const PIG_BODY = '<g transform="translate(0.000000,660.000000) scale(0.100000,-0.100000)"><path d="M1885 6419 c-502 -78 -748 -653 -559 -1306 30 -105 93 -249 138 -318 l32 -50 -77 -87 c-261 -296 -400 -555 -489 -913 -54 -217 -103 -315 -251 -500 -314 -393 -454 -714 -489 -1126 -73 -833 568 -1569 1330 -1526 220 13 357 53 610 178 285 140 378 169 550 169 240 0 426 -93 613 -307 327 -373 714 -528 1147 -458 319 52 536 188 880 550 153 160 265 209 475 209 137 1 142 0 245 -37 273 -99 369 -124 525 -134 429 -28 896 236 1171 663 301 466 385 1098 228 1717 -114 452 -336 920 -609 1283 -96 128 -217 274 -269 323 -45 43 -45 34 12 129 191 315 242 754 126 1094 -71 210 -218 363 -408 424 -369 120 -1005 -145 -1337 -556 l-36 -45 -88 34 c-764 290 -1404 289 -2089 -4 -58 -25 -110 -45 -114 -45 -5 0 -37 37 -73 82 -270 343 -845 612 -1194 557z"/></g>';
const pigInner = (small = true) => {
  const up = small ? 8 : 0, down = small ? 6 : 0, er = small ? 52 : 30, nr = small ? 27 : 20, sx = small ? 1.12 : 1, spread = small ? 1.25 : 1;
  return `<g fill="#fc5297">${PIG_BODY}</g><ellipse cx="428" cy="${361 + down}" rx="${87.5 * sx}" ry="${79.0 * sx}" fill="#fdb6d3"/>` +
    `<g fill="#e2407f">${[-32.5, 32.5].map((dx) => `<ellipse cx="${428 + dx * spread}" cy="${354 + down}" rx="${nr}" ry="${nr * 1.15}"/>`).join('')}</g>` +
    `<g fill="#111"><circle cx="329" cy="${262 - up}" r="${er}"/><circle cx="528" cy="${262 - up}" r="${er}"/></g>`;
};
// A site's share image, made small by Cloudflare's image resizing when the zone has it on (RESIZE=1): `w` pixels
// wide, in the browser's best format. Without it, the image as the site has it.
let RESIZE = false, PAGE_CACHE = 'public, max-age=60';
const artSrc = (base, slug, w) => {
  const path = `/art/${encodeURIComponent(slug)}`;
  if (!RESIZE) return base + path;
  const u = new URL(base);
  return `${u.origin}/cdn-cgi/image/width=${w},quality=80,format=auto${u.pathname.replace(/\/$/, '')}${path}`;
};
const markSvg = (w) => `<svg width="${w}" height="${Math.round((w * PIG_H) / PIG_W)}" viewBox="${PIG_VB}" aria-hidden="true">${pigInner(w < 40)}</svg>`;

function card(r, base, { dark = false, art: artHtml = null } = {}) {
  const bars = sparkDays(r, 28);
  const max = Math.max(...bars, 0.1);
  const art = artHtml ?? (r.image ? `<div class="art"><img src="${esc(artSrc(base, r.slug, 720))}" alt="" decoding="async"></div>` : '');
  return `<article class="card${dark ? ' dark' : ''}${art ? '' : ' plain'}" aria-label="Slopcard for ${esc(host(r.url))}">
  ${art}
  <div class="body">
    <p class="name"><a href="${esc(r.url)}" target="_blank" rel="nofollow ugc noopener">${esc(r.name)}</a></p>
    <p class="url">${esc(host(r.url))}</p>
    <div class="hero">
      <p class="big">${num(r.prompts)}<small>${r.prompts === 1 ? 'prompt' : 'prompts'}</small></p>
      <div class="spark" role="img" aria-label="Agent hours per day, ${esc(span(r.first, r.last))}">
        <div class="bars">${bars.map((v) => `<i${v > 0 ? ` style="height:${Math.max(6, Math.round((v / max) * 100))}%"` : ' class="off"'}></i>`).join('')}</div>
        <div class="ends"><span>${esc(day(sparkFrom(r)))}</span><span>${esc(day(r.last))}</span></div>
      </div>
    </div>
    <dl class="stats"><div><dt>Agent hours</dt><dd>${hrs(r.hours)}</dd></div><div><dt>Days</dt><dd>${num(r.days)}</dd></div><div><dt>Tokens written</dt><dd>${compact(r.tokens_written)}</dd></div></dl>
    <p class="foot"><a class="mark" href="${base}/" target="_top">${markSvg(20)}Slopcard</a><span>${esc(tools(r.tools))} · self-reported</span></p>
  </div>
</article>`;
}

const CARD_CSS = `
.card{--bg:#fff;--fg:#0a0a0a;--q:#44453f;--ln:#e6e6e6;--spark:#1a7f37;--off:#e2e2e2;width:min(360px,100%);border-radius:16px;background:var(--bg);color:var(--fg);overflow:hidden;text-align:left;
  box-shadow:0 0 0 1px rgba(10,10,10,.06),0 1px 1px rgba(10,10,10,.06),0 12px 32px rgba(10,10,10,.14);border:1px solid transparent}
.card.dark{--bg:#0d1117;--fg:#e6edf3;--q:#9198a1;--ln:#30363d;--spark:#3fb950;--off:#30363d;box-shadow:0 0 0 1px rgba(255,255,255,.08),0 12px 32px rgba(0,0,0,.35)}
.card p{margin:0}
.card a{color:inherit;text-decoration:none}
.card .art{position:relative;aspect-ratio:1200/630;background:var(--off);overflow:hidden}
.card .art img{display:block;width:100%;height:100%;object-fit:cover}
.card .art:after{content:"";position:absolute;inset:0;box-shadow:inset 0 -1px 0 var(--ln)}
.card .body{padding:20px 20px 16px}
.card .name{font:700 20px/1.2 var(--sans)}
.card .name a:hover{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px}
.card .url{margin-top:2px;font:400 14px/1.4 var(--mono);color:var(--q);overflow-wrap:anywhere}
.card .hero{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;margin-top:20px}
.card .big{font:700 56px/1 var(--mono);letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.card .big small{display:block;margin-top:6px;font:500 14px/1 var(--sans);letter-spacing:0;color:var(--q)}
.card .spark{flex:1;max-width:160px;min-width:0}
.card .bars{height:56px;display:flex;align-items:flex-end;gap:3px}
.card .bars i{flex:1;min-width:2px;background:var(--spark);border-radius:2px}
.card .bars i.off{height:2px;background:var(--off)}
.card .ends{display:flex;justify-content:space-between;margin-top:6px;font:400 12px/1 var(--mono);color:var(--q)}
.card .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:20px 0 0;padding-top:16px;border-top:1px solid var(--ln)}
.card .stats div{display:flex;flex-direction:column-reverse}
.card .stats dd{margin:0;font:700 17px/1.2 var(--mono);font-variant-numeric:tabular-nums}
.card .stats dt{margin-top:2px;font:400 12px/1.3 var(--sans);color:var(--q)}
.card .foot{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:16px;font:400 12px/1.3 var(--sans);color:var(--q)}
.card .mark{display:inline-flex;align-items:center;gap:6px;font-weight:700;color:var(--fg)}
.card .mark svg{flex:none}
`;

const SLIME = '<svg class="slime" viewBox="0 0 368 110" aria-hidden="true"><g fill="#02ca76"><rect x="0" y="0" width="368" height="24" rx="12"/><rect x="34.5" y="8" width="11" height="30" rx="5.5"/><rect x="89" y="8" width="14" height="52" rx="7"/><rect x="144.5" y="8" width="11" height="22" rx="5.5"/><rect x="207" y="8" width="14" height="64" rx="7"/><rect x="264.5" y="8" width="11" height="34" rx="5.5"/><rect x="311" y="8" width="14" height="48" rx="7"/><circle cx="18" cy="22" r="9"/><circle cx="68" cy="22" r="9"/><circle cx="124" cy="22" r="9"/><circle cx="182" cy="22" r="9"/><circle cx="244" cy="22" r="9"/><circle cx="296" cy="22" r="9"/><circle cx="348" cy="22" r="9"/><path class="drop" d="M214 78 c-6 9 -9 14 -9 18 a9 9 0 0 0 18 0 c0 -4 -3 -9 -9 -18z"/></g><g fill="#fff" opacity=".55"><rect x="22" y="6" width="34" height="4" rx="2"/><rect x="190" y="7" width="20" height="4" rx="2"/><rect x="92" y="24" width="4" height="14" rx="2"/><rect x="210" y="26" width="4" height="22" rx="2"/></g></svg>';

// ---------- pages ----------
const badgeLink = (base, r, dark = false) => `<a class="badge" href="${base}/r/${esc(r.slug)}"><img src="${base}/badge/${esc(r.slug)}.svg${dark ? '?theme=dark' : ''}" alt="Slopcard: ${plural(r.prompts, 'prompt', 'prompts')}, ${plural(r.days, 'day', 'days')}" height="24"></a>`;
const NAV = (base, here = '') => `<nav class="top" aria-label="Slopcard"><a class="mark" href="${base}/">${markSvg(20)}slopcard</a><span class="links"><a href="${base}/"${here === 'home' ? ' aria-current="page"' : ''}>Home</a><a href="${base}/directory"${here === 'directory' ? ' aria-current="page"' : ''}>Directory</a></span></nav>`;
const HEAD = (base, title, desc, path, extra = '', image = `${base}/og.png`) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${base}${path}">
<meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${base}/favicon.svg" type="image/svg+xml">
<link rel="canonical" href="${base}${path}">
${extra}`;

const BASE_CSS = `
:root{--ink:#0a0a0a;--quiet:#44453f;--line:#e6e6e6;--wash:#f6f6f6;--ground:#f3f2ee;--sans:-apple-system,BlinkMacSystemFont,"Inter","Segoe UI",system-ui,sans-serif;--mono:ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,monospace;color-scheme:light}
*{box-sizing:border-box}
html{background:#fff}
body{margin:0;background:#fff;color:var(--ink);font:400 17px/1.55 var(--sans);-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
a{color:inherit;text-decoration-thickness:1px;text-underline-offset:3px}
a:focus-visible,button:focus-visible{outline:2px solid var(--ink);outline-offset:2px;border-radius:4px}
.badge{display:block;line-height:0;border-radius:6px}
.top a{text-decoration:none}
.top .mark{display:inline-flex;align-items:center;gap:6px;font-weight:700}
.top .links{display:flex;gap:20px}
.top .links a{font-weight:500;color:var(--quiet)}
.top .links a:hover,.top .links a[aria-current]{color:var(--ink)}
${CARD_CSS}`;

const SITE_CSS = `
main{max-width:760px;margin:0 auto;padding:32px 24px 64px}
.top{display:flex;align-items:center;justify-content:space-between;height:48px}
.hero{display:flex;align-items:center;justify-content:space-between;gap:24px;margin-top:48px}
.hold{position:relative;flex:none;width:260px;height:340px}
.hold canvas{position:absolute;left:0;bottom:0;image-rendering:pixelated;pointer-events:none}
.held{position:absolute;left:0;bottom:0;width:0;pointer-events:none}
.held-in{position:relative;width:144px;transform:rotate(4deg);transform-origin:0 100%}
.mini{background:#fff;border-radius:12px;overflow:hidden;text-align:center;padding-bottom:20px;box-shadow:0 0 0 1px rgba(10,10,10,.06),0 1px 1px rgba(10,10,10,.06),0 12px 32px rgba(10,10,10,.14)}
.mini .pig{display:grid;place-items:center;height:96px;background:var(--ground)}
.mini .n{margin:12px 0 0;font:700 40px/1 var(--mono);letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.mini .l{margin:4px 0 0;font:500 14px/1 var(--sans);color:var(--quiet)}
.slime{position:absolute;left:-3px;top:calc(100% - 6px);width:calc(100% + 6px);height:auto;overflow:visible}
.slime .drop{animation:drop 3.2s cubic-bezier(.5,0,.9,.6) infinite 1.2s;opacity:0}
@keyframes drop{0%{transform:none;opacity:0}8%{opacity:1}70%{transform:translateY(0);opacity:1}100%{transform:translateY(90px);opacity:0}}
@media (prefers-reduced-motion:reduce){.slime .drop{animation:none;opacity:1}}
.scene{position:relative;height:216px}
.scene canvas{position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated;transform:scaleX(-1)}
h1{margin:0 0 16px;font-size:56px;line-height:1.05;letter-spacing:-.035em;font-weight:700;text-wrap:balance}
.lede{margin:0 0 24px;font-size:19px;color:var(--quiet);text-wrap:pretty}
.button{display:inline-flex;align-items:center;height:44px;padding:0 20px;border-radius:8px;background:var(--ink);color:#fff;font-weight:500;text-decoration:none;transition:transform .15s cubic-bezier(.16,1,.3,1)}
.button:active{transform:scale(.97)}
figure{margin:40px 0 0;padding:40px 24px 48px;background:var(--ground);border-radius:12px;display:flex;flex-direction:column;align-items:center;gap:20px}
hr{margin:48px 0;border:0;border-top:1px solid var(--line)}
h2{margin:0 0 24px;font-size:28px;line-height:1.2;letter-spacing:-.02em;font-weight:700}
.tabs{display:inline-flex;gap:4px;padding:4px;border:1px solid var(--line);border-radius:999px;margin-bottom:32px}
.tabs button{font:inherit;font-size:14px;border:0;background:none;color:var(--quiet);padding:8px 16px;border-radius:999px;cursor:pointer}
.tabs button[aria-selected="true"]{background:var(--wash);color:var(--ink);font-weight:500}
[role="tabpanel"][hidden]{display:none}
ol.steps{list-style:none;margin:0;padding:0;counter-reset:s}
ol.steps>li{counter-increment:s;position:relative;padding:0 0 32px 48px}
ol.steps>li:before{content:counter(s);position:absolute;left:0;top:0;width:28px;height:28px;border-radius:50%;background:var(--ink);color:#fff;font-size:14px;font-weight:500;display:grid;place-items:center}
ol.steps>li:after{content:"";position:absolute;left:13.5px;top:36px;bottom:4px;width:1px;background:var(--line)}
ol.steps>li:last-child:after{display:none}
ol.steps h3{margin:0 0 8px;font-size:19px;font-weight:700;line-height:28px}
ol.steps p{margin:0 0 8px;color:var(--quiet)}
.paste{display:flex;align-items:flex-start;gap:16px;margin:16px 0 8px;padding:16px 16px 16px 20px;border:1px solid var(--line);border-radius:12px}
.paste p,.paste code{flex:1;margin:0;color:var(--ink);font-size:17px;line-height:1.55;overflow-wrap:anywhere}
.paste code{font:14px/1.6 var(--mono)}
.paste [contenteditable]{border-bottom:1px solid #999;padding:0 2px}
.paste [contenteditable]:focus-visible{outline:2px solid var(--ink);outline-offset:2px;border-radius:2px}
.copy{flex:none;font:inherit;font-size:14px;font-weight:500;min-width:72px;padding:8px 16px;border-radius:8px;border:0;background:var(--ink);color:#fff;cursor:pointer}
.copy:active{transform:scale(.97)}
.wall{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:24px 20px}
.wall li{min-width:0}
.tile{display:flex;flex-direction:column;gap:2px;text-decoration:none;color:var(--ink)}
.tile img,.tile .noart{display:block;width:100%;aspect-ratio:1200/630;object-fit:cover;border-radius:12px;background:var(--ground);margin-bottom:8px;outline:1px solid rgba(10,10,10,.1);outline-offset:-1px;transition:transform .2s cubic-bezier(.16,1,.3,1)}
.tile .noart{display:grid;place-items:center}
.tile:active img,.tile:active .noart{transform:scale(.98)}
.tile b{font-weight:700}
.tile .n{font-size:14px;color:var(--quiet);font-variant-numeric:tabular-nums}
.tile .n strong{color:var(--ink);font-weight:700}
.out{font:400 14px/1.5 var(--mono);color:var(--quiet);text-decoration:none;overflow-wrap:anywhere}
.out:hover{text-decoration:underline}
.empty{margin:0;color:var(--quiet)}
dl.facts{margin:0}
dl.facts dt{font-weight:700;margin-top:16px}
dl.facts dt:first-child{margin-top:0}
dl.facts dd{margin:4px 0 0;color:var(--quiet)}
footer.foot{display:flex;justify-content:flex-end;padding:12px 24px 32px}
@media (max-width:640px){.wall{grid-template-columns:1fr 1fr;gap:20px 12px}.hero{flex-direction:column;align-items:flex-start;margin-top:24px}.hold{width:230px;height:280px}.held-in{width:120px}.mini .pig{height:80px}.scene{height:180px}h1{font-size:40px}.lede{font-size:17px}.paste{flex-direction:column}.copy{align-self:flex-start}figure{padding:32px 16px 40px;margin-left:-8px;margin-right:-8px}.wall li{flex-direction:column;align-items:flex-start;gap:4px}}
.intro{margin:48px 0 40px}
`;

// the directory: every listed site's tile
const wallList = (base, wall) => wall.length
  ? `<ul class="wall">${wall.map((r) => `<li><a class="tile" href="${base}/r/${esc(r.slug)}">${r.image ? `<img src="${esc(artSrc(base, r.slug, 640))}" alt="" loading="lazy" decoding="async">` : `<span class="noart">${markSvg(48)}</span>`}<b>${esc(r.name)}</b><span class="n"><strong>${num(r.prompts)}</strong> prompts · ${plural(r.days, 'day', 'days')}</span></a><a class="out" href="${esc(r.url)}" rel="ugc noopener" target="_blank">${esc(host(r.url))}</a></li>`).join('')}</ul>`
  : `<p class="empty">No sites yet. Put the badge on yours and it shows up here.</p>`;

function landing(base, hero, self = null) {
  const ask = 'Read and follow taylor.fyi/slopcard/skill.md to put a slopcard on my site, ';
  return HEAD(base, `${NAME}: proof of slop`, 'A badge that shows how much work went into a site made with AI: the prompts, hours and days, counted from your agents\' own logs.', '/') + `<style>${BASE_CSS}${SITE_CSS}</style>
</head>
<body>
<main>
  ${NAV(base, 'home')}

  <div class="hero">
    <div>
      <h1>Proof of slop</h1>
      <p class="lede">A badge that shows how much work went into a site made with AI: the prompts, hours and days, counted from your agents' own logs.</p>
      <a class="button" href="#how">Get your slopcard</a>
    </div>
    <div class="hold" data-hold role="img" aria-label="Taylor, from taylor.fyi, holds up a slopcard: ${plural((self || hero).prompts, 'prompt', 'prompts')}, dripping slime">
      <div class="held" inert><div class="held-in"><div class="mini"><div class="pig">${markSvg(72)}</div><p class="n">${num((self || hero).prompts)}</p><p class="l">${(self || hero).prompts === 1 ? 'prompt' : 'prompts'}</p></div>${SLIME}</div></div>
      <canvas></canvas>
    </div>
  </div>

  <figure>
    ${badgeLink(base, hero)}
    ${card(hero, base)}
  </figure>

  <hr>

  <h2 id="how">How to get one</h2>
  <div class="tabs" role="tablist" aria-label="How to get a slopcard">
    <button role="tab" id="tab-ai" aria-controls="ai" aria-selected="true">With your AI</button>
    <button role="tab" id="tab-hand" aria-controls="hand" aria-selected="false" tabindex="-1">By hand</button>
  </div>

  <section id="ai" role="tabpanel" aria-labelledby="tab-ai">
    <ol class="steps">
      <li>
        <h3>Copy this to your AI</h3>
        <p>Claude Code or Codex, in the folder your site was built in. Change the site to yours.</p>
        <div class="paste">
          <p id="ask">${esc(ask)}<span contenteditable="true" spellcheck="false" id="site" role="textbox" aria-label="Your site">yoursite.com</span>.</p>
          <button class="copy" type="button" data-copy="ask">Copy</button>
        </div>
      </li>
      <li>
        <h3>Check the numbers</h3>
        <p>It reads your agents' logs, shows you exactly what it will send, and asks before sending.</p>
      </li>
      <li>
        <h3>Put the badge on your site</h3>
        <p>It adds the badge to your footer and, if you say yes, a note so your agents update it every time they deploy. Once the badge is live, your site joins <a href="${base}/directory">the directory</a>.</p>
      </li>
    </ol>
  </section>

  <section id="hand" role="tabpanel" aria-labelledby="tab-hand" hidden>
    <ol class="steps">
      <li>
        <h3>Get the counter</h3>
        <p>It needs Node 18 or newer. Run this in your site's folder:</p>
        <div class="paste">
          <code id="get">mkdir -p ~/.slopcard &amp;&amp; curl -fsSL ${esc(base)}/slopcard.mjs -o ~/.slopcard/slopcard.mjs &amp;&amp; node ~/.slopcard/slopcard.mjs</code>
          <button class="copy" type="button" data-copy="get">Copy</button>
        </div>
      </li>
      <li>
        <h3>Send your slopcard</h3>
        <p>It shows exactly what it will send and asks first.</p>
        <div class="paste">
          <code id="send">node ~/.slopcard/slopcard.mjs submit --url https://yoursite.com</code>
          <button class="copy" type="button" data-copy="send">Copy</button>
        </div>
      </li>
      <li>
        <h3>Paste the badge</h3>
        <p>It prints one line of HTML. Put it in your footer. Run the send step again after more work to update your numbers.</p>
      </li>
    </ol>
  </section>


  <hr>

  <h2>What it reads and sends</h2>
  <dl class="facts">
    <dt>It reads your agents' logs, on your computer</dt>
    <dd>Claude Code and Codex keep a log of every session. It counts only the work that touched your site's folder.</dd>
    <dt>It sends counts, nothing else</dt>
    <dd>How many prompts, hours, days and tokens. Never what you typed, your code or file names.</dd>
    <dt>It's self-reported</dt>
    <dd>Anyone could edit their numbers before sending. A site joins the directory only once its badge is live on it.</dd>
  </dl>

</main>
<div class="scene" data-scene role="img" aria-label="Taylor walks in, drops to all fours and eats out of a trough of slop that little Clawds keep bringing"><canvas></canvas></div>
${self ? `<footer class="foot">${badgeLink(base, self)}</footer>` : ''}
<script async src="${base}/embed.js"></script>
<script defer src="${base}/scene.js"></script>
<script>
// tabs
const tabs = [...document.querySelectorAll('[role="tab"]')];
function pick(t, focus) {
  for (const x of tabs) {
    const on = x === t;
    x.setAttribute('aria-selected', on);
    x.tabIndex = on ? 0 : -1;
    document.getElementById(x.getAttribute('aria-controls')).hidden = !on;
  }
  if (focus) t.focus();
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => pick(t));
  t.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (d) { e.preventDefault(); pick(tabs[(i + d + tabs.length) % tabs.length], true); }
  });
});
// copy
for (const b of document.querySelectorAll('.copy')) {
  b.addEventListener('click', async () => {
    const text = document.getElementById(b.dataset.copy).innerText.trim();
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; }
    catch { b.textContent = 'Select it'; }
    setTimeout(() => (b.textContent = 'Copy'), 1600);
  });
}
const site = document.getElementById('site');
site.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); site.blur(); } });
</script>
</body>
</html>`;
}

function directory(base, wall) {
  return HEAD(base, `${NAME}: the directory`, 'Sites made with AI that show their slopcard: the prompts, hours and days behind each one.', '/directory') + `<style>${BASE_CSS}${SITE_CSS}</style>
</head>
<body>
<main>
  ${NAV(base, 'directory')}
  <div class="intro">
    <h1>Directory</h1>
    <p class="lede">Sites made with AI that show their slopcard. A site joins once its badge is live on it.</p>
  </div>
  ${wallList(base, wall)}
</main>
</body>
</html>`;
}

function cardPage(base, r, embed = false, dark = false) {
  if (embed) return HEAD(base, r.name, '', `/r/${r.slug}`, '<meta name="robots" content="noindex">') + `<style>${BASE_CSS}
html,body{background:transparent;min-height:100%}
main{min-height:100dvh;display:flex;justify-content:center;align-items:flex-start;padding:72px 16px 48px}
.card{visibility:hidden;transform-origin:0 0}
.ghost{position:fixed;left:0;top:0;display:none;pointer-events:none;transform-origin:0 0}
</style>
</head>
<body>
<main>${card(r, base, { dark })}</main>
<img class="ghost" alt="">
<script>
// The modal around this page says where the badge was clicked; the card grows out of it, and shrinks back on close.
const card = document.querySelector('.card'), ghost = document.querySelector('.ghost');
const MOVE = 'cubic-bezier(0.77, 0, 0.175, 1)', OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const say = (what) => parent !== window && parent.postMessage({ slopcard: what }, '*');
let from = null, shown = false;
function keys(f) {
  if (!f || still) return null;
  const R = card.getBoundingClientRect(), s = f.w / R.width;
  return [
    { transform: 'translate(' + (f.x - R.left) + 'px,' + (f.y - R.top) + 'px) scale(' + s + ')', clipPath: 'inset(0 0 ' + Math.max(0, R.height - f.h / s) + 'px 0 round ' + 6 / s + 'px)' },
    { transform: 'none', clipPath: 'inset(0 0 0 0 round 16px)' },
  ];
}
function putGhost(f) {
  ghost.src = f.src;
  ghost.style.width = f.w + 'px';
  ghost.style.height = f.h + 'px';
  ghost.style.transform = 'translate(' + f.x + 'px,' + f.y + 'px)';
  ghost.style.display = 'block';
}
function grow(f) {
  if (shown) return;
  shown = true;
  from = f && f.w ? f : null;
  card.style.visibility = 'visible';
  const k = keys(from);
  if (!k) { card.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: still ? 150 : 220, easing: OUT }); return; }
  putGhost(from);
  ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
  card.animate(k, { duration: 460, easing: MOVE });
}
async function shrink() {
  const k = keys(from);
  if (!k) {
    await card.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.96)' }], { duration: 150, easing: 'ease-out', fill: 'forwards' }).finished;
  } else {
    putGhost(from);
    ghost.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], { duration: 320, fill: 'forwards' });
    await card.animate([k[1], k[0]], { duration: 320, easing: MOVE, fill: 'forwards' }).finished;
  }
  say('shrunk');
}
addEventListener('message', (e) => {
  if (e.source !== parent || !e.data) return;
  if (e.data.grow !== undefined) grow(e.data.grow);
  if (e.data.shrink) shrink();
});
// a click outside the card, or Escape, asks the modal to close
document.addEventListener('click', (e) => { if (!card.contains(e.target)) say('close'); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') say('close'); });
requestAnimationFrame(() => say('ready'));
setTimeout(() => grow(null), 1500); // opened on its own: just show it
</script>
</body>
</html>`;
  const title = `${r.name}: ${plural(r.prompts, 'prompt', 'prompts')}, ${plural(r.days, 'day', 'days')}`;
  const desc = `The slopcard for ${host(r.url)}: ${num(r.prompts)} prompts, ${hrs(r.hours)} agent hours and ${num(r.days)} days with ${tools(r.tools)}.`;
  const noindex = r.listed === 0 ? '<meta name="robots" content="noindex">' : '';
  return HEAD(base, title, desc, `/r/${r.slug}`, noindex, r.image ? `${base}/art/${esc(r.slug)}` : `${base}/og.png`) + `<style>${BASE_CSS}
html,body{background:var(--ground)}
main{min-height:100dvh;display:flex;flex-direction:column;align-items:center;padding:24px 16px 64px}
.top{width:min(360px,100%);height:48px;display:flex;align-items:center;justify-content:space-between;margin-bottom:24px}
.under{width:min(360px,100%);margin-top:20px;text-align:center;font-size:14px;color:var(--quiet)}
.under p{margin:0 0 6px}
.under a{font-weight:500;color:var(--ink)}
</style>
</head>
<body>
<main>
  ${NAV(base)}
  ${card(r, base)}
  <div class="under">
    ${r.listed === 0 ? `<p>${esc(host(r.url))} doesn't show this badge yet.</p>` : ''}
    <p><a href="${base}/">Get a slopcard for your site</a></p>
  </div>
</main>
</body>
</html>`;
}

function notFound(base) {
  return HEAD(base, 'No slopcard here', 'This slopcard does not exist.', '/') + `<style>${BASE_CSS}
main{max-width:760px;margin:0 auto;padding:32px 24px 96px}h1{font-size:28px;margin:48px 0 8px}p{color:var(--quiet);margin:0}</style></head>
<body><main>${NAV(base)}<h1>No slopcard here</h1><p>Check the link, or <a href="${base}/">get a slopcard for your site</a>.</p></main></body></html>`;
}

// ---------- the badge ----------
// GitHub-badge height (20px): the slopcard mark, the prompts, and one bar per day of agent hours.
// Monospace with a forced text length, so it's the same width in every font.
// The chart starts at the first day of work, or a week before the last, whichever is earlier: a card for a site
// built in a day or two shows the quiet days around it instead of one bar across the whole chart.
function sparkFrom(r) {
  const d = new Date(r.last + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - 6);
  const week = d.toISOString().slice(0, 10);
  return week < r.first ? week : r.first;
}

function sparkDays(r, most = 16) {
  const hours = [];
  const end = new Date(r.last + 'T12:00:00Z');
  for (let d = new Date(sparkFrom(r) + 'T12:00:00Z'); d <= end && hours.length < 3700; d.setUTCDate(d.getUTCDate() + 1)) {
    hours.push((r.by_day || {})[d.toISOString().slice(0, 10)]?.hours || 0);
  }
  if (hours.length <= most) return hours;
  // long builds: add days up into at most `most` bars
  const bars = Array(most).fill(0);
  hours.forEach((h, i) => { bars[Math.floor((i * most) / hours.length)] += h; });
  return bars;
}

// Text widths for the badge (system sans at 13px, measured in Chrome): bold for the number, medium for the word.
// textLength holds them, so the badge is the same width in every font.
const W = {
  b: { 0: 8.82, 1: 6.58, 2: 8.28, 3: 8.62, 4: 8.85, 5: 8.55, 6: 8.81, 7: 7.78, 8: 8.94, 9: 8.81, ',': 4.44 },
  m: { ' ': 3.48, p: 8.02, r: 5.11, o: 7.73, m: 11.5, t: 4.86, s: 6.91 },
};
const width = (str, t) => [...str].reduce((a, ch) => a + (W[t][ch] || 7.5), 0);

// One badge: a cream pill, and its dark twin for dark sites (?theme=dark).
const PILL = { light: { bg: '#f3f1ec', fg: '#1c1c1c' }, dark: { bg: '#24262b', fg: '#f3f1ec' } };

function badge(r, dark) {
  const c = PILL[dark ? 'dark' : 'light'];
  const n = num(r.prompts), word = ` ${r.prompts === 1 ? 'prompt' : 'prompts'}`;
  const nw = Math.round(width(n, 'b') * 10) / 10, ww = Math.round(width(word, 'm') * 10) / 10;
  const alt = `Slopcard: ${plural(r.prompts, 'prompt', 'prompts')}, ${plural(r.days, 'day', 'days')}`;
  const font = 'font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif" font-size="13"';
  const w = Math.ceil(33 + nw + ww + 12);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="24" viewBox="0 0 ${w} 24" role="img" aria-label="${esc(alt)}">
<title>${esc(alt)}</title>
<rect width="${w}" height="24" rx="12" fill="${c.bg}"/><svg x="9" y="${((24 - (18 * PIG_H) / PIG_W) / 2).toFixed(1)}" width="18" height="${((18 * PIG_H) / PIG_W).toFixed(1)}" viewBox="${PIG_VB}">${pigInner(true)}</svg><text x="33" y="16.5" fill="${c.fg}" ${font} font-weight="700" textLength="${nw}" lengthAdjust="spacing">${n}</text><text x="${33 + nw}" y="16.5" fill="${c.fg}" ${font} font-weight="500" textLength="${ww}" lengthAdjust="spacing" xml:space="preserve">${word}</text>
</svg>`;
}

// ---------- submit ----------
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const fin = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

function cleanUrl(u, dev = false) {
  if (typeof u !== 'string' || u.length > 300) return null;
  let x;
  try { x = new URL(u); } catch { return null; }
  if (dev && x.protocol === 'http:' && (x.hostname === '127.0.0.1' || x.hostname === 'localhost')) return `http://${x.host}${x.pathname.replace(/\/+$/, '')}`;
  if (x.protocol !== 'https:' || x.username || x.password || x.port) return null;
  const h = x.hostname.toLowerCase();
  if (!h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':') || h.endsWith('.local') || h === 'localhost') return null;
  const path = x.pathname.replace(/\/+$/, '');
  return `https://${h}${path}`;
}

function slugFor(url) {
  const s = host(url).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return RESERVED.has(s) ? s + '-site' : s || 'site';
}

function check(p, dev = false) {
  if (!p || typeof p !== 'object') return 'Send JSON.';
  const url = cleanUrl(p.url, dev);
  if (!url) return 'The site needs an https address, like https://yoursite.com.';
  if (!int(p.prompts, 0, 1e6) || !int(p.days, 1, 3660) || !fin(p.hours, 0, 24 * 3660) || !int(p.tokens_written, 0, 1e12)) return 'Those numbers are out of range.';
  if (!DATE.test(p.first) || !DATE.test(p.last) || p.first > p.last) return 'The dates are off.';
  const today = new Date(Date.now() + 36e5 * 26).toISOString().slice(0, 10);
  if (p.last > today || p.first < '2020-01-01') return 'The dates are off.';
  if (!p.by_day || typeof p.by_day !== 'object' || Array.isArray(p.by_day)) return 'Missing the days.';
  const days = Object.entries(p.by_day);
  if (days.length !== p.days) return 'The days don\'t add up.';
  let sumP = 0, sumH = 0;
  for (const [d, v] of days) {
    if (!DATE.test(d) || d < p.first || d > p.last || !v || !int(v.prompts, 0, 1e5) || !fin(v.hours, 0, 24)) return 'The days don\'t add up.';
    sumP += v.prompts; sumH += v.hours;
  }
  if (sumP !== p.prompts) return 'The prompts don\'t add up.';
  if (p.hours > sumH + 0.05 * p.days + 0.1 || p.hours < sumH - 0.05 * p.days - 0.1) return 'The hours don\'t add up.';
  if (p.hours > p.days * 24) return 'The hours don\'t add up.';
  const tools = Array.isArray(p.tools) ? p.tools.filter((t) => t in TOOLS) : [];
  const name = typeof p.name === 'string' ? p.name.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 60) : '';
  const by_day = Object.fromEntries(days.sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, v]) => [d, { prompts: v.prompts, hours: Math.round(v.hours * 10) / 10 }]));
  return { url, name: name || host(url), prompts: p.prompts, hours: Math.round(p.hours * 10) / 10, days: p.days, tokens_written: p.tokens_written, first: p.first, last: p.last, tools, by_day };
}

// Does the site show its badge? Read the start of its page and look for the slopcard link,
// and pick up its share image (og:image) for the top of the card.
async function look(env, url, slug) {
  const out = { read: false, listed: false, image: null };
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'Slopcard badge check (+https://taylor.fyi/slopcard)' }, redirect: 'follow', signal: AbortSignal.timeout(6000) });
    if (!res.ok || !res.body) return out;
    out.read = true;
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let text = '', bytes = 0;
    while (bytes < 2e6) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      text += dec.decode(value, { stream: true });
      if (text.includes(`/r/${slug}"`) || text.includes(`/badge/${slug}.svg`)) { out.listed = true; break; }
    }
    reader.cancel().catch(() => {});
    const m = text.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*>/i);
    const c = m && m[0].match(/content=["']([^"']+)["']/i);
    if (c) {
      const img = new URL(c[1].replace(/&amp;/g, '&'), res.url || url);
      if (img.protocol === 'https:' && img.href.length < 500) out.image = img.href;
    }
  } catch {}
  return out;
}

// The card's picture: the site's own share image, fetched here so pages only load from this origin.
async function art(env, slug) {
  const r = await getCard(env, slug);
  if (!r || !r.image || (slug !== 'example' && r.listed !== 1)) return new Response('Not found', { status: 404 });
  try {
    const res = await fetch(r.image, { headers: { 'user-agent': 'Slopcard (+https://taylor.fyi/slopcard)' }, cf: { cacheTtl: 86400, cacheEverything: true }, signal: AbortSignal.timeout(8000) });
    const type = res.headers.get('content-type') || '';
    const size = +(res.headers.get('content-length') || 0);
    if (!res.ok || !res.body || !/^image\/(png|jpeg|webp|gif|avif)/.test(type) || size > 8e6) return new Response('Not found', { status: 404 });
    // count the bytes as they stream, whatever the header said
    let seen = 0;
    const capped = res.body.pipeThrough(new TransformStream({ transform(chunk, ctl) { seen += chunk.byteLength; if (seen > 8e6) ctl.error(new Error('too big')); else ctl.enqueue(chunk); } }));
    return new Response(capped, { headers: { 'content-type': type, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

async function submit(req, env, base) {
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  const D = await db(env);
  const now = Math.floor(Date.now() / 1000);
  const recent = await D.prepare('SELECT COUNT(*) AS n FROM hits WHERE ip = ? AND ts > ?').bind(ip, now - 3600).first();
  if (recent && recent.n >= 20) return json({ error: 'Too many sends from here. Try again in an hour.' }, 429);
  await D.batch([D.prepare('INSERT INTO hits (ip, ts) VALUES (?, ?)').bind(ip, now), D.prepare('DELETE FROM hits WHERE ts < ?').bind(now - 86400)]);

  const raw = await req.text();
  if (raw.length > 200000) return json({ error: 'Too big.' }, 413);
  let p;
  try { p = JSON.parse(raw); } catch { return json({ error: 'Send JSON.' }, 400); }
  const r = check(p, env.DEV === '1');
  if (typeof r === 'string') return json({ error: r }, 400);

  // One card per site and key. Someone else's card for the same site gets its own address,
  // and only the one the site's own page shows is ever listed.
  const key = req.headers.get('x-slopcard-key');
  const old = key ? await D.prepare('SELECT slug FROM cards WHERE url = ? AND key_hash = ?').bind(r.url, await sha256(key)).first() : null;
  let slug, newKey = null;
  if (old) {
    slug = old.slug;
  } else {
    const made = await D.prepare('SELECT COUNT(*) AS n FROM cards WHERE created > ?').bind(new Date(Date.now() - 864e5).toISOString()).first();
    if (made && made.n >= 500) return json({ error: 'Too many new slopcards today. Try again tomorrow.' }, 429);
    slug = slugFor(r.url);
    for (let i = 2; await D.prepare('SELECT 1 FROM cards WHERE slug = ?').bind(slug).first(); i++) slug = `${slugFor(r.url).slice(0, 56)}-${i}`;
    newKey = [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  const seen = await look(env, r.url, slug);
  const was = old ? await D.prepare('SELECT listed, image FROM cards WHERE slug = ?').bind(slug).first() : null;
  if (!seen.read && was) { seen.listed = !!was.listed; seen.image = was.image; } // couldn't read the page this time: keep what we had
  const listed = seen.listed ? 1 : 0;
  const ts = new Date().toISOString();
  if (old) {
    await D.prepare(`UPDATE cards SET name=?, prompts=?, hours=?, days=?, tokens_written=?, first=?, last=?, by_day=?, tools=?, listed=?, updated=?, image=? WHERE slug=?`)
      .bind(r.name, r.prompts, r.hours, r.days, r.tokens_written, r.first, r.last, JSON.stringify(r.by_day), JSON.stringify(r.tools), listed, ts, seen.image, slug).run();
  } else {
    await D.prepare(`INSERT INTO cards (slug, url, name, key_hash, prompts, hours, days, tokens_written, first, last, by_day, tools, listed, created, updated, image) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(slug, r.url, r.name, await sha256(newKey), r.prompts, r.hours, r.days, r.tokens_written, r.first, r.last, JSON.stringify(r.by_day), JSON.stringify(r.tools), listed, ts, ts, seen.image).run();
  }
  return json({ slug, page: `${base}/r/${slug}`, badge: `${base}/badge/${slug}.svg`, listed: !!listed, ...(newKey ? { key: newKey } : {}) });
}

// A badge loading on its own site lists the site: the first time an unlisted card's badge is fetched from a page on
// the card's own host, read the card's page and list it if the badge is there. The Referer only starts the check
// (anyone can fake one); the page itself decides. At most one check an hour per card.
const bare = (h) => h.replace(/^www\./, '');
async function badgeSeen(env, r, req) {
  let from;
  try { from = new URL(req.headers.get('referer') || ''); } catch { return; }
  if (bare(from.hostname) !== bare(new URL(r.url).hostname)) return;
  const D = await db(env), now = Date.now();
  const claim = await D.prepare('UPDATE cards SET checked = ? WHERE slug = ? AND listed = 0 AND (checked IS NULL OR checked < ?)').bind(now, r.slug, now - 3600e3).run();
  if (!claim.meta.changes) return;
  const seen = await look(env, r.url, r.slug);
  if (seen.listed) await D.prepare('UPDATE cards SET listed = 1, image = COALESCE(?, image) WHERE slug = ?').bind(seen.image, r.slug).run();
}

// ---------- routing ----------
export default {
  async fetch(req, env, ctx) {
    RESIZE = env.RESIZE === '1';
    PAGE_CACHE = env.DEV === '1' ? 'no-store' : 'public, max-age=60'; // (on this computer, every load is fresh)
    const url = new URL(req.url);
    const base = (env.BASE || url.origin).replace(/\/$/, '');
    const p = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (p === '/api/submit') {
        if (req.method !== 'POST') return json({ error: 'POST only.' }, 405);
        return await submit(req, env, base);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return json({ error: 'GET only.' }, 405);
      if (p === '/') {
        const D = await db(env);
        const real = await D.prepare('SELECT * FROM cards WHERE url = ? AND listed = 1 ORDER BY updated DESC LIMIT 1').bind(EXAMPLE.url).first();
        const hero = real ? { ...real, by_day: JSON.parse(real.by_day), tools: JSON.parse(real.tools) } : EXAMPLE;
        // (Slopcard's own slopcard, in the footer like everyone else's, once it has one)
        const own = await D.prepare('SELECT * FROM cards WHERE url = ? ORDER BY updated DESC LIMIT 1').bind(base).first();
        const self = own ? { ...own, by_day: JSON.parse(own.by_day), tools: JSON.parse(own.tools) } : null;
        return html(landing(base, hero, self), 200, { 'cache-control': PAGE_CACHE });
      }
      if (p === '/directory') {
        const { results } = await (await db(env)).prepare('SELECT slug, name, url, prompts, days, image FROM cards WHERE listed = 1 GROUP BY url HAVING updated = MAX(updated) ORDER BY updated DESC LIMIT 100').all();
        return html(directory(base, (results || []).filter((r) => r.url !== EXAMPLE.url)), 200, { 'cache-control': PAGE_CACHE });
      }
      let m = p.match(/^\/r\/([a-z0-9-]{1,64})$/);
      if (m) {
        const r = await getCard(env, m[1]);
        return r ? html(cardPage(base, r, url.searchParams.has('embed'), url.searchParams.get('theme') === 'dark'), 200, { 'cache-control': PAGE_CACHE }) : html(notFound(base), 404);
      }
      m = p.match(/^\/badge\/([a-z0-9-]{1,64})\.svg$/);
      if (m) {
        const r = await getCard(env, m[1]);
        if (!r) return new Response('Not found', { status: 404 });
        if (r.slug !== 'example' && r.listed !== 1) ctx.waitUntil(badgeSeen(env, r, req).catch((e) => console.error(e)));
        return new Response(badge(r, url.searchParams.get('theme') === 'dark'), {
          headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'public, max-age=600', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'x-content-type-options': 'nosniff' },
        });
      }
      m = p.match(/^\/art\/([a-z0-9-]{1,64})$/);
      if (m) return await art(env, m[1]);
      m = p.match(/^\/api\/r\/([a-z0-9-]{1,64})$/);
      if (m) {
        const r = await getCard(env, m[1]);
        if (!r) return json({ error: 'No slopcard here.' }, 404);
        const { key_hash, ...pub } = r;
        return json(pub);
      }
      return env.ASSETS.fetch(req);
    } catch (e) {
      console.error(e);
      return p.startsWith('/api/') ? json({ error: 'Something broke on our side. Nothing was saved. Try again.' }, 500) : html(notFound(base), 500);
    }
  },
};
