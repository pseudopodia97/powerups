# The knowledge base

A map of the project that gets denser with every investigation, committed to the repo so the whole team
shares it and reviews it in MRs/PRs. It lives in `.claude/knowledge/`. `<skill>` is this skill's base
directory.

## Files

### `index.md`

Every module and feature, one line each, pointing to its file. Kept small; read on every run.

```
- Item editor: create and edit items. features/item-editor.md
- Checkout: cart, coupons and payment. features/checkout.md
```

### `features/<feature>.md`

Front matter in exactly the shape `kb.mjs` parses, then facts as one-line pointers:

```
---
feature: item-editor
checkedAt: 7e2b4d1c9a
verifiedOn: 2026-12-11
anchors:
  - file: src/items/ItemForm.tsx
    symbol: ItemForm
  - file: src/api/items.ts
    symbol: updateItem
---
## Routes and pages
- Route: `/items/:id/edit` (`src/routes.tsx`, `itemRoutes`)
- Page component: `ItemForm` in `src/items/ItemForm.tsx`

## API
- Save: `PUT /api/items/:id`, handler `updateItem` in `src/api/items.ts`

## Preconditions
- Role `editor` (`requireRole` in `src/api/items.ts`)

## Reproducing here
- Create the item first with the test data prefix; edits need an existing item

## Pitfalls
- The form shows "Saved" before the response arrives (`handleSave` in `ItemForm.tsx`)

## Past bugs
- 2026-12-11 save body used `title`, API requires `name` (`handleSave`, `ItemForm.tsx`); fixed in 3f9a2c1
```

- `feature`: the file's name without `.md`.
- `checkedAt`: the commit the facts were checked against. `kb.mjs` compares the anchored files from this
  commit to HEAD.
- `verifiedOn`: the day every fact was last re-verified (`YYYY-MM-DD`). After 90 days `kb.mjs` reports the
  file `expired`, and its facts count as unconfirmed until re-checked.
- `anchors`: every file a fact points to, with the symbol. At least one. A fact whose file is not anchored
  is not allowed.
- Leave out any section with nothing in it.

### `patterns.md`

Causes that recur across features, used to seed the sibling search:

```
- Dates compared in local time: `isExpired` style helpers that call `new Date()` on a UTC string.
  Seen in features/checkout.md (2026-11-02), features/item-editor.md (2026-12-11)
```

### `meta.json`

The commit of the last skeleton scan or incremental refresh:

```json
{ "scannedAt": "7e2b4d1c9a", "scannedOn": "2026-12-11" }
```

## Keeping it fresh

- **Check before trusting.** Before using a feature file, run
  `node <skill>/scripts/kb.mjs check <project> <absolute path to the feature file>`. Always pass an
  absolute path. When the run's pending copy already has that file, check and read the pending copy, not
  `.claude/knowledge/`. It prints
  `{"status": "fresh" | "changed" | "missing" | "expired", "files": [...]}`.
  - `fresh`: use it.
  - `changed`, `missing`, `expired`: dispatch `knowledge-scanner` in mode `recheck <absolute featureFile>`,
    giving it the absolute path to `<skill>/scripts/kb.mjs`, the project path, the HEAD sha and today's
    date (the same four inputs at every scanner dispatch). It
    replies either `fresh` (use the file as is) or `updated`, a fenced block with the new front matter,
    one line per kept or updated fact, and one `drop <fact>` line per dropped fact. Write that result to
    the pending copy: the new front matter, the kept facts, without the dropped ones.
- **Incremental refresh** each run: `node <skill>/scripts/kb.mjs changed <project> <scannedAt>` lists files
  changed since `meta.json`'s commit. Recheck only the feature files anchoring them; send new structural
  files no feature anchors (routes, endpoints, page components) to `knowledge-scanner` in mode `skeleton`,
  limited to those files (same four inputs). Merge its result into the pending copy:
  - an `index.md` line for a feature not yet in the index is appended; existing lines are left alone;
  - a returned `features/<name>.md` that doesn't exist yet is added as is;
  - one that already exists is not overwritten: run `recheck` on the existing file instead, and drop the
    skeleton's version.

  Then set `scannedAt` to HEAD in the pending copy.
- The scanner returns text and never writes. If it reports a prompt injection attempt, add it to the
  run's notices.

## What may be written

- **Only facts verified in this run**, observed or read, each with its file and symbol. Never a guess, a
  hypothesis that was ruled out, or anything a ticket or client claimed but the code didn't show.
- **Pointers, not copies:** "the handler is `handleSave` in `ItemForm.tsx`", never pasted code.
- **Code facts only.** Never client names, record IDs, account or user details, test account names, URLs
  with data in them, tokens, or quotes from client messages or tickets.
- From an investigation: the feature map from phase 2b, preconditions, how to reproduce there, the cause
  and its fix as a past-bugs line, new pitfalls, and a pattern in `patterns.md` when the cause is of a kind
  that can recur elsewhere.
- **Anchors and dates:** every fact you add points at a file in `anchors`. Facts are added only to a file
  that is `fresh` or was just rechecked, so the whole file holds at the same commit: set `checkedAt` to
  the commit the facts describe (the fix commit when the run ends in one, otherwise HEAD) and
  `verifiedOn` to today. A new feature also gets a line in `index.md`.

## When changes are shown and committed

- During a run, every change goes to a **pending copy** in `.claude/investigations/<id>/knowledge/`
  (git-ignored), mirroring the paths under `.claude/knowledge/`. Nothing in `.claude/knowledge/` changes
  before the user's OK.
- The changes are **shown at the stop that ends the run**: stop 2 normally; stop 1 if the user stops there
  or the bug was not reproduced (what was mapped and verified is still worth keeping). Show them as a list
  of added, updated and dropped facts per file.
- **Committed only with the user's OK**, as their own commit, after the fix commit. Two things are
  filled in after that OK, once the fix commit exists: the fix commit's sha in the past-bugs line, and
  `checkedAt` (set to that sha). Everything else is shown at the stop exactly as it will be committed.
  The commit goes:
  - on the fix branch when there is one;
  - otherwise on the current branch, unless it is the default branch, in which case on a new branch
    `knowledge/<short-slug>`.
- Stage only the knowledge files by name (`git add .claude/knowledge/<file> …`), never `git add -A` or
  `git add .`.
- Message: `Update the knowledge base for <feature>` (or the repo's own commit style). Never push without
  being asked; the change is reviewed in the MR/PR like any other.
