# paseo-code-editor

A code editor for [Paseo](https://paseo.sh) that also works on the phone. Paseo 0.22.4 opens files read-only on the iPhone, and shows some languages, such as Julia, without colors. This plugin opens them in [CodeMirror](https://codemirror.net), in a page that is part of the plugin and needs no network.

<table>
  <tr><th>Desktop</th><th>Phone</th></tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="screenshots/desktop-dark.png">
        <img src="screenshots/desktop-light.png" width="600" alt="A Julia file on a desktop: the changed lines are marked next to their numbers, and a mistyped variable is underlined, with its message. The Diagnostics tab next to it lists what was found in the project">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="screenshots/phone-dark.png">
        <img src="screenshots/phone-light.png" width="178" alt="The same file on the phone, while searching it for a word, with the message of the underlined variable open">
      </picture>
    </td>
  </tr>
</table>

## What it does

**Files**: Julia, TOML, JSON, YAML, shell, Python, JavaScript and TypeScript.

- Tap the text to edit it. Edits are saved after 0.8 seconds, and as soon as the keyboard closes.
- When an agent changes the file at the same time, saving stops and you choose between the version on disk (Reload) and yours (Overwrite).
- The bar above the text shows the line of the cursor. The magnifier turns it into a search field, and the button at the left of that field switches to going to a line. With a keyboard, use `Cmd+F` (`Ctrl+F` outside macOS) and `Ctrl+G`.
- Marks next to the line numbers show what differs from the base of the branch, as "All changes" in Paseo's diff does: green for added lines, blue for modified ones, and a red triangle where lines were deleted. In a file with such changes, the bar above the text also counts the added and deleted lines, and its arrows go to the previous and the next one, as do `Ctrl+Alt+P` and `Ctrl+Alt+N`.

**Diagnostics**: a tab with what [JETLS](https://github.com/aviatesk/JETLS.jl) finds in the whole Julia project, also after an agent's edits. Open it with `Ctrl+Alt+D`, with "Show diagnostics" in the Command Center, or with `+` in the Explorer. It needs `jetls` on the `PATH` of the Paseo daemon.

- Once the tab has started the server, the editor underlines what was found, too. Point at an underlined text to read about it. On the phone, tap it, which leaves the keyboard away; a second tap edits the text.
- In a file with diagnostics, the bar above the text counts them, with the icons of the tab. The angles next to the counts go to the previous and the next one and show its message, as do `Ctrl+Cmd+P` and `Ctrl+Cmd+N` on a Mac, or `Shift+F8` and `F8`. Tap a count to hide or show its kind, underlines included, in every file until the app restarts; the angles then skip it. The arrows after them go through the changes.
- Tap a diagnostic in the tab to open the file at that line, in this editor. The numbers at the top show or hide each kind; hints are hidden at first.
- The `<>` button at the top shows each diagnostic with its line of code and the lines next to it. The colors go by these lines alone, so they can be off inside a long string.
- The button at the right of a diagnostic attaches it to the prompt of a chat, alone or with all others of its code, in its file, or in the list. "Diagnostics" in the `+` menu of a prompt offers the same with a search, for the project of the prompt, once its tab has been open. That is the only way for a chat that has not started yet when you are in the phone app, when its prompt is narrow, or when several such chats are on screen, as Paseo does not let the button reach them. While chats that have not started are in front in several projects, it offers the diagnostics of all of these, since Paseo does not tell them apart, and each entry names its project. Paseo also repeats the same search from memory for 30 seconds, even in the prompt of another project, so use the button for what has just changed.
- "Log" shows what the server has printed since it started, as a file that Paseo keeps up to date.
- It covers the package in the folder itself, the packages in it that differ from the base of the branch, and those of the files that you open in this editor.
- When JETLS asks something, such as whether to instantiate the environment, the question appears in the tab, and some diagnostics of that package are missing until you answer.
- The server starts when you open the tab. It stops once neither the tab nor a Julia file in this editor has been on screen for 10 minutes, or when you archive the last workspace of the folder. "Restart" is at the top of the tab, and "Restart language server" in the Command Center.
- If the project sets how [Zed](https://zed.dev) starts JETLS (`lsp.jetls` in `.zed/settings.json`), the server is started in the same way.

**Documentation and definitions**: once the tab has started the server, this editor also shows the type and the documentation of the name under the mouse. On the phone, tap the name, which leaves the keyboard away; a second tap edits the text. While you are editing, a tap only moves the cursor.

- "Go to definition" below the documentation opens the definition in this editor. When there are several, it offers a list. `Cmd+click` (`Ctrl+click` outside macOS), `F12` and `Alt+Enter` go there without the documentation, which `Ctrl+Cmd+H` shows for the name at the cursor on a Mac.
- After a jump within the file, the arrow at the left end of the bar goes back, as does `Ctrl+Alt+←`. Other files open on top, so close them to go back.
- Files outside the workspace that are in no Git repository, such as installed packages and Julia's own files, are read-only, since Paseo would replace even files that are protected from being written. Names in files outside the workspace are not looked up.

Like in any editor, JETLS loads the code of the project, so open the tab only in a checkout that you trust.

**Code blocks in the chat**: Julia and TOML, only in the phone app, where Paseo leaves them plain. This needs a Paseo later than 0.22.4; older versions keep their own blocks. A block gets its colors once it is complete, and blocks over 10,000 characters stay plain, as coloring them would freeze the app for a moment.

## Install

Needs Paseo 0.22.4 or later, with [plugins turned on](../README.md#install), and Node.js 22.18 or later, as Paseo builds the plugin with npm when it installs it.

```sh
paseo plugin install git:aviatesk/aviatesk-paseo-plugins:paseo-code-editor
paseo plugin ls   # paseo-code-editor should be "running"
```

To update it, run `paseo plugin update paseo-code-editor`.

Paseo asks which viewer to use when you open a file: choose "Code editor". With "Don't ask me again", that device keeps the choice for files with the same extension.

## Limits

- Links to a line, such as `foo.jl:123`, open in Paseo's own viewer. On a wide screen, "Open with…" in the tab's menu switches to this editor, at that line. The phone app has no such menu.
- The colors are those of One, Paseo's default syntax theme. Plugins cannot see which theme you chose.
- The marks always compare with the base, whatever you choose in Paseo's diff. After a fetch or a rebase they can be out of date until you open the file again.
- Diagnostics are about the files on disk, without edits that are not saved yet, and leave out files that Git ignores. The folder has to be in a Git repository.
- JETLS 2026-12-18 and older check types again only when an editor saves a file. So after an agent's edit those diagnostics can be out of date, and in the wrong place, until you restart the server, except in files that you have opened in this editor. Others, such as unused bindings, follow within seconds.
- Turning the phone within 0.8 seconds of typing, or while a conflict is open, loses the unsaved edit.
- In the phone app, text cannot be selected across a code block that this plugin draws.

## Development

Paseo does not build a plugin that is installed from a folder, so build it yourself, in a clone of this repository:

```sh
cd paseo-code-editor
npm ci
npm run build
paseo plugin install "$PWD"
```

`npm run build` packs the editor's page and the grammars into `client/*.gen.ts`, which Paseo loads and Git ignores. After a change:

```sh
npm test            # saving, conflicts, highlighting, changes and the language server
npm run test:page   # the editor in a browser, as on the phone and on a desktop; also builds
npm run typecheck   # also builds
paseo plugin reload paseo-code-editor
```

The tests in `browser-tests/` open the editor's page alone, without a Paseo. Their browser has to be downloaded once: `npx playwright-core install chromium-headless-shell`. They do not cover what only the phone has, such as its keyboard.

- To open more kinds of files, add a row to the table in `page/languages.ts`.
- Another language server takes a row like `jetls` in `server/lsp/julia.ts`, and the files to open so that it analyzes the project.
- To color more languages in the chat, add a grammar in `syntax/grammars/` and a row in `syntax/block-languages.ts`.
