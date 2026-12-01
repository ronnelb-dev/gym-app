# Issue tracker: GitHub

Issues and build tickets live in the private `gym-app` GitHub repository. Use the `gh` CLI when installed and authenticated. If it is unavailable, use GitHub Desktop for repository operations and the GitHub web interface for issue operations.

## Conventions

- Before creating an issue, verify the current repository is the user's `gym-app` repository.
- Create one issue per independently reviewable slice, with a clear outcome and acceptance criteria.
- Use GitHub's native blocked-by dependencies for build ordering. If unavailable in the UI, include `Blocked by: #<number>` in the issue body.
- Use the labels mapped in `docs/agents/triage-labels.md`.
- Keep GitHub Issues as the source of truth for ticket status; docs in this repository describe product intent and architecture.
- Do not treat public pull requests as a triage/request surface by default.
