# investigate-bug Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the `investigate-bug` skill in the `custom-tailored-claude-skills` plugin: intake → feature map → unattended reproduction in dev → parallel tracing → stop 1 → fix and verify → stop 2, with a committed, self-refreshing project knowledge base.

**Architecture:** A lead skill (`skills/investigate-bug/SKILL.md`) runs the phases and both stops, and dispatches four plugin subagents (`agents/*.md`). Everything that must be exact or must keep secrets out of the model lives in small, tested Node scripts the skill calls: config validation, login, redaction of captures, and knowledge-base freshness. The browser is Playwright MCP, added to each project at setup, loaded with the saved session and an origin allowlist.

**Tech Stack:** Markdown skill and agent files; Node.js ESM scripts (`.mjs`) using only built-ins, tested with `node --test`; `playwright` (library, loaded at runtime from a tool folder, never added to the user's project) for login; Playwright MCP for browsing.

**Spec:** `docs/superpowers/specs/2026-12-11-investigate-bug-design.md` (commit `dc4f2a9`). Read it before any task.

## Global Constraints

- Scripts use Node built-ins only, run on Node ≥ 18, and are ESM (`.mjs`). The only third-party code is `playwright`, resolved at runtime from `~/.claude/tools/investigate-bug/node_modules`; it is never added to the plugin's or the user's `package.json`.
- The test account password never reaches the model: no script prints, logs, returns or writes it, including in error messages.
- The browser may only reach the allowed hosts (`dev.allowedHosts` plus the host of `local.url`), in two layers. *Amended during the build (2026-12-11):* Playwright MCP's `--allowed-origins` blocks off-list requests but, per 0.0.87's own help, is not a security boundary and doesn't cover redirects; the lead checks the page and tab host after every browser call and stops on a mismatch. Residual risk: one off-list page may load before the check stops the run.
- Config file: `.claude/investigate-bug.json`. Run files: `.claude/investigations/<id>/` (git-ignored). Session: `.claude/investigations/.session/state.json` (git-ignored, mode `0600`). Knowledge base: `.claude/knowledge/` (committed, only with the user's OK).
- Test data prefix default: `zz-repro-`. Knowledge expiry: 90 days. At most 3 parallel tracers. At most 5 "not reproduced" variations.
- No subagent may edit files. `knowledge-scanner` runs with `model: haiku`.
- Nothing from any employer: invented examples only.
- Commits: personal identity (already set repo-locally), no `Co-Authored-By` line, never push without asking.

## Review Focus

1. **Single sign-on login** that redirects to another host (Auth0, Okta, Google): if that host is not in `allowedHosts`, login must fail with a message naming the host, not hang or silently succeed. → Task 3.
2. **Environment variable set but empty** (`REPRO_PASSWORD=""`): treated as missing, with the variable's *name* in the error. → Task 3.
3. **A knowledge fact anchored to a file that was renamed or deleted:** freshness reports `missing`, it does not crash or report `fresh`. → Task 4.
4. **Captured response bodies that are not JSON, binary, or very large:** redaction never throws, and truncates bodies over 20 kB. → Task 2.
5. **A project with only a local app and no hosted dev** (or only hosted): config is valid; with neither, it is invalid with a clear message. → Task 1.

---

## File structure

```
package.json                                  "test": "node --test" (no dependencies)
.gitignore                                    node_modules/
skills/investigate-bug/
  SKILL.md                                    lead investigator: phases 0–8, both stops, rules
  references/setup.md                         first-run setup conversation, MCP and permissions snippets
  references/report.md                        stop-1 and stop-2 report formats
  references/knowledge.md                     knowledge base format and update rules
  references/tracker.md                       Jira / GitHub / GitLab read, create, update commands
  scripts/config.mjs                          load + validate .claude/investigate-bug.json
  scripts/redact.mjs                          redact network captures before saving
  scripts/login.mjs                           log in from env vars, save session state
  scripts/kb.mjs                              knowledge-base freshness and change detection
  scripts/test/*.test.mjs                     tests for the four scripts
agents/bug-tracer.md
agents/bug-sibling-finder.md
agents/fix-verifier.md
agents/knowledge-scanner.md
scripts/lint-plugin.mjs                       structural checks for skills and agents
scripts/test/lint-plugin.test.mjs
examples/fixture-shop/                        tiny app with a planted bug, for the end-to-end run
```

---

### Task 1: Config loading and validation

**Files:**
- Create: `package.json`, `.gitignore`, `skills/investigate-bug/scripts/config.mjs`
- Test: `skills/investigate-bug/scripts/test/config.test.mjs`

**Interfaces:**
- Produces: `loadConfig(projectDir: string): Config | null` (null when the file is absent; throws `ConfigError` on invalid JSON); `validateConfig(cfg: object): { ok: boolean, errors: string[] }`; `export class ConfigError extends Error`. `Config` is the JSON shape in the spec's "Configuration" section plus `local?: { start: string, url: string }` and `otherRepos?: { name: string, path: string }[]`.
- CLI: `node config.mjs <projectDir>` prints `OK` or one error per line, exit 0 / 1.

- [ ] **Step 1: Write the failing tests**

```js
test('valid hosted-only config', () => assert.deepEqual(validateConfig(hosted()), { ok: true, errors: [] }))
test('valid local-only config', () => assert.equal(validateConfig({ local: { start: 'npm run dev', url: 'http://localhost:3000' }, testDataPrefix: 'zz-repro-', tracker: 'none' }).ok, true))
test('neither hosted nor local is invalid', () => assert.match(validateConfig({ tracker: 'none' }).errors[0], /dev\.baseUrl or local/))
test('baseUrl host must be in allowedHosts', () => assert.match(validateConfig(hosted({ allowedHosts: ['other.example.com'] })).errors.join(), /dev\.example\.com.*allowedHosts/))
test('login env fields must be variable names, not values', () => assert.match(validateConfig(hosted({ passwordEnv: 'hunter2 pass' })).errors.join(), /passwordEnv must be an environment variable name/))
test('the error never echoes the rejected passwordEnv value', () => assert.doesNotMatch(validateConfig(hosted({ passwordEnv: 'hunter2 pass' })).errors.join(), /hunter2/))
test('tracker must be one of jira, github, gitlab, none', () => assert.equal(validateConfig(hosted({ tracker: 'linear' })).ok, false))
test('missing file returns null', () => assert.equal(loadConfig(emptyTmpDir()), null))
```

`hosted(overrides)` builds the spec's example config with `overrides` merged into `dev.login`, `dev`, or the top level by key.

- [ ] **Step 2: Run `npm test` and confirm these fail** (module not found).
- [ ] **Step 3: Implement `config.mjs`.** Env-name rule: `/^[A-Z_][A-Z0-9_]*$/`. Defaults when absent: `testDataPrefix: 'zz-repro-'`, `tracker: 'none'`.
- [ ] **Step 4: Run `npm test`; all pass.**
- [ ] **Step 5: Commit** `Add investigate-bug config validation`.

---

### Task 2: Redacting captures

**Files:**
- Create: `skills/investigate-bug/scripts/redact.mjs`
- Test: `skills/investigate-bug/scripts/test/redact.test.mjs`

**Interfaces:**
- Produces: `redactCapture(c: Capture): Capture` where `Capture = { method, url, status, requestHeaders?, responseHeaders?, requestBody?, responseBody? }` (bodies are strings). CLI: `node redact.mjs < in.json > out.json` (array of captures).

- [ ] **Step 1: Write the failing tests**

```js
test('sensitive headers are replaced', () => {
  const out = redactCapture({ method: 'PUT', url: '/x', status: 400, requestHeaders: { Authorization: 'Bearer abc', Cookie: 's=1', 'X-Api-Key': 'k' } })
  assert.deepEqual(out.requestHeaders, { Authorization: '[redacted]', Cookie: '[redacted]', 'X-Api-Key': '[redacted]' })
})
test('JSON body keys matching token|secret|password|session are redacted at any depth', () => {
  const out = redactCapture({ method: 'POST', url: '/login', status: 200, responseBody: JSON.stringify({ user: { name: 'a', accessToken: 't' }, password: 'p' }) })
  assert.deepEqual(JSON.parse(out.responseBody), { user: { name: 'a', accessToken: '[redacted]' }, password: '[redacted]' })
})
test('JWT-shaped strings in non-JSON bodies are redacted', () => assert.doesNotMatch(redactCapture({ method: 'GET', url: '/', status: 200, responseBody: 'x eyJhbGciOi.eyJzdWIiOi.c2ln y' }).responseBody, /eyJ/))
test('query parameters named token or key are redacted in the url', () => assert.equal(redactCapture({ method: 'GET', url: '/a?token=abc&page=2', status: 200 }).url, '/a?token=%5Bredacted%5D&page=2'))
test('binary or non-JSON bodies never throw', () => assert.doesNotThrow(() => redactCapture({ method: 'GET', url: '/f', status: 200, responseBody: '\u0000ÿ%PDF' })))
test('bodies over 20 kB are truncated with a marker', () => assert.match(redactCapture({ method: 'GET', url: '/', status: 200, responseBody: 'a'.repeat(30000) }).responseBody, /\[truncated 10000 bytes\]$/))
```

Header names to redact (case-insensitive): `authorization`, `cookie`, `set-cookie`, `x-api-key`, `proxy-authorization`, and any name matching `/token|secret|session/i`.

- [ ] **Step 2: Run `npm test`; confirm failures.**
- [ ] **Step 3: Implement `redact.mjs`.** Redact before truncating.
- [ ] **Step 4: Run `npm test`; all pass.**
- [ ] **Step 5: Commit** `Redact network captures before they are saved`.

---

### Task 3: Login script

**Files:**
- Create: `skills/investigate-bug/scripts/login.mjs`
- Test: `skills/investigate-bug/scripts/test/login.test.mjs`

**Interfaces:**
- Consumes: `loadConfig`, `validateConfig` (Task 1).
- Produces: `login({ config, env, statePath, chromium }): Promise<{ ok: true } | { ok: false, reason: string }>`. `chromium` is injectable (tests pass a fake with `launch() → browser → newContext() → page` exposing `goto`, `fill`, `click`, `waitForURL`, `url()`, and `context.storageState({ path })`). CLI: `node login.mjs <projectDir>` loads `playwright` from `~/.claude/tools/investigate-bug/node_modules`, prints only `logged in` or `login failed: <reason>`, exit 0 / 1.

- [ ] **Step 1: Write the failing tests**

```js
test('missing env var names the variable, not a value', async () => {
  const r = await login({ config: cfg(), env: { REPRO_USERNAME: 'u' }, statePath, chromium: fake() })
  assert.deepEqual(r, { ok: false, reason: 'environment variable REPRO_PASSWORD is not set' })
})
test('an empty env var counts as missing', async () => {
  const r = await login({ config: cfg(), env: { REPRO_USERNAME: 'u', REPRO_PASSWORD: '' }, statePath, chromium: fake() })
  assert.match(r.reason, /REPRO_PASSWORD is not set/)
})
test('successful login saves state with mode 0600', async () => {
  const r = await login({ config: cfg(), env: creds(), statePath, chromium: fake({ finalUrl: 'https://dev.example.com/dashboard' }) })
  assert.deepEqual(r, { ok: true }); assert.equal(statSync(statePath).mode & 0o777, 0o600)
})
test('ending on a host outside allowedHosts fails and names the host', async () => {
  const r = await login({ config: cfg(), env: creds(), statePath, chromium: fake({ finalUrl: 'https://login.sso-provider.com/authorize' }) })
  assert.deepEqual(r, { ok: false, reason: 'login ended on login.sso-provider.com, which is not in dev.allowedHosts' })
})
test('loggedInCheck not reached fails without saving state', async () => {
  const r = await login({ config: cfg(), env: creds(), statePath, chromium: fake({ finalUrl: 'https://dev.example.com/login?error=1' }) })
  assert.equal(r.ok, false); assert.equal(existsSync(statePath), false)
})
test('no result or thrown error ever contains the password', async () => {
  const outs = await Promise.all(scenarios().map(s => login(s).catch(e => String(e))))
  for (const o of outs) assert.doesNotMatch(JSON.stringify(o), /s3cret-pw/)
})
```

`creds()` returns `{ REPRO_USERNAME: 'tester', REPRO_PASSWORD: 's3cret-pw' }`. `scenarios()` covers success, wrong final host, page `fill` throwing an error whose message includes the filled value.

- [ ] **Step 2: Run `npm test`; confirm failures.**
- [ ] **Step 3: Implement `login.mjs`.** Wrap every Playwright error: replace its message with `login failed at <step>` (goto / fill username / fill password / submit / wait), so a library error that echoes field values can never surface. Wait for navigation up to 30 s.
- [ ] **Step 4: Run `npm test`; all pass.**
- [ ] **Step 5: Commit** `Log in from environment variables without exposing the password`.

---

### Task 4: Knowledge-base freshness

**Files:**
- Create: `skills/investigate-bug/scripts/kb.mjs`
- Test: `skills/investigate-bug/scripts/test/kb.test.mjs`

**Interfaces:**
- Produces:
  - `parseFeatureFile(text: string): { feature: string, checkedAt: string, verifiedOn: string, anchors: { file: string, symbol?: string }[] }` from YAML-style front matter:
    ```
    ---
    feature: item-editor
    checkedAt: a1b2c3d
    verifiedOn: 2026-12-11
    anchors:
      - file: src/items/ItemForm.tsx
        symbol: handleSave
    ---
    ```
  - `checkFreshness(repoDir: string, parsed, today: string): { status: 'fresh' | 'changed' | 'missing' | 'expired', files: string[] }`. Precedence: `missing` (an anchored file no longer exists) > `changed` (`git diff --name-only <checkedAt>..HEAD -- <files>` non-empty) > `expired` (`verifiedOn` older than 90 days) > `fresh`.
  - `changedSince(repoDir: string, sha: string): string[]`.
  - CLI: `node kb.mjs check <repoDir> <featureFile>` prints JSON; `node kb.mjs changed <repoDir> <sha>` prints one path per line.

- [ ] **Step 1: Write the failing tests** (each builds a temp git repo with `git init`, a commit, then edits)

```js
test('untouched anchors are fresh', () => assert.equal(checkFreshness(repo, parsed(sha0), '2026-12-11').status, 'fresh'))
test('an edited anchored file is changed and listed', () => { edit('src/items/ItemForm.tsx'); commit(); assert.deepEqual(checkFreshness(repo, parsed(sha0), '2026-12-11'), { status: 'changed', files: ['src/items/ItemForm.tsx'] }) })
test('a renamed or deleted anchored file is missing', () => { gitMv('src/items/ItemForm.tsx', 'src/items/Form.tsx'); commit(); assert.equal(checkFreshness(repo, parsed(sha0), '2026-12-11').status, 'missing') })
test('older than 90 days is expired', () => assert.equal(checkFreshness(repo, parsed(sha0, '2026-09-01'), '2026-12-11').status, 'expired'))
test('an unknown checkedAt commit is treated as changed, not a crash', () => assert.equal(checkFreshness(repo, parsed('deadbee'), '2026-12-11').status, 'changed'))
test('changedSince lists files changed after a commit', () => { edit('README.md'); commit(); assert.deepEqual(changedSince(repo, sha0), ['README.md']) })
```

- [ ] **Step 2: Run `npm test`; confirm failures.**
- [ ] **Step 3: Implement `kb.mjs`** with `child_process.execFileSync('git', [...], { cwd })` (never a shell string).
- [ ] **Step 4: Run `npm test`; all pass.**
- [ ] **Step 5: Commit** `Check knowledge-base facts against the current code`.

---

### Task 5: Plugin lint

**Files:**
- Create: `scripts/lint-plugin.mjs`
- Test: `scripts/test/lint-plugin.test.mjs`

**Interfaces:**
- Produces: `lintPlugin(rootDir: string): string[]` (problems; empty means clean). CLI exits 1 when non-empty. Add `"lint": "node scripts/lint-plugin.mjs ."` to `package.json`.
- Rules: every `skills/*/SKILL.md` has front matter `name` (matching its folder) and `description`; every relative markdown link in skills resolves; every `agents/*.md` has `name`, `description`, `tools`; no agent's `tools` includes `Edit`, `Write` or `NotebookEdit`; `knowledge-scanner` has `model: haiku`; when `skills/investigate-bug/` exists, `agents/` must contain `bug-tracer`, `bug-sibling-finder`, `fix-verifier` and `knowledge-scanner`; no file under `skills/` or `agents/` contains the strings listed in an optional git-ignored `.lint-denylist` (one per line, for employer names; absent file means no check).

- [ ] **Step 1: Write failing tests** against temp plugin folders: one clean (expects `[]`), one per rule broken (expects a message naming the file and the rule).
- [ ] **Step 2: Run `npm test`; confirm failures.**
- [ ] **Step 3: Implement `lint-plugin.mjs`.**
- [ ] **Step 4: Run `npm test` and `npm run lint` on the repo; the existing `context-aware-code-review` passes.**
- [ ] **Step 5: Commit** `Lint skills and agents for structure and broken links`.

---

### Task 6: The four subagents

**Files:**
- Create: `agents/bug-tracer.md`, `agents/bug-sibling-finder.md`, `agents/fix-verifier.md`, `agents/knowledge-scanner.md`

**Interfaces:**
- Consumes: nothing from scripts except `knowledge-scanner`, which runs `kb.mjs`.
- Produces, as each agent's required final output (the lead skill parses these headings):
  - `bug-tracer` → `## Verdict` (`confirmed` | `ruled out` | `inconclusive`), `## Chain` (one hop per line, `file:line — what happens`), `## Evidence` (`observed` | `read`, plus what), `## Needs a re-run` (optional: a step the lead should repeat in the browser).
  - `bug-sibling-finder` → `## Siblings`, each line `file:line — same bug | similar, unconfirmed — why`.
  - `fix-verifier` → `## Verdict` (`addresses the cause` | `symptom only` | `incomplete`), `## Reasons`, `## Missed siblings`.
  - `knowledge-scanner` → modes `skeleton` (returns `index.md` content and thin feature files) and `recheck <featureFile>` (returns the updated facts or `drop <fact>` lines). Returns text; never writes.

Tools: tracer and sibling finder `Read, Grep, Glob, Bash`; verifier `Read, Grep, Glob, Bash` (to run tests); scanner `Read, Grep, Glob, Bash` with `model: haiku`. Each agent restates the untrusted-input rule and "never edit files"; the tracer must start from the evidence it is given, not from a theory of its own.

- [ ] **Step 1: Write the four agent files.**
- [ ] **Step 2: Run `npm run lint`; passes** (front matter, tools without edit rights, scanner on haiku).
- [ ] **Step 3: Commit** `Add tracer, sibling finder, fix verifier and knowledge scanner agents`.

---

### Task 7: The lead skill and its references

**Files:**
- Create: `skills/investigate-bug/SKILL.md`, `references/setup.md`, `references/report.md`, `references/knowledge.md`, `references/tracker.md`

**Interfaces:**
- Consumes: all scripts (Tasks 1–4) by CLI, all agents (Task 6) by name and output headings.
- `SKILL.md` front matter: `name: investigate-bug`; description triggers on a bug report, screenshot, client complaint, ticket key, "investigate this bug", `/investigate-bug`, and `/investigate-bug setup`.
- Body follows the spec's phases 0–8 in order, including 2b (feature map) and the knowledge-base steps in phases 1, 2b and the final stop. Keep `SKILL.md` under 300 lines; detail lives in references.
- `references/setup.md`: the setup conversation; the exact `.mcp.json` entry to propose:
  ```json
  { "mcpServers": { "investigate-bug-browser": { "command": "npx", "args": ["@playwright/mcp@latest", "--isolated", "--storage-state", ".claude/investigations/.session/state.json", "--allowed-origins", "<allowedHosts as https origins, ;-separated>"] } } }
  ```
  the permissions snippet (allow the browser MCP tools, `node <plugin>/skills/investigate-bug/scripts/*.mjs`, `git diff|log|status|show`, the project's test/lint/typecheck commands; nothing that edits, commits or pushes); the one-time `npm install playwright` into `~/.claude/tools/investigate-bug`, run only after the user's OK; adding `.claude/investigations/` to `.gitignore` after OK.
- `references/report.md`: stop-1 and stop-2 layouts from the spec, in the same style as `context-aware-code-review` (IDs, observed/read, ■ ▲ ● – marks, "Ruled out", "Confirmed on: local app | hosted dev | test only").
- `references/knowledge.md`: file formats (Task 4's front matter), what may be written, the code-facts-only rule, when changes are shown and committed.
- `references/tracker.md`: reading, creating and updating an issue for Jira (connected Atlassian tools if present, else `jira` CLI if installed, else skip), GitHub (`gh issue`), GitLab (`glab issue`); every write only after OK.

- [ ] **Step 1: Write the files.**
- [ ] **Step 2: Run `npm run lint`; passes (links resolve, name matches folder).**
- [ ] **Step 3: Self-check against the spec:** each phase, both stops, every rule in the spec's "Rules" and "Settled during the design review" appears; list anything missing and add it.
- [ ] **Step 4: Commit** `Add the investigate-bug skill`.

---

### Task 8: Fixture app and end-to-end run

**Files:**
- Create: `examples/fixture-shop/server.mjs`, `examples/fixture-shop/public/*`, `examples/fixture-shop/README.md`, `examples/fixture-shop/.claude/investigate-bug.json`, `examples/fixture-shop/test/items.test.mjs`

**Interfaces:**
- `server.mjs`: Node `http` only, port from `PORT` (default 4310). Routes: `GET /login`, `POST /login` (accepts `tester` / any password from env `FIXTURE_PASSWORD`), `GET /items/:id` (edit page), `PUT /api/items/:id`.
- **Planted bug:** the edit page sends `{ title }` but the API validates `{ name }`, returning `400 {"error":"name is required"}`; the page swallows the error and shows "Saved". A sibling: the "duplicate item" action has the same field mismatch.
- `test/items.test.mjs`: one passing API test that does not cover the field name (so the skill must add the failing one).

- [ ] **Step 1: Build the fixture; `node --test examples/fixture-shop/test` passes.**
- [ ] **Step 2: Manual end-to-end run** in `examples/fixture-shop` with Claude Code and the plugin installed locally: `/investigate-bug` with the report "I edit an item, it says Saved, but the change is gone when I reload". Expected:
  - setup runs on first use and writes config only after OK;
  - reproduction captures `PUT /api/items/1 → 400 name is required` with no password and no cookie values in any saved file (`grep -r "$FIXTURE_PASSWORD" .claude/investigations` finds nothing);
  - stop 1 names the field mismatch at `file:line`, rules out at least one other hypothesis, lists the duplicate action as a sibling;
  - after approval, a failing test is added, the fix makes it pass, the verifier says `addresses the cause`, and the local re-run saves correctly;
  - stop 2 shows the diff and knowledge-base changes, and nothing is committed without OK.
- [ ] **Step 3: Record the run's outcome** (pass/fail per expectation, and any fixes made to the skill) in `examples/fixture-shop/README.md`.
- [ ] **Step 4: Commit** `Add fixture app and record the end-to-end run`.

---

### Task 9: Plugin wiring and README

**Files:**
- Modify: `.claude-plugin/plugin.json` (version `0.2.0`; description mentions bug investigation; keywords add `debugging`)
- Modify: `README.md` (skills table row; an "Investigate a bug" section with the fixture run as the example; roadmap drops nothing else)

- [ ] **Step 1: Make the edits.**
- [ ] **Step 2: Run `npm test` and `npm run lint`; both pass.**
- [ ] **Step 3: Commit** `Ship investigate-bug in the plugin and README`.
