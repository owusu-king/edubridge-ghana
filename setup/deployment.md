# Deploying EduBridge to production

The step-by-step procedure. The reasons behind each step: `docs/DEPLOYMENT-AND-OPERATIONS.md`. The guide for
school staff and parents: `docs/USER-MANUAL.md`. `<angle brackets>` mark values only you can supply.

## 0. Decide first (founder)

1. **Host and region** (D-12): any provider that runs a container image as two services plus a managed
   PostgreSQL 16 with point-in-time recovery. Europe (London or Frankfurt) or AWS Cape Town; test the speed from
   Accra and take advice on Act 843 (cross-border data) before choosing.
2. **What is switched on at launch:** live Mobile Money (Paystack live key), WhatsApp, the AI assistant, a demo
   school on the landing page. Each is optional; each paid service needs your approval first.
3. Nothing in this guide is bought, switched on or deployed without your approval.

## 1. Prerequisites

1. Hosting that runs the `Dockerfile` image (Node.js 22) as two services, **web** and **worker**, behind HTTPS.
2. Managed PostgreSQL 16 in the same region, with point-in-time recovery.
3. A domain for the app, e.g. `<app.yourdomain>`.
4. Accounts: Brevo (email, sending domain verified), Arkesel (SMS, sender ID approved), Paystack (schools'
   Mobile Money; test key until live is approved). Optional: EduBridge's own Paystack account (invoices), Meta
   WhatsApp Cloud API, Groq (free AI tier), an uptime monitor.

## 2. Environment variables and secrets

Store every value in the platform's secrets manager, never in the repository or the image. Give **web and worker
the same set**; give `MIGRATION_DATABASE_URL` only to the release job and to whoever runs the one-off scripts.

| Variable                                         | Value                                                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                                       | `production` (already set in the image)                                                                                  |
| `DATABASE_URL`                                   | `postgres://edubridge_app:<password>@<host>:5432/<db>?sslmode=require`                                                   |
| `MIGRATION_DATABASE_URL`                         | `postgres://edubridge_owner:<password>@<host>:5432/<db>?sslmode=require` (release job and scripts only)                  |
| `APP_URL`                                        | `https://<app.yourdomain>` (exact public origin, no trailing slash)                                                      |
| `MFA_ENCRYPTION_KEY`                             | output of `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`; copy it to an offline vault too |
| `TRUSTED_PROXY_HOPS`                             | number of proxies in front of the web (default 1)                                                                        |
| `BREVO_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME` | `<key>`, `<no-reply@yourdomain>`, `EduBridge`                                                                            |
| `ARKESEL_API_KEY`, `SMS_SENDER_ID`               | `<key>`, `<approved sender id>`                                                                                          |
| `MOBILE_MONEY_PROVIDER`, `PAYSTACK_SECRET_KEY`   | `paystack`, `<sk_test_…>` (or `none`)                                                                                    |
| `TRUST_HOSTING`, `TRUST_BACKUPS`                 | one true sentence each for the public `/trust` page (where data is hosted, how it is backed up)                          |
| Optional                                         | `VAPID_*`, `WHATSAPP_*`, `EDUBRIDGE_PAYSTACK_*`, `LANDING_*`, `DEMO_SCHOOL_SLUG`, `MOBILE_MONEY_MOCK_SECRET` (§8)        |

**Never set in production:** `NOTIFICATIONS_TRANSPORT=log`, `MOBILE_MONEY_PROVIDER=mock`,
`EDUBRIDGE_PAYMENTS_PROVIDER=mock`, `PLATFORM_MFA_REQUIRED=false`, `PASSWORD_RESET_LIMIT_PER_IP_HOUR`. Web and
worker refuse to start with any of them on a public `APP_URL`, and also without `DATABASE_URL`, an `https://`
`APP_URL` or a valid `MFA_ENCRYPTION_KEY`, or when `DATABASE_URL` is a superuser or `BYPASSRLS` role. Leave
`AI_API_KEY` and `ANTHROPIC_API_KEY` empty: AI keys are stored encrypted under Admin → Integrations (§8).

## 3. Database setup and migrations

1. As the provider's admin user (passwords: long random values, stored only in the secrets manager):
   ```sql
   CREATE ROLE edubridge_owner LOGIN PASSWORD '<owner password>';
   CREATE ROLE edubridge_app LOGIN PASSWORD '<app password>' NOSUPERUSER NOBYPASSRLS;
   CREATE ROLE edubridge_backup LOGIN PASSWORD '<backup password>' BYPASSRLS;
   GRANT pg_read_all_data TO edubridge_backup;
   CREATE DATABASE <db> OWNER edubridge_owner;
   ```
2. Release job (every deploy, before the new web starts): the image with command `npm run db:migrate` and
   `MIGRATION_DATABASE_URL` set. Run one migration job at a time.
3. Never run `db:seed` or `perf:pilot` against production (they create test accounts with a known password).
4. Database connections: up to 10 per web instance and 10 for the worker; keep the provider's limit above
   `(web instances + 1) × 10 + 2`. If a pooler is used, session mode only (transaction mode breaks tenant isolation).

## 4. Storage and external integrations

1. Uploaded files live in PostgreSQL (`stored_files`): no separate storage bucket to configure.
2. Brevo: authenticate the sending domain (SPF, DKIM, DMARC) before inviting users.
3. Paystack (schools): webhook URL `https://<app.yourdomain>/api/v1/mobile-money/callbacks/paystack`. Live
   payments only after approval: `PAYSTACK_SECRET_KEY=sk_live_…`, `PAYSTACK_ALLOW_LIVE=true`,
   `PAYSTACK_CUSTOMER_EMAIL_DOMAIN=<yourdomain>`, and each school's subaccount code on its admin page.
4. Paystack (EduBridge invoices, optional): webhook `https://<app.yourdomain>/api/v1/billing/paystack`. After
   paying, schools return to `/s/<school>/plan/paid` (older `/settings/plan/…` links redirect there).
5. WhatsApp (optional): webhook `https://<app.yourdomain>/api/v1/whatsapp/webhook`, verify token
   `WHATSAPP_VERIFY_TOKEN`; create the eight templates in `docs/DEPLOYMENT-AND-OPERATIONS.md` §10.

## 5. Build and deploy

1. CI green on the commit (format, lint, typecheck, unit and integration tests, build, Playwright).
2. Take a manual database snapshot.
3. Build the image: `docker build -t edubridge:<git sha> .` (or let the platform build the `Dockerfile`). The image
   holds no secrets, so the same image goes to every environment.
4. Run the release job (§3.2).
5. **Web:** the image's default command (listens on `$PORT`, default 3000), two instances, rolled one at a time.
   **Worker:** the same image with command `npm run worker`, **exactly one** instance, restarted after the web.
   Restart policy: always. Without Docker: `npm ci` (not `--omit=dev`), `npm run build`, then
   `npx next start -p $PORT` and `npm run worker`.

## 6. Domain, HTTPS and health

1. Point `<app.yourdomain>` at the platform; enable its automatic certificate and HTTP→HTTPS redirect.
2. Health check for the load balancer and restarts: `GET /api/health` → `200 {"status":"ok"}` (503 when the
   database is unreachable). The image also has a built-in container health check.
3. Smoke test: sign in, a school's Fees page, a receipt PDF, `/p/login`. Check one audit entry shows the
   real client IP (if not, fix `TRUSTED_PROXY_HOPS`).

## 7. First platform administrator and first school

1. Create your own account by an invitation, or sign up on the first school's invitation, then run (once):
   `npm run platform:admin -- grant <your email>` with `MIGRATION_DATABASE_URL`. Set up two-step verification
   at the next sign-in. Platform access is never granted from inside the app.
2. **Admin → Schools → New school:** school name, address (e.g. `kpone-ridge`), start date, plan name, campus and
   student limits, Proprietor's email → **Create school**. Send the Proprietor the invitation link it shows.
3. The Proprietor accepts, sets a password and two-step verification, and follows **Continue setup** on the
   Command Center (calendar, classes, fees, staff, students). Staff are invited from **Members**.

## 8. Optional services

1. **AI assistant (free tier):** Admin → Integrations → AI: provider Groq, model `qwen/qwen3.8-27b` (scored 5/5
   in `npm run ai:eval` on 2026-12-01), paste the Groq key, save, then switch AI on. Free providers receive
   de-identified data only. Each school's Proprietor then turns the assistant on under Settings → Preferences →
   Assistant. A paid provider needs your approval and the data-protection review first.
2. **Demo school on the landing page:** with `NODE_ENV=production`, `MIGRATION_DATABASE_URL` and `DATABASE_URL`
   set, run `npm run demo:school -- --slug=demo-academy` during school hours (it prints the staff sign-ins and a
   generated password: keep them in the password manager). Then set `DEMO_SCHOOL_SLUG=demo-academy` and
   `MOBILE_MONEY_MOCK_SECRET=<32+ random characters>`. A demo school is labelled on every page, never sends
   messages and is left out of the parent view.

## 9. Backup and restore

1. Provider point-in-time recovery: on, at least 14 days.
2. Daily logical dump to storage in another account or region, encrypted, kept 30 days (monthly for a year):
   `pg_dump "postgres://edubridge_backup:<password>@<host>:5432/<db>?sslmode=require" -Fc -f edubridge-<date>.dump`
   (if the provider forbids `BYPASSRLS`, rely on its snapshots and drill restores with those).
3. Restore drill before the first school and quarterly: create an empty database owned by `edubridge_owner`, then
   `pg_restore --no-owner --role=edubridge_owner --exit-on-error -d <scratch db url> edubridge-<date>.dump`,
   then `npm run db:migrate` against it (expect no changes). Compare row counts and
   `select sum(amount_pesewas) from ledger_entries` with the source; record the time taken.
4. Restoring after data loss: stop the worker, restore to a new database at a point before the incident, check
   it, switch `DATABASE_URL`, start web, then worker; tell affected schools the restore time.

## 10. Monitoring and routine checks

1. Uptime check on `/api/health` every minute, alerting by SMS or email.
2. Keep web and worker logs 30 days; alert on `refused to start`, `worker cycle failed` and
   `database connection lost`.
3. Database alerts: storage over 70%, connections near the limit, long-running queries.
4. Weekly: Mobile Money payments held for review, open reconciliation differences, failed messages, backups ran.
   Monthly: `npm audit`, platform admin list review. Quarterly: restore drill.

## 11. Rollback

1. Redeploy the previous image (web, then worker). Migrations add or widen (a column is dropped only a release
   after the code stopped using it), so the previous version runs on the newer schema; never reverse or edit an
   applied migration (fix forward with a new one).
2. Restore from backup (§9.4) only for data loss, never to undo a deploy.

## 12. Go-live checklist

- [ ] Host, region and launch services approved (§0); paid accounts approved.
- [ ] Secrets set on web, worker and release job (§2); `MFA_ENCRYPTION_KEY` copied to an offline vault.
- [ ] Database roles created; release job ran `db:migrate` cleanly (§3).
- [ ] Brevo domain authenticated; Arkesel sender ID approved; Paystack webhook set (§4).
- [ ] Two web instances and exactly one worker running; `/api/health` returns 200 over HTTPS (§5, §6).
- [ ] Smoke test passed, audit shows the real client IP (§6.3).
- [ ] Platform administrator granted with two-step verification; first school created (§7).
- [ ] Point-in-time recovery on, daily dump running, one restore drill done and timed (§9).
- [ ] Uptime monitor and log alerts set (§10).
- [ ] Staff and parents given `docs/USER-MANUAL.md` (or its printed copy).
