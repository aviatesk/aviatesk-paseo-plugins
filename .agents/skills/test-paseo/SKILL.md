---
name: test-paseo
description: Try the Paseo plugins of ~/paseo-plugins in a throwaway Paseo daemon and its web app, driven by a headless Chromium at phone and desktop size, all inside the agent's sandbox. Use whenever a change to one of these plugins should be seen working (its UI, its daemon code, a screenshot), when checking that the plugins work with a new Paseo version, or when starting a new plugin there.
---

# A throwaway Paseo

The user's own daemon runs outside any sandbox and is closed to agents: installing and reloading plugins there (`paseo plugin install`, `paseo plugin reload`) is the user's to do, after they have read the diff. Try changes in a throwaway daemon instead. Unlike an Obsidian, it is a plain Node process with a web app, so an agent starts it, looks at it and stops it by itself.

This skill's files are in `.agents/skills/test-paseo/` of the plugins' repository, `~/paseo-plugins`. Run the scripts by their path there, whatever folder the session is in.

## Setting up

Once per checkout: `npm ci` in `scripts/` (Playwright's driver), and in the folder of each plugin with a `package.json`. `playwright-core` finds the browser that Playwright downloaded for the same version; when it is missing, ask the user to run `npx playwright@1.62.1 install chromium-headless-shell`.

The daemon loads plugins from their folders as they are, and builds nothing: run `npm run build` in `paseo-code-editor` after changing it.

## Running

```sh
cd ~/paseo-plugins/.agents/skills/test-paseo/scripts
node with-paseo.mjs "node smoke.mjs phone" "node smoke.mjs mac"
```

`with-paseo.mjs` makes a home, a port and a small git project of their own for the run, starts the daemon that `paseo` on `PATH` is, waits until the plugins run, and runs the commands given, all at the same time. Then it stops the daemon and deletes the home and the project. Several runs can go on at once. The head of the script lists its options and the variables that the commands get. In short:

- `--plugin DIR` loads only that plugin (repeat it for more), a folder outside this repository too. Without it, every plugin here is loaded.
- `--project DIR` opens a repository in place of the small one. Plugins can write to it, so give a clone, not the user's checkout.
- `$TEST_PASEO_OUT` is kept: screenshots, `daemon.log`, and `told.jsonl` with the prompts that the stand-in agent got. The last line printed names it. Delete it when done.
- To use the CLI on the throwaway daemon, pass `--host "$TEST_PASEO_HOST"` every time: `paseo plugin logs git-history --host "$TEST_PASEO_HOST"`.

Start with `smoke.mjs`, which checks that the app comes up with the plugins, and copy it for a check of your own. Keep scripts for one task in `$TMPDIR` (import `browser.mjs` by its full path), and add one here only when later tasks will want it.

A plugin that fails to load ends the run with the table of `paseo plugin ls`, which has the error.

## Driving the app

`browser.mjs` has what most scripts need: `launch("phone" | "mac")`, `openWorkspace(page)`, `openExplorer(page, "History")` (a plugin's tab too), `visible(page, text)` and `shot(page, name)`.

- Paseo keeps hidden copies of its screens mounted, so look for what is visible (`visible`), and take the last match.
- Commands that run at the same time share the daemon. Give each a workspace of its own, as `smoke.mjs` does, or they open each other's chats.
- After a sheet or a menu closes, wait about 0.8 s: taps land on it while it slides out.
- The prompt is a `contenteditable` since Paseo 0.23.0, not a `textarea`.
- `HtmlFrame` content (the editor) is in an iframe: go through `page.frames()`.
- For a chat without a real agent, `paseo run --provider echo --workspace ID PROMPT`. It answers `say: TEXT` with TEXT, Markdown included, and anything else with "Understood."
- In Claude Code's sandbox, watching files falls back to polling, so a change on disk takes about 3.5 s to show.

## What it does not show

The page at phone size is the web app, not the iPhone's. Say so when reporting, and ask the user to look at these on the phone:

- code that runs only there (`layout.platform !== "web"`), such as the code blocks of `paseo-code-editor` in the chat
- the on-screen keyboard, scrolling and gestures
- the look of native parts (Liquid Glass, SF Symbols, native menus and sheets)

## After an update of Paseo

Run `smoke.mjs` as above, then typecheck against the new SDK in a copy of the plugin (`npm install --save-dev --save-exact @getpaseo/plugin@VERSION`, `npm run typecheck`, `npm test`), so that the checkout's `package.json` changes only when the user wants the bump.
