---
name: lancement
description: "Set up how the app starts this project (dev server, front, services), prepares a fresh copy and makes its worktrees. Use when the project has no processes in the app, or the user wants to change them."
---

# How the project starts

One file, `.vibecoder/project.json`, in the main copy of the repository, not in a worktree (mcp__vibecoder__screen gives its path, under `processes.file`). The app keeps it out of git.

```json
{
  "commands": [
    { "name": "server", "run": "npm run dev" },
    { "name": "front", "run": "npm run dev", "cwd": "frontend" }
  ],
  "setup": ["npm ci"],
  "worktree": {
    "create": "yarn setup-worktree \"$VIBECODER_BRANCH\" \"$VIBECODER_BASE\"",
    "remove": "yarn cleanup-worktree \"$VIBECODER_BRANCH\"",
    "dir": "../projet-worktrees/{branch}"
  }
}
```

- `commands`: only what keeps running (servers, watchers), as typed in a terminal at the project's folder, or at `cwd`. One orchestrator (process-compose, docker compose) over its parts. The app runs them with `bash -ic`, in the user's box when their agent runs in one.
- `setup`: the one-shot commands that prepare a fresh copy, in order.
- `worktree`: only if the project has its own script. Without it, the app uses `git worktree add`, then `setup`.

Look in AGENTS.md, README, package.json, process-compose.yaml, Makefile, compose files. Keep what the file already has, unless asked. Then start one with mcp__vibecoder__process and read its log.
