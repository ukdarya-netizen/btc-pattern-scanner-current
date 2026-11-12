---
name: GitHub proxy
description: Replit's GitHub CLI may configure an internal secure proxy remote.
---
GitHub CLI operations can create remotes on `github.replit.internal` while reporting the public repository URL on `github.com`. The CLI explicitly identifies this as Replit's secure GitHub proxy.

For one-off imports from a pinned commit, direct `git fetch` may be blocked because it writes to `.git`. Prefer the ready GitHub App connector's read-only contents API, verify each requested SHA-256 before writing workspace files, and avoid changing refs.

**Why:** Assuming the remote must use github.com can incorrectly block an otherwise working repository connection. A source-control connector also withheld credentials while the GitHub App connector and CLI worked.

**How to apply:** Verify the repository owner/name and recognize both public and Replit secure-proxy hosts; for pinned file imports, prefer authenticated content reads over fetching into `.git`; do not extract tokens or rewrite working authentication merely because the host differs.
