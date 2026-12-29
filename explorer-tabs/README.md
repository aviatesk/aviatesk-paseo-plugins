# explorer-tabs

Switches the tabs of the Explorer in [Paseo](https://paseo.sh) with the keyboard. Paseo's own keys for the previous and next tab only reach the panes in the middle, and only "Files" and "Changes" have keys of their own.

| Action | Keys |
| --- | --- |
| Next Explorer tab | `Option+Tab` |
| Previous Explorer tab | `Option+Shift+Tab` |

- The keys work while you type in the prompt, and the prompt keeps the focus.
- They go through every tab of the Explorer, those of other plugins too, and around at the ends.
- When the Explorer is hidden, the first press shows it at the tab it had.
- Both actions are in the Command Center too. To change the keys, go to Settings → Shortcuts. Linux and Windows need that, as they switch windows with `Alt+Tab`.

## Install

Needs Paseo 0.22.4 or later, with [plugins turned on](../README.md#install).

```sh
paseo plugin install git:aviatesk/aviatesk-paseo-plugins:explorer-tabs
paseo plugin ls   # explorer-tabs should be "running"
```

## Limits

The keys do nothing while the cursor is in the editor of [paseo-code-editor](../paseo-code-editor/README.md), as with Paseo's own shortcuts. Click outside the editor first.
