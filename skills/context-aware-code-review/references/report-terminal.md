# Terminal report

The default output. It is plain monospace text, so it reads the same in any terminal, log or chat window.
Severity is always shown by **shape and word together**, never colour alone:

| Mark | Label |
| --- | --- |
| `■` | Blocker |
| `▲` | Fix now |
| `●` | Later |
| `–` | Note |
| `✓` | Step walked and fine |

## Layout

```
CONTEXT-AWARE REVIEW · <branch> → <target>                              <short head sha>

  <VERDICT IN CAPITALS>   <one-line reason>

  ■ BLOCK <n>    ▲ FIX NOW <n>    ● LATER <n>    – NOTE <n>      <k> of <k> flows walked

THE CODEBASE   <stack, layers, how it builds and tests; what could not be determined>
THE CHANGE     <what it is for, in one or two sentences>

THE TRACK      ✓ fine   ■ blocker   ▲ fix now   ● later
  <Flow 1>     <step> ·· <step> ·· <step> ·· <step>  ᗧ
  <Flow 2>     <step> ·· <step>  ↳ joins <Flow 1> at <step>
  +<n> more    <name> (clean) · <name> (● 1)
  Off track    ■ B2 config · – N1 docs

Does it do what it should?       yes | no, <short reason>  (<IDs>)
Does it do only that?            yes | no, <what it adds>  (<IDs>)
Does anything else break?        no  | yes, <what>         (<IDs>)
Would the tests catch a break?   yes | partly | no tests   (<IDs>)

B1  ■ Blocker · observed | read                                    <flow> › <step>
    Where   <file:line>
    What    <input> → <wrong output>
    Why     <who it affects and how>
    Fix     <specific change>

F1  ▲ Fix now · <effort>                                           <flow> › <step>
    Where   <file:line>
    What    <the problem>
    Fix     <specific change>

LATER AND NOTES
  L1  ● <priority>   <file:line>   <the problem> → <the longer-term fix>
  N1  –              <file:line>   <the idea>

KEEP
  - <a good choice, and why it was a good call>

NEXT  <the order to work in, e.g. B1 → B2 → F2 → F1>

Bottom line: <Ready to merge | Ready once F-items are done | Not ready: fix B1, B2>
```

## How to draw the track

- A step is its short name. A step with findings is written as its marks and IDs followed by the name,
  for example `■B1 ▲F2 applyDiscount()`. A clean step is `✓ <name>`.
- Fold a run of clean steps into one `✓ <n> steps`.
- Join steps with `··`. Keep each flow to one line; if it still does not fit in about 100 characters,
  fold more clean steps, then shorten step names.
- `ᗧ` (the chomper) sits at the end of the **last** flow and means every step was walked. If a flow was
  only partly walked, end that flow with `… not walked: <reason>` and leave the chomper out. The track must
  never suggest more was checked than was.
- If the terminal can't show `ᗧ`, use `>`.

## Example

```
CONTEXT-AWARE REVIEW · feature/coupon-expiry → main                       7e2b4d1

  NOT READY YET.   Reorder accepts an expired code; codes end 5 hours early in IST

  ■ BLOCK 2    ▲ FIX NOW 2    ● LATER 1    – NOTE 1      2 of 2 flows walked

THE CODEBASE   Next.js app + Express API, Vitest; `npm test` and `npm run lint` both work
THE CHANGE     Reject expired coupon codes at checkout.

THE TRACK      ✓ fine   ■ blocker   ▲ fix now   ● later
  Checkout     ▲F1 form ·· ✓ validateCoupon ·· ●L1 POST /orders ·· ■B1 ▲F2 applyDiscount ·· ✓ total  ᗧ
  Reorder      ■B1 button  ↳ joins Checkout at POST /orders, skipping the form
  Off track    ■ B2 config · – N1 docs
```
