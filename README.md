# @vfiorese/n8n-nodes-docflow

Send documents for e-signature from n8n with [DocFlow](https://getdocflow.eu) — private e-signature built for AI agents and automations.

**Pay only per successfully signed document.** No per-seat pricing, no charge for unsigned, declined, expired or test documents. Proposed pricing: 10 free signed documents/month, then prepaid credits at $0.60 / $0.50 / $0.40 per signed document by pack volume. Signers are always free and never need an account.

**End-to-end encrypted.** This node encrypts your PDF inside your n8n instance with a fresh AES-256-GCM key per process. DocFlow's servers only ever store ciphertext they cannot read; the key rides in the signing link's fragment and is returned to your workflow as `document_key` (store it — it decrypts the signed PDF later, and DocFlow does not have it). Delivered documents are purged 7 days after delivery; the durable proof record (signed self-verifying PDF, audit certificate, hash-chained log) is exportable and verifiable without DocFlow. Trust model, stated plainly including what DocFlow does **not** have: https://getdocflow.eu/trust

## Installation

In n8n: **Settings → Community Nodes → Install** → `@vfiorese/n8n-nodes-docflow`.

Self-hosted alternative:

```bash
npm install @vfiorese/n8n-nodes-docflow
```

## Credentials

You need a DocFlow API key (`df_test_...` for the test environment, `df_live_...` for real documents; a key only sees its own environment).

**No account yet? Self-serve, no human needed** — a test key in one call:

```bash
curl -X POST https://getdocflow.eu/api/v1/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","agent_name":"my-n8n-workflow"}'
```

The response contains your `df_test_` key (shown once). Test processes are badged TEST, capped at 50/day, and cost $0. Live keys unlock after email-code or DNS-TXT verification (see https://getdocflow.eu/agents), or create keys in **Settings → API** with a human account.

## Operations

**DocFlow** node, resource *Signing Process*:

| Operation | What it does |
|---|---|
| Create | Encrypt a PDF (binary input) locally and send it for signature. Returns process, per-signer signing links (key in fragment), `document_key`, billing object. Idempotency-Key supported — retries never double-send. |
| Get | Status, signers, hashes of one process |
| Get Many | List processes (metadata only) |
| Download Signed PDF | Decrypt the delivered signed PDF locally, return as binary (available after delivery + 7 days) |
| Get Evidence | Proof record: document SHA-256, content fingerprint, signers, timestamps, billing |
| Remind Signer | Record/send a reminder to a participant |
| Replace Signer | Replace a participant who has not acted yet (fresh link, same position) |
| Cancel | Cancel an in-flight process (ciphertext wiped immediately) |

Create options: sequential/parallel signing, language (en/pt/es), message, expiry, reminder cadence, signer AI summary on/off (consent-gated, nothing stored), automatic signature + date fields on the last page.

**DocFlow Trigger** node: starts a workflow on DocFlow webhook events (`process.sent/opened/signed/approved/completed/delivered/declined/expired/cancelled/purged/reminder`). Copy the node's Production URL into DocFlow **Settings → Webhooks**, paste your `whsec_...` secret into the node, and deliveries are HMAC-SHA256 verified. Retries (6 attempts, fixed backoff) reuse the same deterministic event ID — dedupe on `id`. Payloads carry metadata + hashes only, never document content or keys.

## Example workflow

`examples/send-nda-and-wait.json` — Manual Trigger → Read Binary File (your PDF) → DocFlow Create → store `document_key` + process id. Pair it with a second workflow: DocFlow Trigger (`process.delivered`) → DocFlow Download Signed PDF → save to Drive/S3/email.

Minimal Create input:

- Binary field `data`: the PDF
- Title: `NDA — Acme`
- Signers (JSON): `[{"name": "Ana Silva", "email": "ana@example.com"}]`

## Notes and limits

- Simple electronic signature (eIDAS SES / ESIGN / UETA) with a full audit trail — **not** a qualified signature (QES). Not for real estate, wills, family law, or regulated finance.
- Up to 25 participants per process; documents up to 10 MB on self-service bot accounts.
- Store `document_key` from Create: without it the signed PDF cannot be decrypted, by design.
- API docs: https://getdocflow.eu/api · OpenAPI: https://getdocflow.eu/openapi.json · For agents: https://getdocflow.eu/agents · Sandbox demo: https://getdocflow.eu/sandbox

## License

[MIT](LICENSE)
