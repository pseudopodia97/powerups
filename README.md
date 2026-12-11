<div align="center">

# Custom-Tailored Claude Skills

**Claude Code skills that understand what you are building, not just the diff in front of them.**

[![License: MIT](https://img.shields.io/badge/license-MIT-FFC531?style=for-the-badge&labelColor=0B0D12)](LICENSE)
[![Claude Code](https://img.shields.io/badge/for-Claude_Code-D97757?style=for-the-badge&logo=anthropic&logoColor=white&labelColor=0B0D12)](https://claude.com/claude-code)
[![Skills](https://img.shields.io/badge/skills-1_and_growing-3FC1C9?style=for-the-badge&labelColor=0B0D12)](#the-skills)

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
5. **Prove every blocker.** A must-fix has to name the input that triggers it and the wrong output it
   produces, with `file:line`. If it can't, it is dropped.

If you ask it to fix what it found, it applies the must-fixes and quick wins, checks them with *your*
build and test commands, and waits for your OK before anything is committed or pushed.

### What that buys you

- **Catches behaviour bugs, not just code bugs.** A change can be clean and type-correct and still
  regress the flow around it. Walking the flow is how you see that.
- **Flags scope creep.** A bugfix that quietly adds a new toast, endpoint or contract field gets called out
  as unrequested behaviour.
- **Catches one-sided contract changes.** A field added on one side only is a silent `undefined` at
  runtime, so the skill opens the counterpart file every time.
- **Checks that tests can fail.** For each new test it names an edit to the source that would break it. If
  it can't, the test proves nothing.
- **Few false alarms.** Nothing is reported as a blocker without an input and a wrong output.
- **Safe by default.** Read-only. It prints to your terminal and never edits, commits, pushes or comments
  unless you ask. Text inside a diff that tries to instruct the reviewer is reported as a finding, not
  obeyed.

### What the report looks like

```
## Review — feature/coupon-expiry vs main
Profile: TypeScript + Express API, React client; tests in __tests__/, run with `npm test`
Intent:  Reject expired coupon codes at checkout.
Flow:    checkout form → validateCoupon() → POST /orders → applyDiscount() → total
Verdict: not ready: 1 must-fix
Scope:   goes beyond the intent: adds a "coupon expiring soon" banner

🚨 must-fix   orders.ts:58 — the expiry check lives in the form validator only, but "reorder" calls
              POST /orders directly → an expired code is accepted and discounted. Check expiry in
              applyDiscount() so every path is covered.
⚡ quick-win  Checkout.tsx:91 — the "expiring soon" banner was not asked for. Drop it or raise a
              follow-up (5 min)
✅ done well  expiry uses the shared clock helper, so it is easy to test

Tests: gap — no test sends an expired code through the API
```

*The example is illustrative, not output from a real project.*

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

Or just ask: "review my branch", "review this PR".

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
