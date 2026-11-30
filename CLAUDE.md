# CLAUDE.md

## Dev server

Never start, stop or kill a dev server. The user runs it themselves.

## Git workflow (GitHub flow)

- Never commit or push directly to main.
- Before starting any change, pull the latest main and create a new branch with a short descriptive name, e.g. `add-filter-drawer`.
- Commit to that branch with clear messages.
- When I say "ready for review", push the branch and open a pull request into main with a short summary of what changed and how to check it. Give me the PR link.
- After I say a PR is merged, switch back to main, pull, and delete the old branch.

## Versions

Each version of the prototype runs under its own path, for example `/v2`, and the start page at `/` lists them all.

To create a new version, copy the latest version folder and routes file, then add an entry to the start page:

1. Copy `app/views/vN/` to `app/views/vN+1/` and change `"vN/layouts/` to `"vN+1/layouts/` in its `extends` lines.
2. Copy `app/routes/vN.js` to `app/routes/vN+1.js`, change `BASE_URL` and `VIEWS` at the top, and add a `require` for it in `app/routes.js`.
3. Add the version to the top of the `versions` list in `app/views/index.html`, with its name, date, a one-line description and link.

Internal links are built from `baseUrl`, which each version's routes file sets, so they need no changes.
