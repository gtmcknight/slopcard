# Slopcard

[![Slopcard](https://taylor.fyi/slopcard/badge/taylor-fyi-slopcard.svg)](https://taylor.fyi/slopcard/r/taylor-fyi-slopcard)

A badge for your footer that counts the prompts, hours and days behind a site made with AI.

It reads your Claude Code and Codex logs on your own computer, sends only the counts, and gives back a badge that opens the site's card. Sites with a live badge are listed in the [directory](https://taylor.fyi/slopcard/directory).

## Get one

Paste this into Claude Code or Codex, in the site's folder:

```
Read and follow taylor.fyi/slopcard/skill.md to put a slopcard on this site.
```

Your agent counts the work, shows you exactly what it would send, and sends it when you say yes. Then it adds the badge and, if you want, a git hook that keeps the numbers current.

## Or by hand

```
npx slopcard submit --url https://yoursite.com
```

It counts, shows the exact message, asks before sending, then prints the badge:

```html
<a href="https://taylor.fyi/slopcard/r/yoursite-com"><img src="https://taylor.fyi/slopcard/badge/yoursite-com.svg" alt="Slopcard" height="24"></a>
<script async src="https://taylor.fyi/slopcard/embed.js"></script>
```

The first line works anywhere, READMEs included. The second opens the card in place. The badge follows the visitor's light or dark mode; a site with only one look can pin it with `?theme=light` or `?theme=dark` on the image address.

To keep the numbers current, `npx slopcard hook` adds one line to the repo's pre-push hook that sends the new counts on every push.

Node 18 or newer. With Bun, `bunx slopcard`. With Deno, `deno run -A npm:slopcard`.

| Command | What it does |
| --- | --- |
| `npx slopcard` | Counts this repo's agent work. Writes nothing in the repo. |
| `npx slopcard submit --url <site>` | Counts, shows the message, sends it on your yes, prints the badge. `--name` names the card, `--yes` skips the question. |
| `npx slopcard badge` | Prints the badge again. |
| `npx slopcard hook` | Sends the new counts on every `git push`. Works with Husky and `core.hooksPath`. `--off` removes it. |
| `--also site-v2,old-name` | Counts folders beside this one too: a copy, a second checkout, an old name. Remembered. |

## What it counts

- **Where:** Claude Code logs (`~/.claude/projects`) and Codex logs (`~/.codex/sessions`) on your computer.
- **Which work:** every turn that ran in the site's folder, plus turns from its parent folder that touched this folder more than any other.
- **Prompts:** the messages you typed, including ones typed while the agent was still working.
- **Agent hours:** the time the agents were working, with pauses over 30 minutes left out.
- **Tokens written:** the agents' output tokens.

Claude Code deletes logs after 30 days, so every run saves its counts in `~/.slopcard` first, and the total never drops.

## What it sends

Counts per day, the site's address and its name. Never your prompts, code or file names. It prints the exact message before sending.

The numbers are self-reported: anyone could change them before sending. A site joins the directory once its badge is live on the site and Claude has checked it isn't spam, scams or adult content.

## What it leaves

- **`~/.slopcard`:** the saved counts, the key that lets this computer update the card, and the copy of the counter the hook runs. Keep it, and keep it out of git.
- **`slopcard.json`** in the repo: the site's address and card, no counts. It changes only when the address or name does. Commit it.

## What's here

- `slopcard.mjs`: the counter, published to npm as `slopcard`. One file, no dependencies.
- `skill.md`: the instructions a coding agent follows.
- `site/`: the Cloudflare Worker behind taylor.fyi/slopcard. It serves the pages, badges, `embed.js` and the API, keeps the cards in D1, and has Claude review each site before the directory shows it.

## Run your own

```
cd site
npm install
npx wrangler d1 create slopcard               # put the id in wrangler.jsonc
npx wrangler secret put ANTHROPIC_API_KEY     # Claude reviews each site before it's listed
npx wrangler secret put ADMIN_PASSWORD        # the review queue at /admin
npx wrangler deploy                           # set BASE in wrangler.jsonc to where it lives
```

Without an Anthropic key, every new site waits at `/admin` for you to list or block it. Point the counter at your copy with `SLOPCARD_BASE=https://your.site/slopcard`.

## License

MIT. The art in `site/public` (`taylor.webp`, `og.png`) isn't covered.
