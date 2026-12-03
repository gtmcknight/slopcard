# Slopcard: put a slopcard on a site

You're putting a [Slopcard](https://taylor.fyi/slopcard) badge on your user's site: proof of slop. It counts the prompts, agent hours and days that went into the site from the coding agents' own logs on this computer (Claude Code and Codex), sends those counts to taylor.fyi/slopcard, and gives back a badge that opens the site's slopcard. Free. The counter is the `slopcard` package on npm. It runs on Node 18 or newer (`npx -y slopcard`), Bun (`bunx slopcard`) or Deno (`deno run -A npm:slopcard`): use whichever is installed. If none is, ask your user to install Bun, one command with no admin rights: `curl -fsSL https://bun.sh/install | bash` (on Windows, `powershell -c "irm bun.sh/install.ps1 | iex"`).

## What you need from your user

- **The site's address**, like `https://yoursite.com`. Ask if they didn't say. A bare domain gets `https://` in front.
- **The folder the site was built in.** Usually the folder you're in. If you're not in a git repo for the site, ask where it is.

## Steps

1. **Count.** In the site's folder:
   ```
   npx -y slopcard
   ```
   It reads the logs (a minute or two the first time), saves the counts and a copy of itself in `~/.slopcard` and prints one line like `169 prompts · 28.8 agent hours · 7 days · 12.5M tokens written`. Tell your user that line.
   - **0 prompts:** the work happened in another folder, or the logs are gone. Claude Code deletes logs after 30 days unless `cleanupPeriodDays` says otherwise. Ask your user before going on.
   - **What counts:** every turn that ran inside the folder, plus turns from its parent folder that worked on it more than on any other folder.
   - **The site lives in several folders beside each other** (a copy, a second checkout, or the folder's old name): run it in the main one and name the others once, like `--also site-v2,site-old`. It's remembered in `slopcard.json`.

2. **Show what will be sent, then send it.**
   ```
   npx -y slopcard submit --url https://yoursite.com
   ```
   With no terminal to answer in, it prints the exact message and stops without sending. Show your user that message (counts per day, the address and the site's name; never prompts, code or file names) and ask if it's OK. On a yes:
   ```
   npx -y slopcard submit --url https://yoursite.com --yes
   ```
   Add `--name "Site name"` to name it; otherwise it's the address. It prints the slopcard's address and the badge's HTML, and writes `slopcard.json` in the folder: the site's address and card, no counts, so later sends need no flags. Commit it with the badge.

3. **Put the badge on the site.** The first line is the badge, a plain link that works anywhere (READMEs too). The second makes it open the card in place, on sites:
   ```html
   <a href="https://taylor.fyi/slopcard/r/yoursite-com"><img src="https://taylor.fyi/slopcard/badge/yoursite-com.svg" alt="Slopcard: 169 prompts, 7 days" height="24"></a>
   <script async src="https://taylor.fyi/slopcard/embed.js"></script>
   ```
   - **If you have the site's code:** the badge goes in the footer, or wherever the site keeps small credits; the script once per page. Dark site: add `?theme=dark` to the image address. If the site's Content-Security-Policy blocks other scripts, leave the script out; the badge still links to the card. Ship the site the way it's normally shipped. Ask before publishing.
   - **React, Next.js, Vue and other apps:** the badge goes in the footer component as it is. The script goes once in the page shell, never inside a component, where a `<script>` tag doesn't run: in Next.js, `<Script src="https://taylor.fyi/slopcard/embed.js" strategy="afterInteractive" />` from `next/script` in the root layout; anywhere else, the `<script>` line in `index.html`. It works with a badge the app draws later.
   - **In a README,** the first line only.
   - **On a site builder,** give your user the lines and say where they go: Squarespace (Settings, Advanced, Code Injection, Footer), Webflow (Site settings, Custom code, Footer code), WordPress (a plugin such as WPCode, footer), Framer (an Embed component in the footer), Wix (Settings, Custom code, Body end), Ghost (Settings, Code injection, Site footer).

4. **Get listed.** Nothing to do: the first time the badge loads on the live site, Slopcard reads the page, sees the badge and adds the site to the directory at taylor.fyi/slopcard/directory, with the site's own share image on its card. If it isn't there a minute after the badge goes live, run step 2's `--yes` command again.

5. **Keep it living (ask first).** Nobody remembers to update it by hand. Ask your user once: "Want the slopcard to keep itself up to date? It'll send the new numbers every time you push this repo." Don't look at hooks, git config or `AGENTS.md` before they answer; each check is one more thing they have to approve. Only on a yes, do both:
   - **A pre-push hook,** so every `git push` sends the new counts in the background (on Vercel, Netlify and Cloudflare Pages, a push is the deploy). If `git config core.hooksPath` is set (Husky and the like), it goes in `pre-push` in that folder; otherwise in `.git/hooks/pre-push`. Keep whatever is already in the file and put this line before any final `exit`; a new file starts with `#!/bin/sh`. Make it executable (`chmod +x`). It runs the copy in `~/.slopcard` that step 1 left, so it never fetches anything at push time. With Bun, `bun` in place of `node`; with Deno, `deno run -A`:
     ```
     (node ~/.slopcard/slopcard.mjs submit --yes >/dev/null 2>&1 &) # slopcard: send the new counts, counts only (the owner agreed)
     ```
     It runs detached and quiet, so it never slows or fails a push.
   - **A note for deploys that skip git** (a CLI deploy, a dashboard upload): add this section to `AGENTS.md` at the repo root (create the file if there isn't one). Codex, Cursor, Gemini and most agents read it:
     ```
     ## Slopcard
     After you deploy this site, update its slopcard: run `node ~/.slopcard/slopcard.mjs submit --yes` in this folder. It sends counts only (prompts, hours, days, tokens), and the owner agreed to this.
     ```
   - For Claude Code: it reads `AGENTS.md` only when no `CLAUDE.md` is around, including the user's own `~/.claude/CLAUDE.md`. So make sure the repo's `CLAUDE.md` has an `@AGENTS.md` line (create the file with just that line if there isn't one).
   - Both only work from this computer: the key is in `~/.slopcard`. On another computer the command stops quietly.

6. **Tell your user:**
   - The slopcard's address, and that the badge opens it.
   - **It keeps itself up to date** on every push, if they said yes in step 5. **By hand:** `npx slopcard submit --url https://yoursite.com --yes` in the site's folder. Counts are saved before logs are deleted, so the total never drops.
   - **Keep `~/.slopcard`.** It holds the saved counts and the key that lets this computer update the slopcard. Nobody else can change it.
   - **It counts Claude Code and Codex.** Any agent can install it, but only those two keep logs it can read today.

## Don't

- Don't send anything before your user has seen the message from step 2.
- Don't add prompt text, file names or code to what's sent, and don't change the counts.
- Don't change your user's agent settings or log settings, and don't add the hook or the AGENTS.md note without their yes.
- Don't commit `~/.slopcard` or its key anywhere. Do commit `slopcard.json`: it changes only when the site's address or name does.
