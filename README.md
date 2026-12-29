# aviatesk-paseo-plugins

My plugins for [Paseo](https://paseo.sh).

| Plugin | What it does |
| --- | --- |
| [paseo-code-editor](paseo-code-editor/README.md) | Opens code files in a [CodeMirror](https://codemirror.net) editor with syntax highlighting, on the phone too. Lists the diagnostics of a whole Julia project. Also colors Julia and TOML code blocks in the chat. |
| [git-history](git-history/README.md) | Shows the history as a graph, with whole commit messages, and opens the diffs of commits. |
| [explorer-tabs](explorer-tabs/README.md) | Switches the tabs of the Explorer with the keyboard. |
| [worktree-placement](worktree-placement/README.md) | Puts the worktrees that Paseo makes next to the repository, where [Zed](https://zed.dev) puts its own. |

Each plugin is a folder of its own and works without the others. I use them with Paseo 0.22.4 on macOS and Linux, from an iPhone and a browser.

## Install

Plugins have to be turned on once on each machine that runs a Paseo daemon:

```sh
paseo daemon config set pluginsEnabled true
```

Then follow the plugin's README. A plugin is installed per daemon, so repeat it on every machine.

Paseo runs plugins without a sandbox, so read the code before you install one, these included.

## License

Copyright 2026 Shuhei Kadowaki. Licensed under the [Apache License 2.0](LICENSE), like Paseo itself.
