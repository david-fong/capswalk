#!/bin/bash
# Run once after cloning and `pnpm install`, via `pnpm run devinit` (see dev-guide.md).
#set -e

declare -r root="$(dirname "${BASH_SOURCE[0]}")/.."
git config --local 'core.hooksPath' "${root}/scripts/githooks"
#git config --local 'core.fsmonitor' 'scripts/githooks/fsmonitor-watchman'

# Whether some worktree (locked or not) has the given branch checked out.
has_worktree() {
  git worktree list --porcelain | command grep -qx "branch refs/heads/$1"
}

if ! has_worktree dist; then
  git worktree add dist/ dist \
  && git worktree lock --reason 'This is the server/npm deployment branch' dist
  # If you already checked out `dist`, then you can just do `git worktree add dist/ dist`.
fi

if ! has_worktree gh-pages; then
  git worktree add dist/client/ gh-pages \
  && git worktree lock --reason 'This is the GitHub Pages deployment branch' client
  # If you already checked out `gh-pages`, then you can just do `git worktree add dist/client/ gh-pages`.
fi

(cd "${root}/scripts/webpack" && pnpm install --frozen-lockfile)
