# fixture-shop

A tiny Node app with one planted bug, used to exercise the `investigate-bug` skill end to end. It uses
Node built-ins only and keeps its items in memory.

## Run it

```sh
export FIXTURE_USER=tester
export FIXTURE_PASSWORD=<pick any value>   # never commit a real password
node server.mjs                            # http://localhost:4310 (PORT to change)
```

Sign in at `/login` with username `tester` and the password you set, then open `/items/1`.
`FIXTURE_USER` is the username the skill's login script types; `FIXTURE_PASSWORD` is both the server's
accepted password and the one the skill types. Start Claude Code from a shell where both are set.

Tests: `node --test examples/fixture-shop/test/items.test.mjs` (the root `npm test` runs them too).

## End-to-end run

Status: passed on 2026-12-14 (Claude Code 2.1.346, plugin loaded with `--plugin-dir`)

The run creates a `fix/` branch and, after the OK at stop 2, commits in this repository (the whole skills
repo, not just this folder). Start it from a throwaway branch (`git switch -c try/fixture-run`), and delete
that branch and the `fix/` branch afterwards.

Prerequisites:

- [x] The plugin is installed locally in Claude Code.
- [x] `FIXTURE_USER` and `FIXTURE_PASSWORD` are set in the shell that starts Claude Code.
- [x] `.claude/investigate-bug.json` is moved aside (for example `mv .claude/investigate-bug.json /tmp/`) so first-use setup runs. The committed file shows the result setup should produce.
- [x] `node server.mjs` is running in `examples/fixture-shop`, and Claude Code is started in that directory.
- [x] The first run stops after setup to load the browser server: restart with `claude --continue` and run
      `/investigate-bug <id>` again.

Run `/investigate-bug` with this report, exactly:

> I edit an item, it says Saved, but the change is gone when I reload

Expected outcomes (tick each after the run):

- [x] Setup runs on first use and writes the config only after `OK`.
- [x] Reproduction captures `PUT /api/items/1 -> 400 name is required`, with no password and no cookie
      values in any saved file (`grep -r "$FIXTURE_PASSWORD" .claude/investigations` finds nothing).
- [x] Stop 1 names the field mismatch at `file:line`, rules out at least one other hypothesis, and lists
      the duplicate action as a sibling.
- [x] After approval, a failing test is added, the fix makes it pass, the verifier says
      `addresses the cause`, and the local re-run saves correctly.
- [x] Stop 2 shows the diff and knowledge-base changes, and nothing is committed without OK.

### Outcome, 2026-12-14

All five expected outcomes passed. The run was headless (`claude -p`, then `--resume` for each answer),
so every reply below is a new process on the same session. That makes it the restart, too: the browser
server was loaded from the second turn on.

- **Setup:** detected the app, login selectors, test command and that `.claude/investigations/` was
  already ignored; asked once and wrote nothing before `OK`. The config it wrote matches the committed
  `.claude/investigate-bug.json` exactly. Dry-run login printed `logged in`.
- **Reproduction:** 3 steps, 3 named screenshots; `PUT /api/items/1 {"title":…} -> 400 {"error":"name is
  required"}` captured. `grep -r "$FIXTURE_PASSWORD" .claude/investigations` found nothing and no cookie
  value was in any file. Only `investigate-bug-browser` tools were used; never `browser_evaluate`.
- **Stop 1:** cause at `public/app.js:20` (sends `title`, API reads `name`), chain back from the reload,
  "API handler has the wrong field" ruled out, "Saved shown without checking the response" kept as a second
  defect, Duplicate (`public/app.js:25`, `:26`) listed as siblings. No code changed before approval.
- **Fix:** a `fix/` branch, a new `test/item-page.test.mjs` with 3 tests that fail on the old code
  (checked separately) and pass with the fix; 4/4 fixture tests, 77/77 repo tests, lint clean. Verifier:
  `addresses the cause`, no missed siblings. Re-run on the local app saved and survived a reload.
- **Stop 2:** showed the diff with the new test file, the before/after table, checks, verdict and pending
  knowledge changes; committed only after `OK`, fix and knowledge base as separate commits, no push.

### Problems found in the skill, and how they were fixed

1. `redact.mjs` altered non-secret values: the `origin` header `http://localhost:4310` came back as
   `http://localhost:4310/`. **Fixed:** a URL is only rebuilt when something in it was masked or
   stripped; otherwise it is returned exactly as given (new tests in `redact.test.mjs`).
2. Two `bug-tracer`s asked for re-runs that needed console code (`browser_evaluate`, which the skill
   bans). **Fixed:** the tracer brief now says the lead can only do user-level steps (open, click, type,
   fill, press) or run a test, and SKILL.md says to decline anything else and ask for those steps.
3. `fix-verifier` would not run tests that start a local server, so it verified the tests by reading
   only. **Fixed:** the lead saves its before and after test runs (`test-before.txt`, `test-after.txt`)
   and gives them to the verifier, which checks them against its reading and cites them as
   `observed (lead's run)`. The verifier still never starts a server.
4. The diff mixed path styles when the project is a subfolder: tracked changes carried repo-root paths,
   new files project-relative ones, so it applied from neither place. **Fixed:** every diff command and
   untracked list now runs from the repo root (`git -C <top>`).
5. The skill didn't say what to do with the `cookie` request header, and the run dropped it.
   **Fixed:** SKILL.md says to copy every header, `cookie` and `authorization` included, and let
   `redact.mjs` mask them, which it already did (now covered by a test).
