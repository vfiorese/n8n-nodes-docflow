# Publish checklist — n8n-nodes-docflow

Status Dec 11, 2026: package built + tested locally, **not published** (needs owner's npm + GitHub). Package name `n8n-nodes-docflow` verified free on npm.

## Why this shape (verified-node criteria, checked Dec 11, 2026)

- Name `n8n-nodes-<name>`, keyword `n8n-community-node-package`, nodes/credentials registered in `package.json` `n8n` attribute, strict mode on.
- **Zero runtime dependencies** (only peer `n8n-workflow`); TypeScript; English only; MIT; single service (action + trigger for DocFlow).
- No env vars, no filesystem access in node code (crypto via Node built-ins only).
- Since **May 1, 2026**, verified nodes must be published from a **GitHub Actions workflow with npm provenance** — a laptop publish is rejected for verification. `.github/workflows/publish.yml` is ready.
- Must pass `npm run lint` (n8n linter via `@n8n/node-cli`) and `npx @n8n/scan-community-package n8n-nodes-docflow` after publishing.
- README covers setup, auth, operations, example workflow. Review can take up to ~4 weeks; the node is installable on self-hosted n8n as soon as it's on npm, verified badge (n8n Cloud availability) comes after Creator Portal approval.

## Owner steps (one sitting, ~15 min)

1. **npm account** (free): npmjs.com → sign up (username suggestion `vfiorese`), enable 2FA.
2. **GitHub repo** (public): create `vfiorese/n8n-nodes-docflow`, push this folder. `repository.url` in package.json already points there — keep them matching exactly (provenance check).
3. **npm Trusted Publisher**: npmjs.com → package settings (after first publish) or account → Trusted Publishers → add GitHub repo `vfiorese/n8n-nodes-docflow`, workflow `publish.yml`, allow `npm publish`. Note: new configs default to staged publishing and expire if the first publish doesn't succeed within 2 days. Alternative: create a granular/automation token and add it as `NPM_TOKEN` secret in the GitHub repo.
4. **First release**: GitHub → Releases → publish `v0.1.0` → workflow builds, tests, publishes with provenance. Verify: `npm view n8n-nodes-docflow version`.
5. **Scan**: `npx @n8n/scan-community-package n8n-nodes-docflow` — fix anything it flags.
6. **Submit for verification**: creators.n8n.io/nodes → submit package + repo. Author/maintainer on npm must match GitHub.
7. After approval: node appears in n8n Cloud's verified community nodes; announce (launch burst / blog).

## Before first publish (Muse)

- [x] `npm run lint` clean (0 errors, 2 icon-theme warnings) — Dec 11
- [x] Live smoke test Dec 11: create 201 → get 200 → DELETE cancel 200 (test env). NOTE: prod cancel is DELETE /processes/:id and replace is POST /processes/:id/replace — OpenAPI says /cancel and /replace-signer, spec drift to fix in DocFlow.
- [x] Icon: SVG (docflow.svg) in node, trigger and credential
