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

Status: not run yet

The run creates a `fix/` branch and, after the OK at stop 2, commits in this repository (the whole skills
repo, not just this folder). Start it from a throwaway branch (`git switch -c try/fixture-run`), and delete
that branch and the `fix/` branch afterwards.

Prerequisites:

- [ ] The plugin is installed locally in Claude Code.
- [ ] `FIXTURE_USER` and `FIXTURE_PASSWORD` are set in the shell that starts Claude Code.
- [ ] `.claude/investigate-bug.json` is moved aside (for example `mv .claude/investigate-bug.json /tmp/`) so first-use setup runs. The committed file shows the result setup should produce.
- [ ] `node server.mjs` is running in `examples/fixture-shop`, and Claude Code is started in that directory.
- [ ] The first run stops after setup to load the browser server: restart with `claude --continue` and run
      `/investigate-bug <id>` again.

Run `/investigate-bug` with this report, exactly:

> I edit an item, it says Saved, but the change is gone when I reload

Expected outcomes (tick each after the run):

- [ ] Setup runs on first use and writes the config only after `OK`.
- [ ] Reproduction captures `PUT /api/items/1 -> 400 name is required`, with no password and no cookie
      values in any saved file (`grep -r "$FIXTURE_PASSWORD" .claude/investigations` finds nothing).
- [ ] Stop 1 names the field mismatch at `file:line`, rules out at least one other hypothesis, and lists
      the duplicate action as a sibling.
- [ ] After approval, a failing test is added, the fix makes it pass, the verifier says
      `addresses the cause`, and the local re-run saves correctly.
- [ ] Stop 2 shows the diff and knowledge-base changes, and nothing is committed without OK.

Outcome and any fixes made to the skill: not recorded yet.
