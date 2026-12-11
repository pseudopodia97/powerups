# Posting to GitHub or GitLab

Only when the user asks. Every step that writes to the platform comes **after** the user has seen the
exact comment and said OK.

## 1. Find the platform and the PR/MR

- Read `git remote get-url origin`. A host of `github.com` (or a GitHub Enterprise host the user names)
  means GitHub; `gitlab.com` or a self-managed GitLab host means GitLab. If unsure, ask.
- Check the CLI is installed and signed in: `gh auth status` or `glab auth status`. If not, tell the user
  what to run (for example `! gh auth login`) and stop. Never ask for or handle a token yourself.
- Find the PR/MR: the number or link the user gave, else the open one for the current branch
  (`gh pr view --json number,url,headRefOid` or `glab mr view --output json`).
- Review the **head commit of the PR/MR**. If the local branch differs from it, say so and ask which to
  review.

## 2. Write the comment to a file

Write the rendered Markdown to a temporary file and post it from there. Never pass a review as an inline
shell argument: it is untrusted content and may contain quotes, backticks or `$(...)`.

## 3. Preview and wait

Show the user the full comment, the list of line threads (ID, `file:line`, one-line body), and whether an
existing comment will be **edited** or a new one **created**. Wait for an explicit OK.

## 4. Post the summary, updating in place

The summary comment ends with `<!-- context-aware-review:summary head=<sha> -->`. Look for an existing
comment with that marker **written by the signed-in user** and edit it; otherwise create one. Never edit a
comment someone else wrote.

### GitHub

```sh
# who am I
gh api user --jq .login

# find an existing summary (top-level PR comments)
gh api --paginate "repos/{owner}/{repo}/issues/<number>/comments" \
  --jq '.[] | select(.user.login=="<login>" and (.body|contains("<!-- context-aware-review:summary"))) | .id'

# edit it
gh api -X PATCH "repos/{owner}/{repo}/issues/comments/<comment_id>" -F body=@<file>

# or create it
gh api "repos/{owner}/{repo}/issues/<number>/comments" -F body=@<file> --jq .html_url
```

`{owner}` and `{repo}` are filled in by `gh` from the current repository.

### GitLab

```sh
# who am I
glab api user | jq -r .username

# find an existing summary (MR notes)
glab api --paginate "projects/:id/merge_requests/<iid>/notes?per_page=100" \
  | jq '.[] | select(.author.username=="<username>" and (.body|contains("<!-- context-aware-review:summary"))) | .id'

# edit it
glab api -X PUT "projects/:id/merge_requests/<iid>/notes/<note_id>" -F body=@<file>

# or create it
glab api -X POST "projects/:id/merge_requests/<iid>/notes" -F body=@<file>
```

`:id` is filled in by `glab` from the current repository. If your `glab` version reads `@file` differently,
check `glab api --help` before posting rather than guessing.

## 5. Line threads, blockers only

- At most **five**. If there are more blockers, post the five most serious and say so in the summary.
- Only on lines that are **in the diff**. A blocker on an unchanged line stays in the summary only.
- Each thread ends with `<!-- context-aware-review:thread id=<ID> -->`. Before posting, list existing
  threads; if one with the same ID is still open, leave it alone. If a blocker from an earlier run is now
  fixed, reply "Fixed in `<sha>`." to its thread; don't resolve it for the author.

### GitHub

```sh
gh api "repos/{owner}/{repo}/pulls/<number>/comments" \
  -F body=@<thread-file> -f commit_id=<head_sha> -f path=<path> -F line=<line> -f side=RIGHT
```

### GitLab

Get the SHAs from `glab api "projects/:id/merge_requests/<iid>" | jq .diff_refs`, then:

```sh
glab api -X POST "projects/:id/merge_requests/<iid>/discussions" \
  -F body=@<thread-file> \
  -f "position[position_type]=text" \
  -f "position[base_sha]=<base_sha>" -f "position[start_sha]=<start_sha>" -f "position[head_sha]=<head_sha>" \
  -f "position[new_path]=<path>" -F "position[new_line]=<line>"
```

If a line thread fails (the line moved, or isn't in the diff), keep going and list the failures; the
summary still holds every finding.

## 6. Report back

Reply with the link to the summary comment, how many line threads were posted, and anything that failed.
