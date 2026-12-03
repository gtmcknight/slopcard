# Slopcard

[![Slopcard](https://taylor.fyi/slopcard/badge/taylor-fyi-slopcard.svg)](https://taylor.fyi/slopcard/r/taylor-fyi-slopcard)

Proof of slop. A badge for sites built with AI agents that shows how much work went into them: the prompts, agent hours and days, counted from the agents' own logs.

The badge opens the site's card. Sites with a badge are listed at [taylor.fyi/slopcard/directory](https://taylor.fyi/slopcard/directory).

## Get one

Paste this to your coding agent, in the site's folder:

```
Read and follow taylor.fyi/slopcard/skill.md to put a slopcard on this site.
```

It counts the work, shows you exactly what it will send, sends it when you say yes, and adds the badge. Say yes once more and it keeps the numbers current: a git pre-push hook sends them every time you push.

Or by hand, in the site's folder:

```
npx slopcard submit --url https://yoursite.com
```

Node 18 or newer. With Bun, `bunx slopcard`; with Deno, `deno run -A npm:slopcard`.

It prints the badge:

```html
<a href="https://taylor.fyi/slopcard/r/yoursite-com"><img src="https://taylor.fyi/slopcard/badge/yoursite-com.svg" alt="Slopcard" height="24"></a>
<script async src="https://taylor.fyi/slopcard/embed.js"></script>
```

The first line works anywhere, READMEs included. The second makes the badge open the card in place. For a dark site, add `?theme=dark` to the image address.

Your site joins the directory once its badge is live on the site and it's been reviewed.

To keep the numbers current, `npx slopcard hook` adds a line to your repo's pre-push hook that sends them on every push. `npx slopcard hook --off` removes it.

## What it counts

- **Where:** Claude Code logs (`~/.claude/projects`) and Codex logs (`~/.codex/sessions`) on your computer.
- **Which work:** every turn that ran in the site's folder, plus turns from its parent folder that touched this folder more than any other.
- **Prompts:** the messages you typed.
- **Agent hours:** the time the agents were working, with pauses over 30 minutes left out.
- **Tokens written:** the agents' output tokens.

Claude Code deletes old logs, so every run saves its counts in `~/.slopcard` first, and the total never drops.

## What it sends

Counts per day, the site's address and its name. Never your prompts, code or file names. The counter prints the exact message before sending.

The numbers are self-reported: anyone could change them before sending. A site is listed only once its badge is live on it, and Claude has checked it's not spam or adult content.

## What's here

- `slopcard.mjs`: the counter, published to npm as `slopcard`. One file, no dependencies. Runs on Node 18 or newer, Bun or Deno.
- `skill.md`: the instructions any coding agent can follow.
- `site/`: the Cloudflare Worker behind taylor.fyi/slopcard. It serves the pages, the badges, `embed.js` and the API, with the cards in D1.

## Run your own

```
cd site
npx wrangler d1 create slopcard   # put the id in wrangler.jsonc
npx wrangler deploy               # set BASE in wrangler.jsonc to where it lives
```

Point the counter at it with `SLOPCARD_BASE=https://your.site/slopcard`.

## License

The code is MIT. The art (`site/public/taylor.webp`, `site/public/og.png`) isn't covered.
