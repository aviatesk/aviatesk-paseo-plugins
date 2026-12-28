# paseo-code-editor

A code editor for [Paseo](https://paseo.sh) that also works on the phone. Paseo 0.22.4 opens files read-only on the iPhone, and shows some languages, such as Julia, without colors. This plugin opens them in [CodeMirror](https://codemirror.net), in a page that is part of the plugin and needs no network.

<table>
  <tr><th>Desktop</th><th>Phone</th></tr>
  <tr>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="screenshots/desktop-dark.png">
        <img src="screenshots/desktop-light.png" width="600" alt="A Julia file on a desktop: the changed lines are marked next to their numbers, and the last jump went to a new function">
      </picture>
    </td>
    <td>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="screenshots/phone-dark.png">
        <img src="screenshots/phone-light.png" width="178" alt="The same file on the phone, while searching it for a word">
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
npm test            # saving, conflicts, highlighting and changes
npm run typecheck   # also builds
paseo plugin reload paseo-code-editor
```

- To open more kinds of files, add a row to the table in `page/languages.ts`.
- To color more languages in the chat, add a grammar in `syntax/grammars/` and a row in `syntax/block-languages.ts`.
