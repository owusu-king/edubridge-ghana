# Free online demo for showing schools

Puts the made-up demo school online at no cost: the database on Neon's free plan, and the web app on either

- **Vercel** (`vercel.json`): fast, on the free Hobby plan. Its terms allow personal or non-commercial use only, so use
  it for a short private showing, not for selling to schools; or
- **Render** (`render.yaml`): free for as long as you like, but slower and asleep between visits.

The commands are for PowerShell, in the project folder. `<angle brackets>` mark values you fill in.

**Never put a real school, student or parent on it.** It has no worker and no backups. A paying school gets a new
deployment made with `setup/deployment.md`; the demo is never turned into one.

## 1. Push the code

Commit and push the branch you want to show, including `vercel.json` and `render.yaml`. Both hosts build what is on
GitHub, not what is on your PC. Vercel builds `main`, so merge the branch first.

## 2. Create the database on Neon

1. Create it in one of two ways. The name does not matter, and PostgreSQL 16 or newer works (tested on 16 and 18).

   **Through Vercel** (the only way if Vercel made your Neon account):

   - In Vercel, open **Storage** and create a **Neon** database: region **Frankfurt**, **Auth** off, free plan.
   - When it offers to connect a project, choose **Skip**. Connecting adds a `DATABASE_URL` of its own, for the owner
     role, and EduBridge refuses to start with it. If you have already connected one, open the database's **Projects**
     list and remove the connection; the database stays.
   - Choose **Open in Neon** to reach the SQL Editor used below.

   **Directly at neon.com:** create a project in region **AWS Europe (Frankfurt)**. In the compute settings, set the
   maximum size to the smallest (0.25 CU) so the free hours last.

2. Make two passwords by running this twice. Keep them in your password manager.
   ```powershell
   node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
   ```
3. In Neon's **SQL Editor**, run:
   ```sql
   CREATE ROLE edubridge_owner LOGIN PASSWORD '<owner password>';
   CREATE ROLE edubridge_app LOGIN PASSWORD '<app password>' NOBYPASSRLS;
   GRANT edubridge_owner, edubridge_app TO CURRENT_USER;
   ```
   Then run this on its own:
   ```sql
   CREATE DATABASE edubridge OWNER edubridge_owner;
   ```
4. Choose **Connect**, turn **connection pooling off**, and copy the host. It looks like
   `ep-….eu-central-1.aws.neon.tech`, without `-pooler`.

## 3. Build the demo school on your PC

Built straight onto Neon this would take hours, so make it here (about three minutes) and copy it across. Your
development database is not touched. Any day will do: the school is always in the middle of a term.

```powershell
docker start edubridge-db
docker exec edubridge-db createdb -U postgres -O edubridge_owner edubridge_demo
$env:MIGRATION_DATABASE_URL = "postgres://edubridge_owner:edubridge_owner_local@localhost:5433/edubridge_demo"
$env:DATABASE_URL = "postgres://edubridge_app:edubridge_app_local@localhost:5433/edubridge_demo"
$env:NODE_ENV = "production"
npm run db:migrate
npm run demo:school
```

It ends with the staff sign-ins and a password. Save them now: the password is not shown again.

## 4. Copy it to Neon

```powershell
$neon = "postgres://edubridge_owner:<owner password>@<neon host>/edubridge?sslmode=require"
docker cp scripts/demo/copy-online.sh edubridge-db:/tmp/copy-online.sh
docker exec -e "TARGET=$neon" edubridge-db bash /tmp/copy-online.sh
```

It sends the data in small parts and repeats any the connection spoils, so a few "try 1 of 10" lines are normal. It has
worked when it ends with **Done … all 178 tables match** (the number may differ). If it stops, run the last line again:
it clears its own half-finished copy first, and never clears a database that holds a real school.

Then remove the local copy and **close this PowerShell window**, so later commands go back to your development database:

```powershell
docker exec edubridge-db dropdb -U postgres edubridge_demo
```

## 5a. Create the site on Vercel

1. Sign up at vercel.com with GitHub, if you have not yet, and choose the free **Hobby** plan. Use the GitHub account
   whose verified email is on your commits (`git log -1 --format=%ae`): on Hobby, Vercel refuses other authors.
2. **Add New → Project**, import `edubridge-ghana` (allow access to that repository only) and name it
   `edubridge-demo`.
3. Under **Environment Variables**, add these. Never import `.env.local`: it holds your own keys and local addresses.

   | Name                       | Value                                                                           |
   | -------------------------- | ------------------------------------------------------------------------------- |
   | `DATABASE_URL`             | `postgres://edubridge_app:<app password>@<neon host>/edubridge?sslmode=require` |
   | `APP_URL`                  | `https://edubridge-demo.vercel.app` (no slash at the end)                       |
   | `MFA_ENCRYPTION_KEY`       | a new key from the command below                                                |
   | `MOBILE_MONEY_MOCK_SECRET` | another new key from the command below                                          |
   | `MOBILE_MONEY_PROVIDER`    | `none`                                                                          |
   | `DEMO_SCHOOL_SLUG`         | `demo-academy`                                                                  |

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

4. **Deploy.** If Vercel gives the site a different address, correct `APP_URL` under **Settings → Environment
   Variables** and redeploy.
5. When you have finished showing it, delete the project. Every push to `main` publishes to it until you do.

Then go to step 6.

## 5b. Or create the site on Render

1. Sign up at render.com with GitHub and allow access to the `edubridge-ghana` repository only.
2. **New → Blueprint**, choose the repository and the branch from step 1. Render reads `render.yaml`. Check that the
   plan says **Free**.
3. Fill in the two values it asks for:

   | Name           | Value                                                                           |
   | -------------- | ------------------------------------------------------------------------------- |
   | `DATABASE_URL` | `postgres://edubridge_app:<app password>@<neon host>/edubridge?sslmode=require` |
   | `APP_URL`      | `https://edubridge-demo.onrender.com` (no slash at the end)                     |

   `DATABASE_URL` uses **edubridge_app**, not the owner: the site refuses to start with a role that can see across
   schools.

4. Apply it and wait for the build. If no build starts, choose **Manual Deploy**.
5. Look at the address Render gave the site. If `edubridge-demo` was taken it is different: correct `APP_URL` under
   **Environment** and deploy again.

## 6. Check it

1. `https://<your address>/api/health` shows `{"status":"ok"}`.
2. On the landing page, **Explore the demo school** opens the school and looks right on a phone too.
3. Render only: visit limits need each visitor's real address. In Neon's SQL Editor, with the `edubridge` database selected, run
   `SELECT ip_address, created_at FROM sessions ORDER BY created_at DESC LIMIT 3;` and compare the top one with what
   whatismyipaddress.com shows (the IPv4 or the IPv6 address). If it differs, add `TRUSTED_PROXY_HOPS` = `2` on
   Render, deploy, visit again and check again; then try `3`.

## 7. Showing it to a school

- **Open it five minutes early.** On Render it sleeps after 15 minutes without visitors and takes a minute or more to wake.
  Pages are slower than on a paid plan: a few seconds each.
- **Give schools the "Explore the demo school" button.** It lasts two hours and changes nothing
  in the school: registers a visitor saves stay in their own browser for a day. Keep the staff
  sign-ins for yourself: they can change the demo.
- **What will not happen:** emails and SMS are never sent, and scheduled work (reminders, scheduled announcements, bus
  alerts) does not run.
- **"Book a visit" on the landing page takes real contact details.** Send the link only to schools you are talking
  to. Read requests with `SELECT * FROM sales_enquiries;` in Neon, move them somewhere safe and delete them.
- **"Something went wrong" now and then** means the database ran out of connections (about 100 on Neon's free plan). On
  Vercel each copy of the app keeps to four and closes them when idle (`src/server/db/vercel-pool.ts`).
- **Do not use an uptime monitor or "keep awake" service.** It would use up the free monthly hours, and the demo would
  stop until the next month.

## 8. Later

- **New version:** push it. If it has new files in `drizzle/`, run `npm run db:migrate` first in a new PowerShell window
  with `$env:MIGRATION_DATABASE_URL` set to the `$neon` address from step 4. Then choose **Manual Deploy** on Render,
  where pushing alone publishes nothing. Vercel publishes each push to `main` by itself.
- **Fresh data:** registers can be taken for at least 12 weeks after the demo is made, but the last registers and
  payments stay at the day it was made. Make it again before an important showing. In Neon run `DROP DATABASE edubridge WITH (FORCE);`, then
  `CREATE DATABASE edubridge OWNER edubridge_owner;` (each on its own), and repeat steps 3 and 4. This also deletes any
  "Book a visit" requests.
- **Closing it:** delete the project on Vercel or the service on Render, and the project on Neon.
