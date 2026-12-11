# Markdown comment (GitHub and GitLab)

The format for a review posted to a pull request or merge request. It uses only Markdown that **both**
GitHub and GitLab render: headings, tables, alerts, `<details>` and Mermaid. Nothing is stored anywhere;
the comment is the whole review.

Custom HTML styling and colours are stripped by both platforms, so meaning is carried by words and
shapes (`■ ▲ ● – ✓`), never colour.

## Structure, top to bottom

1. **Review card image** (optional): only when the project has turned it on; see
   [review-card.md](review-card.md).
2. **Verdict alert.** `> [!WARNING]` when not ready, `> [!NOTE]` when ready once fix-now items are done,
   `> [!TIP]` when ready. Uppercase works on both platforms. One bold sentence, one plain sentence.
3. **Counts line.** Findings per level, flows walked, and the commit range reviewed.
4. **The flow**, as a Mermaid diagram (rules below).
5. **Blockers and fix now** table. Only those two levels.
6. **One `<details>` section per flow** with findings, each finding in full. When there are three flows or
   fewer and ten findings or fewer, use one `<details>` per blocker instead.
7. **`<details>` for later and notes.**
8. **`<details>` for what was learned**: the project profile, intent, keep and next.
9. **Footer** and the hidden marker (see [posting.md](posting.md)).

Leave out any section with nothing in it.

## Template

````markdown
> [!WARNING]
> **Not ready: 3 blockers in 3 of 5 flows.** The fix stops the duplicate refund on retry, but a retried
> webhook can still slip through, and two other flows break.

16 findings: **3** blockers · **4** fix now · **5** later · **4** notes. All 5 flows walked. Reviewed `c41e2a8..9b07f3d`.

```mermaid
flowchart LR
  classDef ok stroke-width:2px,stroke-dasharray:0
  classDef block stroke-width:4px
  subgraph W[Payment webhook]
    direction LR
    w1[Webhook received] --> w2[✓ 3 steps]:::ok --> w3[■ B1 markRefunded]:::block --> w4[▲ F3 payments.spec] --> w5[✓ 2 steps]:::ok
  end
  subgraph R[Refunds]
    direction LR
    r1[▲ F1 Refund button] --> r2[■ B2 ▲ F2 refundService]:::block --> r3[✓ 4 steps]:::ok
  end
  subgraph A[Admin orders]
    direction LR
    a1[✓ 5 steps]:::ok --> a2[● L1 Status badge] --> a3[■ B3 Export CSV]:::block
  end
```

+2 more flows: Email receipts (all 6 steps ✓) · Nightly reconciliation (✓, one item for later)

### Blockers and fix now (7)

| ID | Level | Flow | Where | What happens | Fix |
|----|-------|------|-------|--------------|-----|
| B1 | ■ Blocker | Payment webhook | `webhooks/payments.ts:88` | A retry gets a new idempotency key and refunds twice (observed) | Key on the event ID only |
| F1 | ▲ Fix now | Refunds | `RefundButton.tsx:57` | A double click sends two refunds | Disable it while pending |

<details>
<summary><b>Payment webhook</b>: ■ 1 blocker, ▲ 1 fix now</summary>

#### B1 · ■ Blocker · observed
**Where:** `webhooks/payments.ts:88` in `markRefunded()`
**What happens:** the provider retries an event with a new timestamp → a new idempotency key → a second refund.
**Why it matters:** every retried webhook refunds the customer twice.
**Fix:** build the key from the event ID only.

</details>

<details>
<summary>Later (5) and notes (4)</summary>

| ID | Level | Where | What | Fix |
|----|-------|-------|------|-----|
| L1 | ● Later · medium | `StatusBadge.tsx:14` | … | … |

</details>

<details>
<summary>What the review learned</summary>

**The codebase:** …
**The change:** …
**Keep:** …
**Next:** B1 → B2 → B3 → F3 → F1 → F2 → F4

</details>

<sub>Context-aware review of `9b07f3d`. Re-running the review updates this comment.</sub>
<!-- context-aware-review:summary head=9b07f3d -->
````

## Mermaid rules

- `flowchart LR`, one `subgraph` per flow, at most three subgraphs. The rest go in the "+N more flows" line.
- Put the mark and ID **in the node text** (`■ B1 markRefunded`), so the diagram works without colour and
  in both light and dark themes. Use `classDef` only for stroke width, never to carry meaning.
- Fold runs of clean steps into one `✓ <n> steps` node.
- Node text: no quotes, brackets or backticks, under about 30 characters. Write `refundService`, not
  `refundService()`. Use only letters, digits, spaces and `■ ▲ ● – ✓ ·`.
- Keep node IDs short and unique (`w1`, `r2`).
- If the flow can't be drawn simply (more than about 8 nodes per flow after folding), drop the diagram and
  use a list instead:

  ```markdown
  - **Payment webhook:** Webhook received → ✓ 3 steps → **■ B1** markRefunded → ▲ F3 payments.spec → ✓ 2 steps
  ```

## Line threads

Each blocker can also be posted on its line in the diff. The body is short; the summary comment holds the
detail.

```markdown
**■ B1 · Blocker · observed**: a retried webhook refunds twice.

The idempotency key includes the timestamp, so a retry gets a new key. Build it from the event ID only.

<sub>From the context-aware review summary on this PR/MR.</sub>
<!-- context-aware-review:thread id=B1 -->
```

## Limits

- GitHub rejects comments over 65,536 characters; GitLab's limit is higher but the same budget applies.
  If the comment would pass about 60,000 characters, cut the per-flow sections down to blockers and fix-now
  items and say how many later items and notes were left out of the comment.
- Never put secrets, `.env` values or tokens in a comment, even quoted from the diff.
