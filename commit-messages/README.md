# commit-messages

Shows whole commit messages in [Paseo](https://paseo.sh). Paseo 0.22.4 lists only their first lines, and a tap on one opens its diff, which has no message. On the phone, that diff also stays hidden behind the list.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/dark.png">
  <img src="screenshots/light.png" alt="The Commits tab on a desktop: a list of commits, one of them expanded to its message, next to the diff that was opened from it">
</picture>

This plugin adds a "Commits" tab to the Explorer, next to "Files" and "Changes":

- Tap a commit to read its message, drawn as Markdown. The list stays where it is.
- The first icon next to the author copies the whole message as it was written.
- The second opens Paseo's own diff of the commit. On the phone it closes the Explorer, so that you see the diff.
- A filled dot is a commit that is on a remote branch, as of the last fetch or push. A ring is one that is on none.
- Below the commits of the branch are the 10 before it left its base.

The list is read again every 15 seconds while it is on screen.

## Install

Needs Paseo 0.22.4 or later, with [plugins turned on](../README.md#install).

```sh
paseo plugin install git:aviatesk/aviatesk-paseo-plugins:commit-messages
paseo plugin ls   # commit-messages should be "running"
```

To open the tab, choose "Commits" from the `+` at the top of the Explorer. Each workspace remembers it.

## Limits

- Paseo's own list, in "Changes", stays as it is: plugins cannot change it.
- The list has the same commits as Paseo's, because Paseo shows no diff for others. Of a branch with more than 200 commits, only the latest 200 are shown.
- Paseo shows no diffs of commits while no branch is checked out, or when it cannot find the branch that it made the worktree from. The icon for the diff is missing then, and the last 10 commits are shown.
- Lines that were wrapped at 72 columns or more are shown joined, as they would break twice on a narrow screen. List items, indented lines and code blocks stay apart. A copied message keeps its lines.

## Development

There is nothing to build. In a clone of this repository:

```sh
cd commit-messages
npm ci
npm test
npm run typecheck
paseo plugin install "$PWD"
paseo plugin reload commit-messages   # after a change
```

`server/commits.ts` chooses the base of a branch as Paseo does (`listCheckoutCommits` in its `checkout-git.ts`). If the diff shows "No changes" for a commit that has some, the two have probably drifted apart.
