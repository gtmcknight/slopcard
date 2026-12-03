// Slopcard: opens a slopcard badge as a card, on the site that shows it.
// Use: <a href="https://taylor.fyi/slopcard/r/your-site"><img src=".../badge/your-site.svg" ...></a>
//      <script async src="https://taylor.fyi/slopcard/embed.js"></script>
// Without this script (or in a README) the badge is a plain link to the slopcard page.
//
// The badge grows into the card, right where it sits, and the card settles in the middle of the screen.
// Closing shrinks it back into the badge. Reduced motion gets fades. If the card can't load (offline, or the site's
// policy blocks frames), the click goes to the card's page instead.
(() => {
  if (window.__slopcard) return;
  window.__slopcard = true;
  const BASE = ((document.currentScript && document.currentScript.src) || '').replace(/\/embed\.js(\?.*)?$/, '') || 'https://taylor.fyi/slopcard';
  const ORIGIN = new URL(BASE).origin;
  const OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';

  // press and focus for the badge itself (badge links only)
  const css = document.createElement('style');
  // (a badge link holds just its image; directory tiles and other links are left alone)
  const B = `a[href^="${BASE}/r/"]:has(>img:only-child)`;
  css.textContent = `${B}{display:inline-block;vertical-align:middle;border-radius:12px;-webkit-tap-highlight-color:transparent}
${B}>img{display:block;transition:transform .16s ${OUT},filter .16s ease}
@media (hover:hover) and (pointer:fine){${B}:hover>img{filter:brightness(.96)}}
${B}:active>img{transform:scale(.97)}
${B}:focus-visible{outline:2px solid currentColor;outline-offset:2px}`;
  document.head.appendChild(css);

  let dialog, frame, closeBtn, last, lastImg, scroll, state = 'shut', waiters = {};
  const wait = (what, ms) => new Promise((r) => { waiters[what] = r; setTimeout(() => r(false), ms); });

  function build() {
    const host = document.createElement('div');
    host.setAttribute('data-slopcard-modal', '');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      dialog{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;overflow:hidden;color-scheme:light}
      dialog::backdrop{background:rgba(10,10,10,.5);transition:opacity .24s ${OUT}}
      dialog.out::backdrop{opacity:0;transition-duration:.18s}
      iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;color-scheme:light}
      button{position:fixed;top:12px;right:12px;z-index:2;width:44px;height:44px;display:grid;place-items:center;border:0;border-radius:50%;background:#fff;color:#0a0a0a;cursor:pointer;
        box-shadow:0 0 0 1px rgba(10,10,10,.06),0 1px 1px rgba(10,10,10,.06),0 2px 6px rgba(10,10,10,.08);transition:transform .16s ${OUT},opacity .2s ${OUT}}
      button:active{transform:scale(.97)}
      button:focus-visible{outline:2px solid #fff;outline-offset:2px}
      dialog.out button{opacity:0}
      svg{width:18px;height:18px}
    </style>
    <dialog aria-label="Slopcard">
      <iframe title="Slopcard"></iframe>
      <button type="button" aria-label="Close slopcard"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </dialog>`;
    document.body.appendChild(host);
    dialog = root.querySelector('dialog');
    frame = root.querySelector('iframe');
    closeBtn = root.querySelector('button');
    closeBtn.addEventListener('click', close);
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    addEventListener('message', (e) => {
      if (e.origin !== ORIGIN || !frame || e.source !== frame.contentWindow || !e.data) return;
      const what = e.data.slopcard;
      if (what === 'close') close();
      if (waiters[what]) { waiters[what](true); delete waiters[what]; }
    });
  }

  async function open(a) {
    if (state !== 'shut') return;
    state = 'opening';
    if (!dialog) build();
    last = a;
    lastImg = a.querySelector('img');
    // the card opens in the badge's own colours: pinned by ?theme, or else the visitor's light or dark mode
    const pin = lastImg && (lastImg.src.match(/[?&]theme=(light|dark)/) || [])[1];
    const dark = (pin ? pin === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches) ? '&theme=dark' : '';
    const ready = wait('ready', 3000);
    frame.src = a.href.split('#')[0] + (a.href.includes('?') ? '&' : '?') + 'embed' + dark;
    scroll = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    dialog.classList.add('out');
    dialog.showModal();
    closeBtn.focus({ preventScroll: true });
    requestAnimationFrame(() => dialog.classList.remove('out'));
    if (!(await ready)) {
      dialog.close();
      document.documentElement.style.overflow = scroll;
      frame.src = 'about:blank';
      state = 'shut';
      location.href = a.href;
      return;
    }
    const r = lastImg && lastImg.getBoundingClientRect();
    const from = r && r.width ? { x: r.left, y: r.top, w: r.width, h: r.height, src: lastImg.currentSrc || lastImg.src } : null;
    frame.contentWindow.postMessage({ grow: from }, ORIGIN);
    if (from) lastImg.style.visibility = 'hidden'; // the card takes its place
    state = 'open';
  }

  async function close() {
    if (state !== 'open') return;
    state = 'closing';
    const shrunk = wait('shrunk', 700);
    frame.contentWindow.postMessage({ shrink: true }, ORIGIN);
    await shrunk;
    if (lastImg) lastImg.style.visibility = '';
    dialog.classList.add('out');
    await new Promise((r) => setTimeout(r, 180));
    dialog.close();
    dialog.classList.remove('out');
    document.documentElement.style.overflow = scroll;
    frame.src = 'about:blank';
    if (last) last.focus({ preventScroll: true });
    state = 'shut';
  }

  // (a page whose policy blocks the frame says so at once: don't wait out the timer)
  document.addEventListener('securitypolicyviolation', (e) => { if (e.blockedURI.startsWith(ORIGIN) && waiters.ready) waiters.ready(false); });

  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!a.href.startsWith(BASE + '/r/') || typeof HTMLDialogElement !== 'function') return;
    e.preventDefault();
    open(a);
  });
})();
