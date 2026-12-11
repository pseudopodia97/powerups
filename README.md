<div align="center">

# Custom-Tailored Claude Skills

**Claude Code skills that understand what you are building, not just the diff in front of them.**

[![License: MIT](https://img.shields.io/badge/license-MIT-FFC531?style=for-the-badge&labelColor=0B0D12)](LICENSE)
[![Claude Code](https://img.shields.io/badge/for-Claude_Code-D97757?style=for-the-badge&logo=anthropic&logoColor=white&labelColor=0B0D12)](https://claude.com/claude-code)
[![Skills](https://img.shields.io/badge/skills-2_and_growing-3FC1C9?style=for-the-badge&labelColor=0B0D12)](#the-skills)

</div>

---

## Why this exists

I build and ship software for a living, and I lean on Claude Code every day. The generic tools and prompts
get you most of the way, then miss the thing that actually hurts: **the code is fine, but the feature is
wrong.** A bug that a diff can't show you, because the diff doesn't know what the change was *for* or what
the rest of the app does with it.

These are the skills I built to close that gap. Each one is written around a real step of a working
engineer's day, and each one starts from the same place: **understand the intent and the flow first.**

## The skills

| Skill | What it does | What it does better than a generic one |
| --- | --- | --- |
| [`context-aware-code-review`](skills/context-aware-code-review/SKILL.md) | Reviews a PR or branch | Reads the ticket and traces the feature through the app *before* judging the diff |
| [`investigate-bug`](skills/investigate-bug/SKILL.md) | Investigates a bug report | Reproduces it in dev first and traces the captured evidence to a proven cause, rather than guessing |

More are on the way (see [Roadmap](#roadmap)).

## Context-aware code review

A typical automated review reads the diff and comments on it. That catches style problems, obvious
mistakes and some real bugs. It struggles with the bugs that only show up when you know what the feature
should do.

This skill works in a different order:

1. **Learn your codebase.** It assumes nothing about your project. It reads your manifests, your
   `CLAUDE.md` or contributing guide, your CI config and the code around the change, then works out your
   stack, your layers, how you test and how to build and run it. If it can't tell something, it says so.
2. **Understand the intent.** It reads the PR description, the linked ticket and the commit messages, then
   states the feature, the audience and the expected result in plain words.
3. **Map the flow.** It traces the change from entry point to storage across your layers, reads the
   whole files rather than just the hunks, and opens the other side of anything mirrored by hand (a request
   and its handler, a schema and its consumers).
4. **Judge against all of it.** Does the change do what was asked, and only that? Does it follow how
   *this* project does things? Does it break a caller or sibling? Can each new test actually fail?
5. **Prove every blocker.** A blocker has to name the input that triggers it and the wrong output it
   produces, and say whether it was observed running or reasoned from the code. If it can't, it is dropped.

If you ask it to fix what it found, it fixes the blockers and the small safe items, checks them with
*your* build and test commands, and waits for your OK before anything is committed or pushed.

### What that buys you

- **Catches behaviour bugs, not just code bugs.** A change can be clean and type-correct and still
  regress the flow around it. Walking the flow is how you see that.
- **Flags scope creep.** A bugfix that quietly adds a new toast, endpoint or contract field gets called out
  as unrequested behaviour.
- **Catches one-sided contract changes.** A field added on one side only is a silent `undefined` at
  runtime, so the skill opens the counterpart file every time.
- **Remembers who's outside the code.** When a change replaces a URL, route, endpoint or file, it checks
  whether the old one still works, and whether it now serves something stale. Bookmarks and shared links
  don't show up in a search of the codebase.
- **Follows config, not just function calls.** Redirects, middleware, routing tables and feature flags are
  traced as part of the flow.
- **Checks that tests can fail.** For each new test it names an edit to the source that would break it. If
  it can't, the test proves nothing.
- **Few false alarms.** Nothing is reported as a blocker without an input and a wrong output.
- **Safe by default.** Read-only. It prints to your terminal and never edits, commits, pushes or comments
  unless you ask. Text inside a diff that tries to instruct the reviewer is reported as a finding, not
  obeyed.

### What the report looks like

A real review, using this skill's method, of the change that moved my [portfolio](https://github.com/pseudopodia97/portfolio)'s resume
download to Google Drive:

```
CONTEXT-AWARE REVIEW · resume-to-drive → main

  NOT READY YET.   The old resume URL still serves the old resume

  ■ BLOCK 1    ▲ FIX NOW 1    ● LATER 1    – NOTE 0      2 of 2 flows walked

THE CODEBASE   Next.js 14 App Router, TypeScript, Tailwind, on Vercel. Builds with `npm run build`.
               No test suite. A lint script exists but ESLint was never configured.
THE CHANGE     Anyone who downloads the resume gets the latest one, updated in Drive with no redeploy.

THE TRACK      ✓ fine   ■ blocker   ▲ fix now   ● later
  Download     ✓ buttons ·· ✓ /resume ·· ▲F1 ●L1 redirect ·· ✓ Google Drive PDF
  Old URL      ■B1 /Sarthak-Chitade-Resume.pdf ·· static file, served as-is  ᗧ

Does it do what it should?       yes, for the buttons
Does it do only that?            yes
Does anything else break?        yes, the old resume URL still serves the old file   (B1)
Would the tests catch a break?   no tests

B1  ■ Blocker · observed                                       Old URL › static file
    Where   public/Sarthak-Chitade-Resume.pdf
    What    GET /Sarthak-Chitade-Resume.pdf → 200, the old one-page resume
    Why     Any bookmark, search result or shared link to the old URL hands out an outdated resume,
            silently
    Fix     Redirect the old path to /resume in next.config.mjs, then delete the stale file

F1  ▲ Fix now · 2 min                                          Download › redirect
    Where   next.config.mjs:4
    What    The comment calls the old PDF "a fallback", but nothing ever falls back to it
    Fix     Remove the comment along with the file

LATER AND NOTES
  L1  ● low   next.config.mjs:10   Drive is the only source; an unshared file breaks both buttons
                                   → host it on Vercel Blob, or serve it from a route that can fall back

KEEP
  - A temporary (307) redirect, so browsers won't remember the Drive target if it ever changes
  - One constant drives both buttons, so the switch was a one-line change

NEXT  B1 → F1

Bottom line: Not ready: fix B1.
```

The blocker was in a change that had already shipped, and the diff itself looked fine: the buttons
worked. It surfaced because the review asked who else uses the thing being replaced.

### Posting it to a pull request or merge request

Ask "post the review on the PR" and it posts to **GitHub or GitLab**, whichever your remote is, using the
`gh` or `glab` CLI you're already signed in to. It shows you the exact comment first and posts only after
your OK.

- **One comment, kept up to date.** Re-running the review edits its earlier comment instead of adding
  another one.
- **Plain Markdown both platforms render:** a verdict alert, the flow as a Mermaid diagram, a table of
  what must be fixed now, and a collapsed section per flow. Meaning is carried by words and shapes
  (`■ ▲ ● – ✓`), never colour alone.
- **Line threads for blockers only,** at most five, so the diff isn't flooded.
- **Scales to big changes.** Three flows in full, the rest folded; clean steps folded into `✓ 4 steps`;
  later items and notes collapsed. A change that does several unrelated things gets a finding suggesting a
  split.

**Optional review card.** A team can turn on an image of the verdict and flow track at the top of the
comment. It is only stored privately, under the code's own access: GitLab project uploads, or a separate
assets repo on GitHub kept as a single-commit snapshot so it never bloats. Cards are deleted 30 days after
the PR/MR closes (configurable), and the comment keeps the full review in text.

## Investigate a bug

A bug usually arrives as a sentence: "data isn't saving on this page". Turning that into a cause you can
trust is the expensive part, not typing the fix. This skill starts from evidence instead of a guess.

1. **Reproduce it unattended, in dev.** It signs in as a dedicated test account and walks the steps in a
   browser, capturing the network requests, the console and the screen. A script reads the password from
   your environment, so the model never sees it.
2. **Trace it.** It follows the captured evidence back to the cause at `file:line` and records what it
   ruled out.
3. **Find the siblings.** It looks for the same bug elsewhere in the app, so you fix the pattern and not
   one instance.
4. **Fix it with a failing test.** The test is written first and has to fail for the right reason, then
   pass. A separate verifier checks that the fix addresses the cause and not the symptom.
5. **Keep what it learned.** It builds a knowledge base of how your features work, and the next
   investigation starts from it. It grows with use.

It stops twice for your approval: after the investigation and before any code changes, and again before
anything is committed.

### Set it up

Run `/investigate-bug setup`, or just use the skill and it will set itself up the first time. It detects
what it can (how the app runs, the login page, the tracker), asks for the rest, and writes nothing until
you say OK. You give it the names of two environment variables for the test account, never the values.
Start Claude Code from a shell where they are set.

### Safety rules

- It reproduces in dev only, never in production.
- The test account's password is read by a script and typed for the browser. It is never shown to the
  model and never saved.
- Captures are redacted before they are written or shown, and the investigation folder must be
  git-ignored before anything goes in it.
- The browser is limited to the hosts you allow. The browser tool's flag blocks requests to other hosts,
  but it is not a security boundary on its own, so the skill also checks the page's host after every step.
- Test data it creates is prefixed so it can't be mixed up with real records.

### Try it

[`examples/fixture-shop`](examples/fixture-shop/README.md) is a tiny app with one planted bug: an item
says "Saved" but the change is gone on reload. Its README has the setup and the steps to run the skill
against it.

## Install

In Claude Code:

```
/plugin marketplace add pseudopodia97/custom-tailored-claude-skills
/plugin install custom-tailored-claude-skills
```

Then run it on a branch you are about to push:

```
/context-aware-code-review
```

Or just ask: "review my branch", "review this PR", "post the review on the MR".

For a bug, give it the report, a screenshot or a ticket link:

```
/investigate-bug
```

## Roadmap

| Skill | Idea |
| --- | --- |
| `release-readiness` | Before a release: what is going out, what is risky, what needs a flag or a second look |
| `unit-tests-from-diff` | Generates tests for the logic a branch changed, then checks each one can fail |

Nothing here is a promise or a date. It is what I'm working on next.

## About

I'm [Sarthak Chitade](https://www.sarthakchitade.in), a senior frontend engineer. These skills are written from
scratch to work on any codebase, and they contain no code, rules, names or data from any employer. If one helps you, or you
spot a gap, [open an issue](../../issues) or say hello on [LinkedIn](https://www.linkedin.com/in/sarthakchitade).

## License

[MIT](LICENSE)
