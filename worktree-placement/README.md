# worktree-placement

Puts the worktrees that [Paseo](https://paseo.sh) makes where [Zed](https://zed.dev) puts its own: in a `worktrees` folder next to the repository.

```
~/src/app                          the repository
~/src/worktrees/app/fix-typo/app   a worktree of it, with the slug "fix-typo"
```

Worktrees from both tools end up in one place, and the last folder keeps the repository's name, so editors and terminals show that name as usual.

Paseo's own setting, `worktrees.root`, is one folder for the whole machine, so it cannot follow each repository. This plugin sets the path in the [`worktree.create.before`](https://paseo.sh/docs/reference/plugins#worktreecreatebefore) hook instead. It applies to every repository on the machine and has no settings. A worktree made from another worktree goes next to the main repository too.

## Install

Needs Paseo 0.22.4 or later, with [plugins turned on](../README.md#install), and Git 2.31 or later.

```sh
paseo plugin install git:aviatesk/aviatesk-paseo-plugins:worktree-placement
paseo plugin ls   # worktree-placement should be "running"
```

Worktrees that exist already stay where they are.

## Good to know

- **Archiving**: every worktree of a repository has the same folder name, so don't pass that name to `paseo worktree archive`. Pass the branch, or use `paseo workspace archive <workspace-id>`. The branch stays, and so does the empty `<slug>` folder.
- **A folder that exists already**: Paseo refuses to make the worktree. Choose another slug.
- **Submodules and bare repositories** are not supported: the worktree would end up in the wrong place.
- **If Paseo cannot make worktrees any more**, turn the plugin off with `paseo plugin disable worktree-placement`: an error in the hook stops the worktree from being made.
