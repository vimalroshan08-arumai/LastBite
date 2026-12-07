---
name: lastbite-project
description: Guidance for developing and debugging the LastBite website, including its frontend, backend, database, AI assistant, and deployment.
---

# LastBite project guidance

- Inspect the repository and its documentation before making changes. Verify the current implementation instead of assuming how it works.
- Trace the relevant frontend, backend, database, and deployment code before changing behavior.
- Make the smallest complete change that solves the request.
- Keep credentials on the server. Never print, commit, or expose secrets.
- Do not run destructive database operations or deploy changes unless explicitly asked.
- Update environment examples and documentation when configuration requirements change. Use placeholders, never real credentials.
- Run relevant existing checks after code changes and report results and remaining manual steps.
