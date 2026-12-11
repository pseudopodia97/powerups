# Review card (optional image)

A picture of the review's verdict, scoreboard and flow track, posted at the top of the Markdown comment.
It is **off by default**. The Markdown comment always carries the full review on its own; the card only
makes it faster to read at a glance.

Turn it on only when the project has said so and the image can be stored **privately**, under the same
access as the code.

## Settings

Read them from `.claude/context-aware-review.json` in the project. If the file or the `card` key is
missing, the card is off.

```json
{
  "card": {
    "enabled": true,
    "storage": "gitlab-uploads",
    "assetsRepo": "your-org/review-assets",
    "branch": "review-cards",
    "retentionDays": 30,
    "cleanup": "ask"
  }
}
```

| Key | Values | Meaning |
| --- | --- | --- |
| `storage` | `gitlab-uploads` or `github-assets-repo` | Where the image goes (below) |
| `assetsRepo` | `owner/name` | GitHub only. A **separate** repo with the same visibility and members as the code repo |
| `branch` | name | GitHub only. The branch that holds the images. Default `review-cards` |
| `retentionDays` | number | Keep images for this many days after the PR/MR is merged or closed. Default `30` |
| `cleanup` | `ask` or `auto` | `ask` shows what will be deleted and waits for OK. `auto` deletes without asking |

## 1. Render

1. Fill [../assets/review-card.html](../assets/review-card.html) with the review: replace the JSON in its
   `<script id="review" type="application/json">` block. Same data as the Markdown comment, with the same
   scaling rules (three flows, folded clean steps).
2. Screenshot it at **2× scale**, 960 px wide, using a browser that is already available. Never install a
   browser or a package to do this.
   - **Playwright tools, if loaded:** open the file, set the viewport to 960 wide, and screenshot the
     `#card` element, not the page, so the image is cropped to the card.
   - **Local Chrome or Chromium:**
     `--headless --screenshot=<out>.png --window-size=960,<height> --force-device-scale-factor=2 --virtual-time-budget=4000 <file>`.
     It can't crop to an element, so set `<height>` to about 190 + 45 per flow, + 40 if the off-track line
     shows. Too tall leaves a dark strip at the bottom; too short cuts the card off, so check the result.
3. Name it `review-<pr-or-mr-number>-<short-sha>.png`. The number in the name is how cleanup finds which
   PR/MR an image belongs to, so never use another pattern.
4. Look at the PNG before using it. If it didn't render, the text overflows, or no browser is available,
   **skip the card** and post the Markdown on its own. Say so in the reply.

The image's alt text is the verdict sentence, for example
`![Review card: not ready, 3 blockers](…)`, so a reader who can't see it loses nothing.

## 2. Store

### GitLab: project uploads

Uploads are stored by GitLab outside the git repository, under the project's permissions, so they add
nothing to clones or history.

```sh
glab api -X POST "projects/:id/uploads" -F "file=@review-42-9b07f3d.png"
```

The response includes a ready `markdown` field; put it at the top of the comment.

### GitHub: a separate assets repo

GitHub has no API for attaching an image to a comment, so the image goes in a **separate** repository
(`assetsRepo`), never in the repository under review. Its branch is a **snapshot**: one commit, rebuilt
on every upload, so it never grows history:

1. Fetch the current images on `branch` (shallow, depth 1).
2. Add the new image, and remove any image past retention (section 3).
3. Commit the result as a **single new root commit** and force-push it over `branch`. Images dropped from
   the snapshot become unreachable and GitHub removes them on its own schedule.
4. Link to the image by branch, not commit:
   `https://github.com/<assetsRepo>/blob/<branch>/<file>?raw=true`, so a surviving image keeps its URL.

Only ever force-push `branch` in `assetsRepo`, never any other branch or repository.

**First use on GitHub:** whether GitHub shows an image from a **private** assets repo to everyone who can
see it has not been confirmed. After the first post, ask the user to open the comment and check the
image shows. If it doesn't, set `"enabled": false` and post Markdown only.

### Anything else

Never a public host, gist, pastebin or image service. Never the PR/MR's own branch. If neither storage
option is set up, the card is off.

## 3. Retention and cleanup

Runs at the start of each post, and on request ("clean up old review cards").

1. List stored images whose name matches `review-<number>-<sha>.png`. **Ignore every other file**; never
   touch uploads the skill didn't make.
2. Keep an image if its PR/MR is open, or was merged or closed within `retentionDays`. Also keep only the
   **newest** image per open PR/MR; older ones for the same PR/MR are no longer linked.
3. For each image to delete:
   - Find this skill's summary comment on that PR/MR (by its marker, written by the signed-in user) and
     replace the image line with `<sub>Review card expired; the full review is below.</sub>`.
   - Then delete the image: on GitLab `glab api -X DELETE "projects/:id/uploads/<upload_id>"` (needs the
     Maintainer role; list ids with `glab api "projects/:id/uploads"`). On GitHub, leave it out of the next
     snapshot.
4. With `cleanup: ask`, show the list (image, PR/MR, state, date) and wait for OK first.

Deleting an image is permanent. If anything is unclear (a PR/MR can't be found, a state can't be read),
keep the image.
