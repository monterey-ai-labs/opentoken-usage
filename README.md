# Your year in coding tokens

[Compare two Codex runs](https://opentoken2.vercel.app/check#golf) from the same Tiny Golf request or [check your own sessions](https://opentoken2.vercel.app/check). The files stay on your device.

[![Example skyline. Each building represents a month of tokens.](public/year.png)](https://opentoken2.vercel.app/year)

[Build your skyline](https://opentoken2.vercel.app/year) or [download the ZIP](https://github.com/monterey-ai-labs/opentoken-usage/archive/refs/heads/main.zip), unzip it and open **public/year.html** offline. No install, account or uploads.

1. Choose a UTC year and one or more local session logs. You can select a whole folder. Common locations are [~/.codex/sessions](https://github.com/openai/codex/blob/main/codex-rs/rollout/src/recorder.rs) and [~/.claude/projects](https://code.claude.com/docs/en/how-claude-code-works). On macOS press Command Shift G in the file picker and paste the path. Select only the logs you intend to read.
2. Review the monthly chart, daily table and share of usage that came from cache. To combine both apps, add a second folder. The browser rereads your selection and checks for repeated calls. Clear releases the chosen files.
3. Your busiest month gets six floors. Other months scale to that peak. Pick a building to see its cache range or open a private preview in [Open City](https://opentoken2.vercel.app/city). The city link carries the building design. You can edit it and decide whether to publish it.
4. Save a skyline PNG or copy the skyline link. Both show relative monthly activity, cache bands, year, lighting and the coverage label. Exact counts stay on your device. Anyone can read or change the link.
5. For a different view, preview the token mix card further down. The link and image show the year, coverage label and percentages rounded to tenths. Checking the box adds counts by token type, total tokens, active days and calls. The numbers are in the link fragment and anyone with it can read or edit them. No session names, prompts, per-day activity or account details are included.

The year view uses only timestamped calls in your selection. A day with a reading counts once. It cannot measure hours, money or productivity. Codex balances and repeated calls with identical timestamps and counters are deduplicated. Claude replies are grouped by message ID, keeping the largest reading and the earliest valid date. Copied sessions with changed identifiers and dates can still overlap. Separate calls with identical counters and timestamps may appear as one.

Only .jsonl files are read. Limits are 20,000 files and 16 GiB in a batch, 2 GiB per file, 8 MiB per line, 100,000 readings per file and 250,000 distinct calls overall. The page marks partial counts. Check skipped files and use a smaller selection when a limit is reached. The total only covers local logs you still have.

## Run from a terminal

With Node 22 or newer, run either command from this checkout. No package install is needed. Replace `./selected-logs` with one or more local Codex or Claude Code JSONL files or folders you choose.

```sh
node tools/year.mjs --year 2026 ./selected-logs
node tools/year.mjs --year 2026 ./selected-logs --skyline
```

The first command prints a private breakdown and flags incomplete estimates. The default year is the current UTC year. Use `--year` for 2025 through 2039. Folder scans include `.jsonl` files in subfolders and skip symbolic links. Use a direct path without links. Both commands work offline and leave files untouched.

`--skyline` prints only a link for you to share. Anyone with it can see the year, whether the estimate is partial and the monthly pattern. Empty months leave gaps. Heights range from one to six floors relative to your busiest month. Color shows the share of tokens read from cache. Cream is under 25%, apricot starts at 25%, teal at 50% and indigo at 75%. The link contains no exact counts, prompts, names or file paths.

## Compare two coding sessions

[Check one session](https://opentoken2.vercel.app/check) or [download the ZIP](https://github.com/monterey-ai-labs/opentoken-usage/archive/refs/heads/main.zip), unzip it and open **public/check.html** offline. No install, server or account.

Choose a single Codex or Claude Code session ending in `.jsonl`. You can disconnect before choosing a file. The page shows new input, cache reads, cache writes when available, output and any unclassified tokens. A button copies the totals if you want to share them.

The file stays in the tab. The checker makes no automatic requests and stores no copy. Session logs can contain prompts, private code and credentials. Keep the original file private, including when reporting a bug.

To compare, choose **Compare a second run**. Switch off **Include cache reads** to subtract input the tool already saw. For [the Tiny Golf example](https://opentoken2.vercel.app/check#golf), 21,650 and 98,155 counted tokens become 14,866 and 16,031 after that adjustment. Each example uses one final reading from the [published runs](https://opentoken2.vercel.app/compare/checks). Choose **Replace A** or **Replace B** to bring in a different run.

You can preview a Markdown table for a pull request or copy a link someone else can open and compare against. These include exact counts, even cache reads you hid, the app, the number of readings and whether any totals are partial. Only share them if you are comfortable with that. The data is in the URL fragment. Anyone can edit the numbers, so a link cannot prove what happened.

### Compare sessions from a terminal

With Node 22 or newer, run these commands from this checkout using one or two local Codex or Claude Code session files. Replace `A.jsonl` and `B.jsonl` with direct paths, without symbolic links. The command works offline with no package install.

```sh
node tools/receipt.mjs A.jsonl
node tools/receipt.mjs A.jsonl B.jsonl
```

The private summary shows exact counts and the difference between runs (B minus A). Compare the total with the row that subtracts known cache reads. Cache writes and unclassified tokens stay in that row. Partial results may miss readings, and the tools can count tokens differently. Counts alone cannot tell you the price or quality of a run.

To share, choose one of these options. Either prints the app, exact counts and partial status in an editable link. The Markdown table includes that link. Anyone who receives it can read those details. No prompts, IDs, filenames or paths are included. The command never uploads a file or posts anything.

```sh
node tools/receipt.mjs --link A.jsonl B.jsonl
node tools/receipt.mjs --markdown A.jsonl B.jsonl
```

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
node tools/build-year.mjs
git diff --exit-code public/check.html public/year.html
node tools/public-projects.mjs verify
```

The last command checks the arithmetic and consistency of the saved public data. It cannot audit private session histories. Pass an optional path to a saved anonymous response to check it against the snapshot. Today's feed may have changed.

For a closer look at how a token target affects the result, [play two builds side by side](https://opentoken2.vercel.app/compare).
