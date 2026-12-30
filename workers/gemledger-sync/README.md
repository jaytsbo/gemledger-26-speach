# GemLedger-26 Sync & e-Invoice Worker

Cloudflare Workers + D1 + Email Routing backend for:
1. **Zero-Knowledge E2E Encrypted Sync** (server stores only `{ ciphertext, iv, salt, version }`; never receives passphrase or plaintext transactions).
2. **Optimistic Concurrency Conflict Detection** (mismatched `baseVersion` never overwrites server state; returns `conflicts[]` for client Keep-Both resolution).
3. **Taiwan MOF e-Invoice Email Ingestion** (parses MIME/multipart/base64/quoted-printable CSV emails with `M|`/`D|` rows and strictly deduplicates by `(user_id, invoice_no)`).

## Routes

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | No | Service health check |
| `POST` | `/auth/magic-link` | No | Issue 15-min single-use hashed magic link token (sends via Resend if `RESEND_API_KEY` set) |
| `POST` | `/auth/verify` | No | Consume magic link token, upsert user + deterministic `invoice_alias`, return HS256 JWT |
| `POST` | `/auth/google` | No | Verify Google ID token (`oauth2.googleapis.com/tokeninfo`), upsert user, return HS256 JWT |
| `GET` | `/auth/me` | Bearer JWT | Return current user profile + forwarding alias |
| `GET` | `/sync/pull?since=<iso>` | Bearer JWT | Pull encrypted records updated after `since` (`updated_at ASC`) |
| `POST` | `/sync/push` | Bearer JWT | Push encrypted records with optimistic concurrency (`accepted` / `conflicts`) |
| `GET` | `/invoices/inbox` | Bearer JWT | List pending e-invoices (`?includeImported=1` optional) |
| `POST` | `/invoices/ack` | Bearer JWT | Mark `{ invoiceNos: string[] }` as imported |

## Setup & Deployment

Run inside `workers/gemledger-sync/`:

```bash
# 1. Create the D1 database and copy the returned database_id into wrangler.toml
npx wrangler d1 create gemledger-sync-db

# 2. Apply schema migrations (local & remote)
npx wrangler d1 migrations apply gemledger-sync-db --local
npx wrangler d1 migrations apply gemledger-sync-db --remote

# 3. Configure required & optional secrets
npx wrangler secret put JWT_SECRET
# Optional: enable real Magic Link email delivery via Resend
npx wrangler secret put RESEND_API_KEY

# 4. Update [vars] in wrangler.toml
#    - ALLOWED_ORIGIN = "https://gemledger-26.pages.dev"
#    - INVOICE_DOMAIN = "invoices.yourdomain.com"
#    - GOOGLE_CLIENT_ID = "<optional OAuth client ID>"

# 5. Deploy the Worker
npx wrangler deploy
```

## Cloudflare Email Routing Setup

1. In Cloudflare Dashboard → **Email** → **Email Routing**, enable Email Routing for your domain (e.g. `invoices.yourdomain.com`).
2. Add a **Catch-all address** rule (or matching `inv-*` custom route):
   - **Action:** `Send to a Worker`
   - **Destination:** `gemledger-sync`
3. Each authenticated user gets a unique forwarding address: `<invoiceAlias>@<INVOICE_DOMAIN>` (e.g. `inv-a1b2c3d4e5@invoices.yourdomain.com`).
4. Forward Taiwan MOF e-invoice carrier notification emails (containing CSV attachments or inline `M|`/`D|` rows) to that address. Duplicate `invoice_no` rows are automatically ignored via `INSERT OR IGNORE` + `UNIQUE (user_id, invoice_no)`.

## Local Development

```bash
npx wrangler dev
```

When `RESEND_API_KEY` is omitted, `POST /auth/magic-link` inserts the hashed token into D1 and returns `{ ok: true, sent: false, devMode: true, expiresAt }` without leaking raw tokens in the HTTP response.
