#!/usr/bin/env node
// Slopcard: count the work behind a site from your coding agents' own logs. Proof of slop.
//
//   npx slopcard              count this repo's agent work
//   npx slopcard submit       count, show what will be sent, send it, print the badge
//   npx slopcard badge        print the badge snippet again
//   npx slopcard hook         send the new counts on every git push (--off to stop)
//
// The first send writes slopcard.json in the repo: the site's address and card, no counts. Commit it. Later sends (the
// git hook's) read it and leave it as it is.
//
// Reads Claude Code logs (~/.claude/projects) and Codex logs (~/.codex/sessions) on this machine.
// Keeps counts only. No prompt text, file names or code ever leave this machine.
// Claude Code deletes old logs, so every run banks per-session counts in ~/.slopcard first.
// Every run also leaves a copy of this file at ~/.slopcard/slopcard.mjs: the git hook and the AGENTS.md note run that
// fixed copy, never whatever is newest on npm.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const NAME = 'Slopcard';
const BASE = (process.env.SLOPCARD_BASE || 'https://taylor.fyi/slopcard').replace(/\/$/, '');
const HOME = os.homedir();
const STORE = process.env.SLOPCARD_DIR || path.join(HOME, '.slopcard');
const GAP = 30 * 60; // a pause longer than this is waiting, not working
const VERSION = 1;
const BANK_VERSION = 2; // 2: a turn counts only for the folder it touched most

// ---------- where ----------
// The repo's top folder. But a folder the repo around it doesn't track (a project kept inside a bigger repo, never
// added to it) is its own project: measure that folder, not the whole repo.
function repoRoot() {
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    const top = git('rev-parse', '--show-toplevel');
    const first = path.relative(fs.realpathSync(top), fs.realpathSync(process.cwd())).split(path.sep)[0];
    if (!first || first.startsWith('..')) return top;
    let tracked = true;
    try { tracked = !!git('-C', top, 'ls-tree', '--name-only', 'HEAD', '--', first); } catch { /* no commits yet */ }
    return tracked ? top : path.join(top, first);
  } catch {
    return process.cwd();
  }
}

function listFiles(dir, test, depth) {
  const out = [];
  const walk = (d, n) => {
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && n > 0) walk(p, n - 1);
      else if (e.isFile() && test(p)) out.push(p);
    }
  };
  walk(dir, depth);
  return out;
}

// ---------- does this text touch the repo? ----------
function makeMatcher(root) {
  const name = path.basename(root);
  const parent = path.dirname(root);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // --also: folders beside this one that belong to it, or names it had before a rename
  const alsoNames = ALSO;
  const names = [name, ...alsoNames];
  const roots = names.map((n) => path.join(parent, n));
  // the repo's path as agents write it: /Users/me/x, ~/x, $HOME/x
  const forms = [];
  for (const r of roots) {
    forms.push(r);
    if (r.startsWith(HOME + path.sep)) {
      const rest = r.slice(HOME.length);
      forms.push('~' + rest, '$HOME' + rest, '${HOME}' + rest);
    }
  }
  const any = names.map(esc).join('|');
  const abs = new RegExp('(?:' + forms.map(esc).join('|') + ')(?![\\w.-])');
  const rel = new RegExp('(?:^|[\\s"\'(=:;&|`])(?:\\./)?(?:' + any + ')/');
  const cd = new RegExp('\\bcd\\s+(?:\\./)?(?:' + any + ')(?![\\w.-])');
  const inside = (cwd) => !!cwd && roots.some((r) => cwd === r || cwd.startsWith(r + path.sep));
  // Every folder beside this one (when agents work from the parent folder, a turn can touch several):
  // a turn counts for this site only when this is the folder it touched most.
  const SKIP = new Set(['node_modules', 'dist', 'build', 'tmp', 'public', 'src', 'docs', 'tools', 'data', 'scripts', 'test', 'tests']);
  let siblings = new Set();
  try { siblings = new Set(fs.readdirSync(parent, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name)).map((e) => e.name)); } catch {}
  const mine = (f) => names.includes(f);
  const pforms = [parent];
  if (parent.startsWith(HOME + path.sep)) {
    const rest = parent.slice(HOME.length);
    pforms.push('~' + rest, '$HOME' + rest, '${HOME}' + rest);
  }
  const absAny = new RegExp('(?:' + pforms.map(esc).join('|') + ')/([A-Za-z0-9][\\w.-]*)', 'g');
  const relAny = /(?:^|[\s"'(=:;&|`])(?:\.\/)?([A-Za-z0-9][\w.-]*)\//g;
  const cdAny = /\bcd\s+(?:\.\/)?([A-Za-z0-9][\w.-]*)(?![\w.-])/g;
  const folders = (text, cwd) => {
    const f = new Set();
    for (const x of text.matchAll(absAny)) if (siblings.has(x[1]) || mine(x[1])) f.add(x[1]);
    if (cwd === parent) {
      for (const x of text.matchAll(relAny)) if (siblings.has(x[1]) || mine(x[1])) f.add(x[1]);
      for (const x of text.matchAll(cdAny)) if (siblings.has(x[1]) || mine(x[1])) f.add(x[1]);
    }
    return f;
  };
  return {
    name, root, parent, folders,
    // a session started inside another folder beside this one belongs to that folder
    elsewhere: (cwd) => !!cwd && cwd.startsWith(parent + path.sep) && !inside(cwd) && siblings.has(cwd.slice(parent.length + 1).split(path.sep)[0]),
    // is this turn mostly about this site? (a tie goes to the folder the turn touched first)
    mostly(hits) {
      let me = 0, myFirst = Infinity, i = 0;
      const others = [];
      for (const [f, n] of hits) {
        if (mine(f)) { me += n; myFirst = Math.min(myFirst, i); } else others.push([n, i]);
        i++;
      }
      if (!me) return false;
      return others.every(([n, j]) => n < me || (n === me && myFirst < j));
    },
    // the file must name the repo's path, or run from its parent folder and name the repo
    needles: [...forms.map((f) => Buffer.from(f)), Buffer.from(`"cwd":"${parent}"`), ...names.map((n) => Buffer.from(n))],
    mentioned: (found) => found.slice(0, forms.length).some(Boolean) || (found[forms.length] && found.slice(forms.length + 1).some(Boolean)),
    inside,
    touches(text, cwd) {
      if (abs.test(text)) return true;
      if (cwd === parent && (rel.test(text) || cd.test(text))) return true;
      return false;
    },
  };
}

// cheap check before parsing: does the file mention the repo at all?
async function fileMentions(file, m) {
  const fd = fs.openSync(file, 'r');
  const size = 64 << 20, keep = 4096;
  const buf = Buffer.alloc(size + keep);
  const found = m.needles.map(() => false);
  let carry = 0, pos = 0;
  try {
    for (;;) {
      const n = fs.readSync(fd, buf, carry, size, pos);
      if (n <= 0) return false;
      const view = buf.subarray(0, carry + n);
      m.needles.forEach((x, i) => { if (!found[i] && view.indexOf(x) !== -1) found[i] = true; });
      if (m.mentioned(found)) return true;
      pos += n;
      carry = Math.min(keep, view.length);
      view.copy(buf, 0, view.length - carry);
    }
  } finally {
    fs.closeSync(fd);
  }
}

async function* lines(file) {
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const l of rl) yield l;
}

const t = (s) => Date.parse(s) / 1000;
const tokensOut = (u) => (u && u.output_tokens) || 0;

// ---------- Claude Code ----------
// A prompt someone typed, judged by its text alone (for logs older than Claude Code's own mark): not a summary of an
// earlier conversation, a command's output (<local-command-stdout>, <bash-input>, <task-notification>...), or an
// interruption. A skill someone ran (<command-message>) and text they pasted (<pasted_content>) are typed.
function typedText(d, c) {
  if (d.isCompactSummary || d.isVisibleInTranscriptOnly) return false;
  const text = (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((x) => x && x.type === 'text').map((x) => x.text).join('\n') : '').trimStart();
  if (text.startsWith('<')) return /^<(command-message|pasted_content)\b/.test(text);
  return !!text && !text.startsWith('[Request interrupted') && !text.startsWith('Caveat:');
}

// One turn = a prompt and everything the agent did until the next prompt.
// A turn counts for the repo if it ran inside it, or its tool calls touched this folder more than any other.
async function claudeSession(file, m) {
  const turns = [];
  let cur = null, cwd = null, marked = false, entry;
  const seen = new Set();
  const flush = () => { if (cur && (cur.hit || (!cur.elsewhere && m.mostly(cur.hits)))) turns.push(cur); };
  for await (const line of lines(file)) {
    if (!line.includes('"timestamp"')) continue;
    let d;
    try { d = JSON.parse(line); } catch { continue; }
    // a message typed while the agent was still working: Claude Code files it as an attachment to the running turn, not
    // as a prompt of its own. Only ones the person typed (the same queue carries task and subagent notices).
    if (d.type === 'attachment') {
      const a = d.attachment;
      if (a && a.origin) marked = true;
      if (cur && d.timestamp && a && a.type === 'queued_command' && a.origin && a.origin.kind === 'human') {
        const id = a.source_uuid || a.delivery_id || d.uuid;
        if (!seen.has(id)) { seen.add(id); cur.typed.push(t(d.timestamp)); }
      }
      continue;
    }
    if ((d.type !== 'user' && d.type !== 'assistant') || !d.timestamp) continue;
    cwd = d.cwd || cwd;
    const msg = d.message && typeof d.message === 'object' ? d.message : {};
    const c = msg.content;
    if (d.type === 'user') {
      const isResult = Array.isArray(c) && c.some((x) => x && x.type === 'tool_result');
      if (!isResult && !d.isMeta) {
        flush();
        if (d.origin) marked = true;
        entry = d.entrypoint ?? entry;
        const now = t(d.timestamp);
        cur = { start: now, human: !!(d.origin && d.origin.kind === 'human'), plain: typedText(d, c), typed: [], out: 0, segs: [[now, now]], hit: m.inside(cwd), elsewhere: m.elsewhere(cwd), hits: new Map() };
        continue;
      }
    }
    if (!cur) continue;
    const now = t(d.timestamp);
    const last = cur.segs[cur.segs.length - 1];
    if (now - last[1] <= GAP) last[1] = Math.max(last[1], now);
    else cur.segs.push([now, now]);
    if (d.type === 'assistant') {
      const rid = d.requestId || msg.id;
      if (msg.usage && !seen.has(rid)) { seen.add(rid); cur.out += tokensOut(msg.usage); }
      if (!cur.hit && Array.isArray(c)) {
        for (const x of c) {
          if (!x || x.type !== 'tool_use') continue;
          for (const f of m.folders(JSON.stringify(x.input ?? ''), cwd)) cur.hits.set(f, (cur.hits.get(f) || 0) + 1);
        }
      }
    }
  }
  flush();
  if (!turns.length) return null;
  // Claude Code marks each prompt a person typed (origin). A log with no mark anywhere comes from a version older than
  // the mark: judge its prompts by their text. Not scripted runs (`claude -p`), which have no mark either.
  const legacy = !marked && (entry === undefined || entry === 'cli');
  const human = (x) => x.human || (legacy && x.plain);
  return {
    tool: 'claude',
    turns: turns.length,
    prompts: turns.reduce((a, x) => a + (human(x) ? 1 : 0) + x.typed.length, 0),
    out: turns.reduce((a, x) => a + x.out, 0),
    // prompts by the day they were typed (a turn's own prompt at its start), and work segments for hours
    starts: [...turns.filter(human).map((x) => x.start), ...turns.flatMap((x) => x.typed)].map(Math.round),
    segs: turns.flatMap((x) => x.segs.filter(([a, b]) => b > a).map(([a, b]) => [Math.round(a), Math.round(b)])),
  };
}

async function claudeSubagent(file, m) {
  let cwd = null, out = 0, hit = false;
  const seen = new Set();
  for await (const line of lines(file)) {
    let d;
    try { d = JSON.parse(line); } catch { continue; }
    cwd = d.cwd || cwd;
    if (m.inside(cwd)) hit = true;
    if (d.type !== 'assistant') continue;
    const msg = d.message && typeof d.message === 'object' ? d.message : {};
    const rid = d.requestId || msg.id;
    if (msg.usage && !seen.has(rid)) { seen.add(rid); out += tokensOut(msg.usage); }
    if (!hit && Array.isArray(msg.content)) {
      for (const x of msg.content) if (x && x.type === 'tool_use' && m.touches(JSON.stringify(x.input ?? ''), cwd)) { hit = true; break; }
    }
  }
  return hit ? { tool: 'claude-subagent', out } : null;
}

// ---------- Codex ----------
async function codexSession(file, m) {
  let cwd = null, origin = null, out = 0, hit = false;
  const segs = [], items = [];
  let starts = [];
  for await (const line of lines(file)) {
    let d;
    try { d = JSON.parse(line); } catch { continue; }
    const p = d.payload || {};
    if (d.type === 'session_meta') { cwd = p.cwd || cwd; origin = p.originator || null; }
    if (d.type === 'turn_context' && p.cwd) cwd = p.cwd;
    if (m.inside(cwd)) hit = true;
    if (d.timestamp) {
      const now = t(d.timestamp);
      const last = segs[segs.length - 1];
      if (last && now - last[1] <= GAP) last[1] = Math.max(last[1], now);
      else segs.push([now, now]);
    }
    if (origin !== 'codex_exec' && d.timestamp) {
      if (p.type === 'user_message') starts.push(Math.round(t(d.timestamp)));
      if (p.type === 'item_completed' && p.item && p.item.type === 'UserMessage') items.push(Math.round(t(d.timestamp)));
    }
    if (p.type === 'token_count' && p.info && p.info.total_token_usage) out = p.info.total_token_usage.output_tokens || 0;
  }
  if (!hit) return null;
  if (items.length > starts.length) starts = items;
  return {
    tool: origin === 'codex_exec' ? 'codex-run' : 'codex',
    prompts: starts.length, out, starts,
    segs: segs.filter(([a, b]) => b > a).map(([a, b]) => [Math.round(a), Math.round(b)]),
  };
}

// ---------- bank ----------
function bankPath(root) {
  // (a different --also is a different count, so it gets its own bank)
  const also = [...ALSO].sort().join('+');
  const key = (root + (also ? '+' + also : '')).replace(/[^\w.+-]+/g, '_').replace(/^_+/, '');
  return path.join(STORE, 'bank', key + '.json');
}

function readJSON(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}

function writeJSON(p, v, mode) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(v, null, 1) + '\n', mode ? { mode } : undefined);
  if (mode) fs.chmodSync(p, mode);
}

async function scan(root, { quiet } = {}) {
  const m = makeMatcher(root);
  const bp = bankPath(root);
  let bank = readJSON(bp, null);
  if (!bank || bank.v !== BANK_VERSION) bank = { v: BANK_VERSION, root, sessions: {}, files: {} };
  const ccDir = path.join(HOME, '.claude', 'projects');
  const cxDir = path.join(HOME, '.codex', 'sessions');
  const main = listFiles(ccDir, (p) => p.endsWith('.jsonl') && path.basename(path.dirname(p)) !== 'subagents', 1)
    .filter((p) => path.dirname(path.dirname(p)) === ccDir);
  const subs = listFiles(ccDir, (p) => p.endsWith('.jsonl') && path.basename(path.dirname(p)) === 'subagents', 3);
  const codex = listFiles(cxDir, (p) => p.endsWith('.jsonl'), 4);
  const all = [...main.map((f) => ['main', f]), ...subs.map((f) => ['sub', f]), ...codex.map((f) => ['codex', f])];
  let read = 0;
  for (const [kind, f] of all) {
    let st;
    try { st = fs.statSync(f); } catch { continue; }
    const key = kind + ':' + path.relative(HOME, f);
    if (bank.files[key] === st.mtimeMs) continue; // unchanged since last run
    if (await fileMentions(f, m)) {
      const r = kind === 'main' ? await claudeSession(f, m) : kind === 'sub' ? await claudeSubagent(f, m) : await codexSession(f, m);
      read++;
      const old = bank.sessions[key];
      // logs only grow, until they're deleted; never let a shorter read replace a longer one
      if (r && (!old || (r.turns ?? r.segs?.length ?? 0) >= (old.turns ?? old.segs?.length ?? 0))) bank.sessions[key] = r;
    }
    bank.files[key] = st.mtimeMs;
    if (!quiet && read && read % 10 === 0) process.stderr.write(`  read ${read} logs\r`);
  }
  bank.scanned = new Date().toISOString();
  writeJSON(bp, bank);
  return bank;
}

// ---------- the receipt ----------
const localDay = (s) => {
  const d = new Date(s * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function union(segs) {
  const s = [...segs].sort((a, b) => a[0] - b[0]);
  let tot = 0, cur = null;
  for (const [a, b] of s) {
    if (cur && a <= cur[1]) cur[1] = Math.max(cur[1], b);
    else { if (cur) tot += cur[1] - cur[0]; cur = [a, b]; }
  }
  if (cur) tot += cur[1] - cur[0];
  return tot;
}

function summarize(bank, root) {
  const S = Object.values(bank.sessions);
  const segs = S.flatMap((s) => s.segs || []);
  const byDay = {};
  const day = (d) => (byDay[d] ||= { prompts: 0, hours: 0 });
  for (const s of S) for (const x of s.starts || []) day(localDay(x)).prompts++;
  // hours per day: split the merged work segments at midnight
  const merged = [];
  for (const [a, b] of [...segs].sort((x, y) => x[0] - y[0])) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  for (let [a, b] of merged) {
    while (a < b) {
      const d = new Date(a * 1000);
      const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() / 1000;
      const end = Math.min(b, next);
      day(localDay(a)).hours += (end - a) / 3600;
      a = end;
    }
  }
  const days = Object.keys(byDay).sort().filter((d) => byDay[d].hours > 0 || byDay[d].prompts > 0);
  for (const d of days) byDay[d].hours = Math.round(byDay[d].hours * 10) / 10;
  const tools = [...new Set(S.map((s) => (s.tool.startsWith('codex') ? 'codex' : 'claude-code')))].sort();
  return {
    slopcard: VERSION,
    project: path.basename(root),
    measured: new Date().toISOString(),
    prompts: S.reduce((a, s) => a + (s.prompts || 0), 0),
    hours: Math.round((union(segs) / 3600) * 10) / 10,
    days: days.length,
    tokens_written: S.reduce((a, s) => a + (s.out || 0), 0),
    sessions: S.filter((s) => s.tool === 'claude' || s.tool === 'codex').length,
    first: days[0] || null,
    last: days[days.length - 1] || null,
    tools,
    by_day: Object.fromEntries(days.map((d) => [d, byDay[d]])),
  };
}

const fmt = (n) => n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n);

// ---------- slopcard.json: the site's settings ----------
// The address, name and card, and any --also folders, kept in the site's folder so later sends (the git hook's) need no
// flags. No counts: those live on the card and in ~/.slopcard. So the file changes only when a setting does, and a send
// leaves the repo exactly as it was.
const SITE_KEYS = ['url', 'name', 'slug', 'page', 'badge'];

function readSettings(file) {
  const f = readJSON(file, null) || {};
  // (1.0 wrote the counts here too, with the settings under "site")
  const s = f.site || (f.slug ? f : null);
  return { site: s && Object.fromEntries(SITE_KEYS.map((k) => [k, s[k]])), also: Array.isArray(f.also) ? f.also : [] };
}

function saveSettings(file, { site, also }) {
  const now = readSettings(file);
  // compared as values, not text, so a file someone's formatter re-indented stays as it is
  if (JSON.stringify(now.site) === JSON.stringify(site) && JSON.stringify(now.also) === JSON.stringify(also)) return;
  writeJSON(file, { slopcard: 2, ...site, ...(also.length ? { also } : {}) });
}

async function measure(root, opts = {}) {
  if (!opts.quiet) process.stderr.write(`${NAME}: reading your agent logs for ${path.basename(root)}...\n`);
  const bank = await scan(root, opts);
  const r = summarize(bank, root);
  if (!opts.quiet && !r.days) console.log(`No Claude Code or Codex work found for ${path.basename(root)} in this computer's logs.`);
  else if (!opts.quiet) {
    console.log(`${r.prompts} prompt${r.prompts === 1 ? '' : 's'} · ${r.hours} agent hours · ${r.days} day${r.days === 1 ? '' : 's'} · ${fmt(r.tokens_written)} tokens written`);
    console.log(`${r.first ?? '-'} to ${r.last ?? '-'} · ${r.sessions} session${r.sessions === 1 ? '' : 's'}`);
  }
  return r;
}

// ---------- submit ----------
function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function normalizeUrl(u) {
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  try {
    const x = new URL(u);
    // (plain http only for a test page, when sending to a test server on this computer)
    const local = /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(BASE + '/');
    if (x.protocol !== 'https:' && !(local && x.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(x.hostname))) return null;
    x.hash = ''; x.search = '';
    return x.toString().replace(/\/$/, '');
  } catch { return null; }
}

async function ask(q) {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const a = await new Promise((res) => rl.question(q, res));
  rl.close();
  return /^y(es)?$/i.test(a.trim());
}

async function submit(root) {
  // (who and where first, before reading any logs: a teammate's push through a shared hook stops here, at once)
  const saved = SETTINGS.site;
  const url = normalizeUrl(arg('url') || saved?.url);
  if (!url) { console.error('\nAdd the site\'s address: npx slopcard submit --url https://yoursite.com'); process.exit(1); }
  const name = (arg('name') || (saved?.url === url && saved.name) || new URL(url).hostname.replace(/^www\./, '')).slice(0, 60);
  const keys = readJSON(path.join(STORE, 'keys.json'), {});
  if (saved?.slug && saved.url === url && !keys[url]) {
    // made on another computer: its key lives there, so don't start a second slopcard for the same site
    console.error(`\n${url} already has a slopcard, made on another computer. Send updates from that one.`);
    process.exit(1);
  }
  const r = await measure(root);
  if (!r.days) {
    console.error(`\nNo agent work found for ${path.basename(root)}, so there's nothing to send. Run this in the folder the site was built in.`);
    process.exit(1);
  }
  const payload = {
    url, name,
    prompts: r.prompts, hours: r.hours, days: r.days, tokens_written: r.tokens_written,
    first: r.first, last: r.last, tools: r.tools, by_day: r.by_day,
  };
  console.log(`\nThis is everything that will be sent to ${BASE}:\n`);
  console.log(JSON.stringify(payload, null, 1));
  if (!process.argv.includes('--yes') && !(await ask('\nSend it? (y/N) '))) {
    console.log('Not sent. Run again with --yes once your user has seen this.');
    return;
  }
  const res = await fetch(BASE + '/api/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(keys[url] ? { 'x-slopcard-key': keys[url] } : {}) },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { console.error(`\nNot sent: ${body.error || res.status}`); process.exit(1); }
  if (body.key) { keys[url] = body.key; writeJSON(path.join(STORE, 'keys.json'), keys, 0o600); }
  const site = { url, name, slug: body.slug, page: body.page, badge: body.badge };
  saveSettings(FILE, { site, also: ALSO });
  console.log(`\nSent. Slopcard: ${body.page}`);
  console.log(body.listed ? `Listed at ${BASE}/directory.` : `It joins the directory at ${BASE}/directory once the badge is live on ${url} and the site has been reviewed.`);
  printBadge(site);
}

function sentFirst() {
  const s = SETTINGS.site;
  if (!s || !s.slug) { console.error('Send it first: npx slopcard submit --url https://yoursite.com'); process.exit(1); }
  return s;
}

function printBadge(s) {
  console.log('\nPut this where the site has room, usually the footer. The badge opens the slopcard in a modal:\n');
  // (the alt names the link, not the numbers: the image keeps itself current, and text pasted into a site doesn't)
  console.log(`<a href="${s.page}"><img src="${s.badge}" alt="Slopcard" height="24"></a>`);
  console.log(`<script async src="${BASE}/embed.js"></script>`);
  console.log(`\nIt follows light and dark mode. A site with only one look can pin it: add ?theme=light or ?theme=dark to the image address. In a README, the first line alone is enough.`);
}

// ---------- hook: send the new counts on every push ----------
// One line in the repo's pre-push hook, marked with HOOK_TAG so running this again (or --off) finds it, including the
// line the 1.1 skill had agents write by hand. It runs detached and quiet, so it never slows or fails a push.
const HOOK_TAG = '# slopcard:';

function hookFile(top) {
  let dir;
  // (honours core.hooksPath and worktrees)
  try { dir = execFileSync('git', ['-C', top, 'rev-parse', '--git-path', 'hooks'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { return null; }
  dir = path.resolve(top, dir);
  // Husky 9 points core.hooksPath at .husky/_, which it rewrites on install; the hooks people keep are one folder up
  if (path.basename(dir) === '_' && path.basename(path.dirname(dir)) === '.husky') dir = path.dirname(dir);
  return path.join(dir, 'pre-push');
}

function hook(root) {
  const off = process.argv.includes('--off');
  let top;
  try { top = execFileSync('git', ['-C', root, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { console.error(`${path.basename(root)} isn't a git repo, so there's no push to hook into.`); process.exit(1); }
  const file = hookFile(top);
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { /* no hook yet */ }
  const kept = text.split('\n').filter((l) => !l.includes(HOOK_TAG));
  while (kept.length && !kept[kept.length - 1].trim()) kept.pop();
  const where = path.relative(top, file);

  if (off) {
    if (!text.includes(HOOK_TAG)) { console.log(`No slopcard line in ${where}. Nothing to stop.`); return; }
    if (kept.every((l) => !l.trim() || l.startsWith('#!'))) fs.rmSync(file);
    else fs.writeFileSync(file, kept.join('\n') + '\n');
    console.log(`Stopped: removed the slopcard line from ${where}.`);
    return;
  }

  const s = sentFirst();
  if (!readJSON(path.join(STORE, 'keys.json'), {})[s.url]) {
    console.error(`${s.url}'s slopcard was made on another computer, so this one can't update it. Run this there.`);
    process.exit(1);
  }
  // the runtime running this now, and the fixed copy every run leaves in ~/.slopcard
  const rt = process.versions.bun ? 'bun' : process.versions.deno ? 'deno run -A' : 'node';
  const copy = process.env.SLOPCARD_DIR ? JSON.stringify(path.join(STORE, 'slopcard.mjs')) : '"$HOME/.slopcard/slopcard.mjs"';
  const sub = path.relative(top, root);
  const line = `(${sub ? `cd ${JSON.stringify(sub)} && ` : ''}${rt} ${copy} submit --yes >/dev/null 2>&1 &) ${HOOK_TAG} send the new counts, counts only (the owner agreed)`;
  // before a closing `exit`, or the line never runs
  const lines = kept.length ? kept : ['#!/bin/sh'];
  const exitAt = /^\s*exit\b/.test(lines[lines.length - 1]) ? lines.length - 1 : lines.length;
  lines.splice(exitAt, 0, line);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, lines.join('\n') + '\n');
  fs.chmodSync(file, fs.statSync(file).mode | 0o111);
  console.log(`Every git push now sends the new counts to ${s.page} in the background (${where}).`);
  console.log('To stop: npx slopcard hook --off');
  // a hook manager that writes this file itself would drop the line on its next install
  const manager = /lefthook|pre-commit\.com|File generated by pre-commit|simple-git-hooks/i.exec(text);
  if (manager) console.log(`\nThis hook file is managed by ${manager[0].replace(/File generated by /i, '')}, which may rewrite it. Add this line to its pre-push config too:\n${line}`);
}

// ---------- main ----------
// (keep the fixed copy the hook runs, so `npx slopcard` today leaves `node ~/.slopcard/slopcard.mjs` working tomorrow)
try {
  const me = fileURLToPath(import.meta.url), copy = path.join(STORE, 'slopcard.mjs');
  if (path.resolve(me) !== path.resolve(copy)) { fs.mkdirSync(STORE, { recursive: true }); fs.copyFileSync(me, copy); }
} catch { /* read-only home, or run from a URL: the counts don't need the copy */ }
const cmd = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'measure';
const root = arg('repo') ? path.resolve(arg('repo')) : repoRoot();
const FILE = arg('out') ? path.resolve(arg('out')) : path.join(root, 'slopcard.json');
const SETTINGS = readSettings(FILE);
// --also is kept in slopcard.json, so a later plain `submit --yes` (the git hook) counts the same folders
const ALSO = (arg('also') ?? SETTINGS.also.join(',')).split(',').map((x) => x.trim()).filter(Boolean);
if (arg('also') !== undefined) saveSettings(FILE, { site: SETTINGS.site, also: ALSO });
if (cmd === 'measure') await measure(root);
else if (cmd === 'submit') await submit(root);
else if (cmd === 'badge') printBadge(sentFirst());
else if (cmd === 'hook') hook(root);
else { console.error(`Unknown command: ${cmd}. Try: measure, submit, badge, hook`); process.exit(1); }
