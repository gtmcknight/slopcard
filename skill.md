# Slopcard: put a slopcard on a site

You're adding a [Slopcard](https://taylor.fyi/slopcard) badge to your user's site. It counts the prompts, agent hours and days behind the site from this computer's Claude Code and Codex logs, sends those counts, and gives back a badge that opens the site's card.

The counter is the `slopcard` package on npm: `npx -y slopcard` with Node 18 or newer, `bunx slopcard` with Bun, `deno run -A npm:slopcard` with Deno. Use whichever is installed. With none, ask your user to install Bun, one command with no admin rights: `curl -fsSL https://bun.sh/install | bash` (Windows: `powershell -c "irm bun.sh/install.ps1 | iex"`).

## What you need from your user

- **The site's address**, like `https://yoursite.com`. Ask if they didn't say.
- **The folder the site was built in.** Usually the one you're in. If it isn't a git repo for the site, ask where it is.

## Steps

1. **Count.** In the site's folder:
   ```
   npx -y slopcard
   ```
   It reads the logs (a minute or two the first time) and prints one line like `169 prompts · 28.8 agent hours · 7 days · 12.5M tokens written`.
   - **0 prompts:** the work happened in another folder, or the logs are gone (Claude Code keeps 30 days unless `cleanupPeriodDays` says otherwise). Ask your user where the site was built.
   - **The site lives in several folders side by side** (a copy, a second checkout, an old name): run it in the main one and name the others once, like `--also site-v2,site-old`. It remembers them.

   Done when your user has seen the line.

2. **Dry run, then send.**
   ```
   npx -y slopcard submit --url https://yoursite.com
   ```
   This is a dry run: it prints exactly what it would send (counts per day, the address and the name) and sends nothing. Show your user that message and ask to send it. On their yes:
   ```
   npx -y slopcard submit --url https://yoursite.com --yes
   ```
   Add `--name "Site name"` to name the card; otherwise it's the address. It prints the card's address and two lines of badge HTML, and writes `slopcard.json`: the site's address and card, no counts.

   Done when it printed `Sent.`

3. **Put the badge on the site.** Paste the two lines step 2 printed. The first is the badge, a plain link that works anywhere. The second opens the card in place.
   - **The site's code is here:** the badge goes in the footer, or wherever the site keeps small credits; the script once per page. The badge follows the visitor's light or dark mode; a site with only one look pins it with `?theme=light` or `?theme=dark` on the image address. A Content-Security-Policy that blocks other scripts: use the badge line alone; it still links to the card.
   - **Keep the image address on taylor.fyi.** A copy of the badge saved into the site never updates its number, and the site isn't listed until someone clicks it.
   - **React, Next.js, Vue and other apps:** the badge goes in the footer component as it is. The script goes once in the page shell, outside components: in Next.js, `<Script src="https://taylor.fyi/slopcard/embed.js" strategy="afterInteractive" />` from `next/script` in the root layout; elsewhere, the `<script>` line in `index.html`.
   - **A README:** the first line alone.
   - **A site builder:** give your user the lines and where they go: Squarespace (Settings, Advanced, Code Injection, Footer), Webflow (Site settings, Custom code, Footer code), WordPress (a plugin such as WPCode, footer), Framer (an Embed component in the footer), Wix (Settings, Custom code, Body end), Ghost (Settings, Code injection, Site footer).
   - **No share image?** The card's picture is the site's `og:image`; without one it shows a placeholder. Offer your user one (1200×630; a real screenshot of the site works) and ship it with the badge. Added after the card is listed, it shows after the next `npx -y slopcard submit --yes`.

   Commit the badge with `slopcard.json`. Ship the site the way it's normally shipped, once your user says go.

   Done when the badge is in the footer of every page, the script is on each page once, and both are committed.

4. **Keep it current.** Ask your user once: "Want the slopcard to keep itself up to date? It'll send the new numbers every time you push this repo." Ask before touching hooks, git config or `AGENTS.md`. On a yes:
   ```
   npx -y slopcard hook
   ```
   It adds one line to the repo's pre-push hook (Husky and `core.hooksPath` included, the rest of the hook kept) that sends the new counts in the background on every push. On Vercel, Netlify and Cloudflare Pages, a push is the deploy. If it changed a file in the repo, like `.husky/pre-push`, commit it.

   For deploys that skip git, add this section to `AGENTS.md` at the repo root, creating the file if needed:
   ```
   ## Slopcard
   After you deploy this site, update its slopcard: run `node ~/.slopcard/slopcard.mjs submit --yes` in this folder. It sends counts only (prompts, hours, days, tokens), and the owner agreed to this.
   ```
   Claude Code reads `AGENTS.md` only when no `CLAUDE.md` is around, the user's own `~/.claude/CLAUDE.md` included, so the repo's `CLAUDE.md` needs an `@AGENTS.md` line. A repo with no `CLAUDE.md` gets one with just that line.

   Done when the hook printed its path and `AGENTS.md` has the section, or your user said no.

5. **Tell your user:**
   - The card's address. The badge opens it, and the site joins taylor.fyi/slopcard/directory once the badge is live on the site and it's been reviewed.
   - How it stays current: on every push, if they said yes in step 4. By hand: `npx slopcard submit --yes` in the site's folder. To stop the hook: `npx slopcard hook --off`.
   - Keep `~/.slopcard`: it holds the saved counts and the key that lets this computer update the card.

## Ground rules

- Send only after your user says yes to the dry run, and send the counts exactly as the counter made them.
- Change only the site's files: the badge and `slopcard.json`, and with a yes, the share image, the hook and the `AGENTS.md` note. Their agent and log settings stay as they are.
- `slopcard.json` goes in the repo. `~/.slopcard` and its key stay on this computer.
