# git-history

Shows the history of a repository in [Paseo](https://paseo.sh) as a graph, with whole commit messages. Paseo 0.22.4 lists only the first lines of the commits of a branch, and a tap on one opens its diff, which has no message. On the phone, that diff also stays hidden behind the list.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/dark.png">
  <img src="screenshots/light.png" alt="The History tab on a desktop: a graph of commits, one of them expanded to its message, next to the diff that was opened from it">
</picture>

This plugin adds a "History" tab to the Explorer, next to "Files" and "Changes":

- "This branch" starts at the commit that is checked out. Below the commits of the branch come those of its base, such as `main`, whose line stays at the left edge.
- "All branches" has every branch, here and on the remotes, and every tag, with the newest commits first.
- Tap a commit to read its message, drawn as Markdown. The list stays where it is.
- The first icon next to the author copies the whole message as it was written.
- The second opens Paseo's own diff of the commit. On the phone it closes the Explorer, so that you see the diff.
- A filled dot is a commit that is on a remote branch, as of the last fetch or push. A ring is one that is on none.
- Older commits are read as you scroll.

The plugin only reads: it has no command that changes the repository. While the tab is on screen, it checks every 15 seconds whether a branch or a tag has moved, and reads the list again if so.

## Install

Needs Paseo 0.22.4 or later, with [plugins turned on](../README.md#install).

```sh
paseo plugin install git:aviatesk/aviatesk-paseo-plugins:git-history
paseo plugin ls   # git-history should be "running"
```

To open the tab, choose "History" from the `+` at the top of the Explorer. Each workspace remembers it.

It replaces `commit-messages`, which had the list without the graph. If you have that one, remove it with `paseo plugin remove commit-messages`.

## Limits

- Paseo's own list, in "Changes", stays as it is: plugins cannot change it.
- The icon for the diff is only on the commits in Paseo's own list, because it shows no diff for others: those that the branch has and its base does not, and the 10 before them. It is on none while no branch is checked out, or when Paseo cannot find the branch that it made the worktree from.
- At most 10,000 commits are listed.
- "This branch" leaves the base out when the branch has nothing that the base lacks, as right after it was made. The same goes for the branch of that name on the remote.
- The graph is six columns wide at most, to leave room for the subjects on a phone. Lines further right share the last column, in gray.
- Lines of a message that were wrapped at 72 columns or more are shown joined, as they would break twice on a narrow screen. List items, indented lines and code blocks stay apart. A copied message keeps its lines.

## Development

There is nothing to build. In a clone of this repository:

```sh
cd git-history
npm ci
npm test
npm run typecheck
paseo plugin install "$PWD"
paseo plugin reload git-history   # after a change
```

`server/base.ts` chooses the base of a branch as Paseo does (`listCheckoutCommits` in its `checkout-git.ts`). If the diff shows "No changes" for a commit that has some, the two have probably drifted apart.
