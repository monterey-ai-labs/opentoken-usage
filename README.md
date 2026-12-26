# How many of my coding tokens came from cache?

[Check one session](https://opentoken2.vercel.app/check) or [download the ZIP](https://github.com/monterey-ai-labs/opentoken-usage/archive/refs/heads/main.zip), unzip it and open **public/check.html** offline. No install, server or account.

Choose a single Codex or Claude Code session ending in `.jsonl`. You can disconnect before choosing a file. The page shows new input, cache reads, cache writes when available, output and any unclassified tokens. A button copies the totals if you want to share them.

The file stays in the tab. The checker makes no automatic requests and stores no copy. Session logs can contain prompts, private code and credentials. Keep the original file private, including when reporting a bug.

## How the reader counts

- Codex already includes cache reads in input and reasoning in output. The reader uses the last call when the running total advances. It skips repeated totals and flags gaps, including a balance inherited from an earlier session.
- Claude Code reports cache writes and reads separately. A streamed reply can appear on several lines. The reader keeps the highest total and its breakdown seen together for each message ID.
- A partial result means some information is missing. Mixed sessions with distinct IDs, invalid records, lines longer than 8,388,608 JavaScript characters and more than 100,000 unique Claude reply IDs are rejected. Token counts alone cannot tell you the price or quality of a change.

## Check the published project totals

[Try five of the projects](https://opentoken2.vercel.app/tokens) and see the [21 totals](public/project-usage.csv) and [255 cumulative readings](public/project-usage.json) for December 26, 2026. The totals add up to 2,173,876,978 reported tokens. Each project appears once in the CSV. Adding the readings would double-count the same work.

The snapshot comes from the [anonymous OpenToken feed](https://opentoken2.vercel.app/api). Sessions were grouped by files they touched or assigned by hand. Counts can include cached input, work on other machines, overlapping sessions and failed attempts. They describe historical project work. They cannot measure visitor contributions this week. Detroit's timeline ends 305,588 below its project total. Both values are preserved.

With Node 22 or newer, from the repository root, run the following commands. No dependencies are required.

```sh
node --test test/*.test.js
node tools/build-check.mjs
git diff --exit-code public/check.html
node tools/public-projects.mjs verify
```

The last command checks the arithmetic and consistency of the saved public data. It cannot audit private session histories. Pass an optional path to a saved anonymous response to check it against the snapshot. Today's feed may have changed.

For a closer look at how a token target affects the result, [play two builds side by side](https://opentoken2.vercel.app/compare).
