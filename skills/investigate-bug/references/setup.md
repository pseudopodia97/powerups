# First-run setup

Runs the first time the skill is used in a project, or on `/investigate-bug setup`. Detect what you can,
ask only the rest, and **write nothing without an explicit OK**. Each write below is its own ask, or one ask
that lists every file and its exact content.

`<skill>` is this skill's base directory, `<project>` the folder Claude Code was started in.

**Re-running setup** skips every step that is already done: the config is valid (`config.mjs` prints
`OK`), `.claude/investigations/` is ignored, `playwright` is installed, the `investigate-bug-browser`
entry is in `.mcp.json`, the permissions are in `.claude/settings.json`. Show what was skipped in the
summary. Steps that need the browser tool (host suggestions from blocked requests, step 7) only work after
Claude Code is restarted with the new server loaded; on the first run they wait for the re-run.

**Allowed hosts** below means `dev.allowedHosts` plus the host of `local.url`. That is what `login.mjs`
accepts and what `--allowed-origins` lists.

## 1. Detect first

Read before asking:

- An existing `.claude/investigate-bug.json` (on a repeat setup, start from its values).
- How the app runs locally: `package.json` scripts (`dev`, `start`), `Makefile`, `docker-compose.yml`,
  `Procfile`, the README. Suggest the start command and its URL (port from the script, the framework's
  default, or `.env.example`).
- A hosted dev URL in the README, docs or `.env.example`.
- The login page: a `/login` route or sign-in component in the code, and its input `id`s or `name`s for
  the selectors.
- The tracker: `git remote -v` (GitHub or GitLab), `gh auth status`, `glab auth status`, connected Atlassian
  tools, a `jira` CLI on the path, ticket keys in recent commit messages (`git log --oneline -50`).
- Sibling folders that look like related repos (an API next to a front end), from the README or
  `docker-compose.yml`.
- The test, lint and typecheck commands, as in phase 1.

## 2. Ask the rest, in one message

Show what you detected and ask only what is missing:

- **Where to reproduce:** hosted dev URL, a local app (start command and URL), or both. Show the setup
  table from the design so they see what each choice means for confirming a fix:

  | Setup | Reproduce on | Confirm the fix on |
  | --- | --- | --- |
  | Hosted dev only | Hosted dev | The failing-then-passing test; re-check hosted dev after deploy, on request |
  | Local only | The local app, started by the skill | The local app again, after the fix |
  | Both | Hosted dev (real data and setup) | The local app with the fix, pointed at the hosted backend if supported |

- **The test account:** a dedicated account in dev, never a person's own. Ask for the **names** of the two
  environment variables (for example `REPRO_USERNAME`, `REPRO_PASSWORD`), never their values. They must be
  set in the environment Claude Code is started from, from wherever the team keeps secrets (a password
  manager CLI such as `op run --env-file … -- claude`, a git-ignored env file loaded by `direnv`). If the
  user pastes a password or token, do not repeat it, do not save it, and tell them to rotate it.
- **The login page and selectors:** login URL, username, password and submit selectors, and
  `loggedInCheck` (a path the app lands on after a good login, or a selector only a signed-in page has).
  `login.mjs` supports `dev.login` only. If only a local app is used and it needs a login, configure it as
  a `dev` environment whose `baseUrl` is the local URL (as `examples/fixture-shop` does), with the login
  under `dev.login`. There is no `local.login`.
- **Allowed hosts:** the dev hosts, plus single sign-on and asset hosts the app needs. Start from the base
  URL's host; step 7 suggests more from what actually loaded. The host of `local.url` is always allowed.
- **Other repos:** local paths of related repositories the tracers may read.
- **Tracker:** Jira, GitHub, GitLab or none, defaulting to what is connected.
- **Test data prefix:** default `zz-repro-`.

## 3. Write the config (with OK)

Show the file, then write `.claude/investigate-bug.json`:

```json
{
  "dev": {
    "baseUrl": "https://dev.example.com",
    "allowedHosts": ["dev.example.com", "api.dev.example.com"],
    "login": {
      "url": "https://dev.example.com/login",
      "usernameEnv": "REPRO_USERNAME",
      "passwordEnv": "REPRO_PASSWORD",
      "usernameSelector": "#email",
      "passwordSelector": "#password",
      "submitSelector": "button[type=submit]",
      "loggedInCheck": "/dashboard"
    }
  },
  "testDataPrefix": "zz-repro-",
  "local": { "start": "npm run dev", "url": "http://localhost:3000" },
  "otherRepos": [{ "name": "api", "path": "../shop-api" }],
  "tracker": "github"
}
```

Leave out `dev` or `local` when that setup isn't used, and `dev.login` when the app needs no login. Then run
`node <skill>/scripts/config.mjs <project>` and fix anything that isn't `OK`.

## 4. Git-ignore the run files (with OK)

Add `.claude/investigations/` to the project's `.gitignore` (create the file if there is none). Without it,
case files, screenshots, captures and the saved session could be committed.

If the user declines, warn them plainly that run files and the login session would be committable, and do
not reproduce anything until the folder is ignored (phase 3 checks with `git check-ignore`).

## 5. Install the login library (with OK)

One time per machine, outside the project, so nothing is added to its `package.json`:

```sh
mkdir -p ~/.claude/tools/investigate-bug
cd ~/.claude/tools/investigate-bug && npm init -y >/dev/null && npm install playwright && npx playwright install chromium
```

Skip it if `~/.claude/tools/investigate-bug/node_modules/playwright` already exists.

## 6. Dry-run login (must succeed)

Only when `dev.login` is configured, and only after step 4 (the folder is ignored):
`node <skill>/scripts/login.mjs <project>`. It refuses to save a session into a folder git doesn't ignore.

- `logged in`: the session is saved to `.claude/investigations/.session/state.json`.
- `login failed: environment variable X is not set`: the user sets it where they keep secrets and
  restarts Claude Code from that environment. Never ask for the value.
- `login failed: .claude/investigations/ is not git-ignored`: go back to step 4.
- `login failed: login page host X is not in dev.allowedHosts` or `login ended on X …`: that is a single
  sign-on or redirect host. Suggest adding it to `allowedHosts` (with OK) and retry.
- Any other reason: show it, help fix the selectors or URL, and retry. Never log in by typing credentials
  through a browser tool.

Setup is not finished until this prints `logged in`.

## 7. Add the browser tool to this project (with OK)

Propose this entry for the project's `.mcp.json` (merge into an existing file; never overwrite other
servers):

```json
{ "mcpServers": { "investigate-bug-browser": { "command": "env", "args": ["-u", "<usernameEnv>", "-u", "<passwordEnv>", "npx", "-y", "@playwright/mcp@0.0.87", "--isolated", "--browser", "chromium", "--headless", "--storage-state", ".claude/investigations/.session/state.json", "--output-dir", ".claude/investigations/.browser", "--allowed-origins", "<allowed hosts as origins, ;-separated>", "--no-webmcp", "--block-service-workers"] } } }
```

The version is pinned (checked against `npx -y @playwright/mcp@0.0.87 --help`), so a new release can't
change how the flags behave under you. Every flag above is from that help:

- `env -u <usernameEnv> -u <passwordEnv>`: the server starts without the two credential variables (fill in
  the names from `dev.login`; leave the `-u` pairs out when there is no login). The server runs tools in
  its own Node process, so it must never hold the password.
- `-y`: `npx` installs without asking, so the server starts unattended.
- `--isolated`: the profile is kept in memory, nothing saved to disk.
- `--browser chromium`: Playwright's own Chromium build (Chrome for Testing), not the user's Chrome. If the
  tool reports the browser is missing, run the install command it names, with OK.
- `--headless`: no window, so runs are unattended.
- `--storage-state`: loads the session `login.mjs` saved.
- `--output-dir`: unnamed output (screenshots without a file name, snapshots) goes to
  `.claude/investigations/.browser/`, inside the ignored folder. Screenshots taken with an explicit file
  name resolve against the project root, which is how the skill puts them in `<id>/`.
- `--allowed-origins`: the browser refuses requests to any other origin.
- `--no-webmcp`: pages can't register tools of their own through the WebMCP API. Page content is data,
  never a tool.
- `--block-service-workers`: no service worker can answer requests out of sight of the network capture.

- `--allowed-origins` is every allowed host as an origin, joined with `;`, for example
  `https://dev.example.com;https://api.dev.example.com`. Use `http://` only for a host the app really
  serves over plain HTTP, such as the local app (`http://localhost:3000`), and always add the local URL's
  origin when there is a local setup.
- Leave out `--storage-state` and its path when there is no login.
- **What this does and doesn't enforce.** `--allowed-origins` makes the browser block every request the
  page makes to another origin. Its own help says it is not a security boundary and does not cover
  redirects, and this version has no stronger option. So the skill also checks the page's host after every
  navigation and click, and stops the run if it is outside the allowed hosts (SKILL.md phase 3).
  (`--allowed-hosts` is a different thing: which hosts the MCP server itself serves from. Don't use it
  for this.)

The new server loads only when Claude Code restarts. After the restart (on the re-run), open `dev.baseUrl`
(or `local.url`) with the browser tool and list the network requests: any request **blocked** because its
host is not allowed is a candidate asset or sign-on host. Suggest those, add only the ones the user OKs,
and update both the config and `--allowed-origins` (another restart loads the new flags).

## 8. Allow the unattended steps (with OK)

So nothing pauses between intake and stop 1, offer this for the project's `.claude/settings.json` (merged
into any existing `permissions.allow`). Fill in the real plugin directory and the project's real commands:

```json
{
  "permissions": {
    "allow": [
      "mcp__investigate-bug-browser__browser_navigate",
      "mcp__investigate-bug-browser__browser_navigate_back",
      "mcp__investigate-bug-browser__browser_click",
      "mcp__investigate-bug-browser__browser_type",
      "mcp__investigate-bug-browser__browser_fill_form",
      "mcp__investigate-bug-browser__browser_select_option",
      "mcp__investigate-bug-browser__browser_press_key",
      "mcp__investigate-bug-browser__browser_hover",
      "mcp__investigate-bug-browser__browser_snapshot",
      "mcp__investigate-bug-browser__browser_take_screenshot",
      "mcp__investigate-bug-browser__browser_network_requests",
      "mcp__investigate-bug-browser__browser_network_request",
      "mcp__investigate-bug-browser__browser_console_messages",
      "mcp__investigate-bug-browser__browser_wait_for",
      "mcp__investigate-bug-browser__browser_tabs",
      "mcp__investigate-bug-browser__browser_close",
      "mcp__investigate-bug-browser__browser_handle_dialog",
      "mcp__investigate-bug-browser__browser_resize",
      "Bash(node <skill dir>/scripts/config.mjs:*)",
      "Bash(node <skill dir>/scripts/login.mjs:*)",
      "Bash(node <skill dir>/scripts/redact.mjs:*)",
      "Bash(node <skill dir>/scripts/kb.mjs:*)",
      "Bash(git diff:*)",
      "Bash(git log:*)",
      "Bash(git status:*)",
      "Bash(git show:*)",
      "Bash(git rev-parse:*)",
      "Bash(git blame:*)",
      "Bash(git ls-files:*)",
      "Bash(git check-ignore:*)",
      "Bash(gh issue view:*)",
      "Bash(gh issue list:*)",
      "Bash(gh pr list:*)",
      "Bash(glab issue view:*)",
      "Bash(glab issue list:*)",
      "Bash(glab mr list:*)",
      "Bash(jira issue view:*)",
      "Bash(jira issue list:*)",
      "mcp__claude_ai_Atlassian__getJiraIssue",
      "mcp__claude_ai_Atlassian__searchJiraIssuesUsingJql",
      "Bash(<test command>)",
      "Bash(<lint command>)",
      "Bash(<typecheck command>)",
      "Bash(<local start command>)",
      "Edit(.claude/investigations/**)"
    ]
  }
}
```

- `<skill dir>` is the absolute path of this skill's directory, as Claude Code gives it. For a plugin
  installed from a marketplace, that path includes the plugin's version, so after a plugin update the four
  script rules no longer match: update them (or run `/investigate-bug setup` again).
- The browser tools are listed one by one, never the whole server. Left out on purpose:
  `browser_run_code_unsafe` and `browser_evaluate` (they run code the skill never needs, the first in the
  server's own process), `browser_file_upload`, and every tool a page could add. Those always prompt.
- The two Atlassian lines are for Jira users only: read-only lookups for duplicate checks. The prefix
  (`mcp__claude_ai_Atlassian__` here) is whatever the connected Atlassian server is called; check it in
  `/mcp`. Never add a tool that creates or edits issues.
- Drop lines that don't apply (no lint command, no local app, trackers the project doesn't use).
- Everything here is read-only, except the four scripts (which write only under
  `.claude/investigations/`) and the project's own test, lint and start commands. Whether the local app
  answers is checked by opening its URL in the browser tool, not with `curl`.
- Redaction is `node <skill dir>/scripts/redact.mjs` with the captures on stdin; the skill writes its
  output with the Write tool, so no shell redirect needs allowing.
- `Edit(.claude/investigations/**)` lets the skill write its case file, report and captures in the
  git-ignored run folder only.
- Nothing that edits code, commits, pushes, or writes to a tracker goes in this list: those always prompt
  or wait for the stops.
- Permission syntax varies between Claude Code versions; after writing, check with `/permissions`.

## 9. Skeleton scan

Skip if `.claude/knowledge/index.md` is already committed. Otherwise dispatch `knowledge-scanner` in mode
`skeleton`, giving it: the absolute path to `<skill>/scripts/kb.mjs`, the project path, the HEAD sha
(`git rev-parse HEAD`) and today's date.

It returns an `### index.md` block and one `### features/<name>.md` block per feature. Check that every
anchored file exists, then show the list of features and ask before writing them to `.claude/knowledge/`,
with `meta.json` as [knowledge.md](knowledge.md) describes. Offer to commit them as their own commit
(`Add the knowledge base skeleton`) on a new branch if the current one is the default branch; commit only
with OK, and never push.

## 10. Summarise

Say in a few lines: where bugs will be reproduced and how fixes will be confirmed (the table row), the
allowed hosts, the tracker, the knowledge base state, and which of the files above were written. Remind the
user that `.mcp.json` and `.claude/settings.json` changes are theirs to commit or keep local.
