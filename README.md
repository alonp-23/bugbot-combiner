# Bugbot Prompt Combiner

<img src="icons/icon128.png" width="64" alt="logo" />

A Chrome extension for reviewing GitHub pull requests. Click the toolbar icon on any PR to:

- **Review comments** — every open comment, split into **Bots** (Cursor Bugbot, CodeRabbit, Copilot, any `[bot]` account) and **Humans**. Expand a comment to preview it, copy one, or copy them all as a single prompt. Works on both the Conversation and Files changed tabs.
- **Mark files as viewed** — mark all files viewed / unviewed, or only the noise (`i18n/`, `*.test.*`, `help-center/`).
- **Auto-mark noise** — toggle it on and noise files are marked viewed whenever you open a PR's Files changed tab.
- **Review agent's list** — if a bot comment on the PR lists files that don't need a look, mark them viewed in one click, or automatically when you open Files changed. You can also paste a list. See [Review agent](#review-agent).
- **Factory commands** — on `altahq/alta` PRs, post `/review`, `/codey`, `/approved`, `/verify`, `/risk`, `/learn` or `/scan` from the popup. Each shows what it does before you send it.

The toolbar badge shows how many open review comments the current PR has.

## Install

Install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/gcnbbebfeojckbdpghjegdiidpkfcnpb). Chrome keeps it up to date automatically.

To run it from source instead: clone this repo, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `bugbot-combiner` folder.

## Customizing

The noise patterns live in `AUTO_VIEWED_PATTERNS` in `content.js`. The factory commands and the repos they show on live in `COMMANDS` and `FACTORY_REPOS` in `popup.js`.

## Review agent

An agent that reviews your PRs can tell the extension which files to mark as viewed, so only the important ones stay open. In `altahq/alta`, [altahq/factory](https://github.com/altahq/factory)'s risk comment does this. Any other agent can too, with a PR comment that contains a JSON code block:

````markdown
```json
{
  "markViewed": ["src/generated/types.ts", "docs/setup.md"],
  "commit": "<full SHA of the PR head it reviewed>"
}
```
````

- List the files to **close**, as exact paths from the repo root. Files the agent didn't mention stay open.
- The comment must come from a GitHub App or `github-actions[bot]`. Lists posted by people are ignored, since anyone could use one to hide a file from you. If there are several, the last one wins.
- `commit` is optional. With it, a list made for an older commit isn't applied automatically.
- The list is applied by itself when you open Files changed. To stop that, turn off **Auto-mark the review agent's list** in the popup. Each list is applied once, so files you un-view stay open.

## Factory commands

Sending a command opens the PR's Conversation tab in the background, posts the comment from GitHub's own comment box as you, and closes the tab. If GitHub doesn't confirm the comment, the tab comes forward with the reason at the top, so you can check; it is never sent twice.

**Learn** on a review comment fills `/learn` with that comment's file, line and text.

## PR soundtrack

The popup suggests a random song from `songs.txt` with a Spotify link. To use your own playlist, replace the file with lines in the form `1. Title — Artist`.

## Privacy

Bugbot Prompt Combiner does not collect, store, or share any personal data.

- It runs only on `github.com` pages. It reads review comments and file lists from the pull request you have open so it can show them in the popup, and that content never leaves your browser.
- It saves only your auto-mark settings and, for recent PRs, the review agent's file list, in Chrome's own extension storage.
- It talks only to `github.com`: it reads the open PR's Conversation page for the review agent's list, and posts a comment on the PR when you send a factory command.
- It has no analytics, tracking, or ads, and no data is sold or transferred to anyone.

Questions: open an issue in this repository.
