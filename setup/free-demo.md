# Free online demo for showing schools

Puts the made-up demo school online at no cost: the web app on Render's free plan (`render.yaml`), the database on
Neon's free plan. The commands are for PowerShell, in the project folder. `<angle brackets>` mark values you fill in.

**Never put a real school, student or parent on it.** It has no worker and no backups. A paying school gets a new
deployment made with `setup/deployment.md`; the demo is never turned into one.

## 1. Push the code

Commit and push the branch you want to show, including `render.yaml`. Render builds what is on GitHub, not what is on
your PC.

## 2. Create the database on Neon

1. Sign up at neon.com and create a project: name `edubridge-demo`, **PostgreSQL 16**, region **AWS Europe
   (Frankfurt)**. In the compute settings, set the maximum size to the smallest (0.25 CU) so the free hours last.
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
development database is not touched. If you can, do this during school hours on a school day.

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
docker exec edubridge-db pg_dump -U postgres -Fc -f /tmp/edubridge-demo.dump edubridge_demo
docker exec edubridge-db pg_restore --no-owner --exit-on-error -d $neon /tmp/edubridge-demo.dump
```

No output from the last command means it worked. Then remove the local copy and **close this PowerShell window**, so
later commands go back to your development database:

```powershell
docker exec edubridge-db dropdb -U postgres edubridge_demo
docker exec edubridge-db rm /tmp/edubridge-demo.dump
```

## 5. Create the site on Render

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
2. On the landing page, **Try the demo school** opens the school and looks right on a phone too.
3. Visit limits need each visitor's real address. In Neon's SQL Editor, with the `edubridge` database selected, run
   `SELECT ip_address, created_at FROM sessions ORDER BY created_at DESC LIMIT 3;` and compare the top one with what
   whatismyipaddress.com shows (the IPv4 or the IPv6 address). If it differs, add `TRUSTED_PROXY_HOPS` = `2` on
   Render, deploy, visit again and check again; then try `3`.

## 7. Showing it to a school

- **Open it five minutes early.** It sleeps after 15 minutes without visitors and takes a minute or more to wake.
  Pages are slower than on a paid plan: a few seconds each.
- **Give schools the "Try the demo school" button.** It lasts two hours and can change nothing. Keep the staff
  sign-ins for yourself: they can change the demo.
- **What will not happen:** emails and SMS are never sent, and scheduled work (reminders, scheduled announcements, bus
  alerts) does not run.
- **"Book a visit" on the landing page takes real contact details.** Send the link only to schools you are talking
  to. Read requests with `SELECT * FROM sales_enquiries;` in Neon, move them somewhere safe and delete them.
- **Do not use an uptime monitor or "keep awake" service.** It would use up the free monthly hours, and the demo would
  stop until the next month.

## 8. Later

- **New version:** push it. If it has new files in `drizzle/`, run `npm run db:migrate` first in a new PowerShell window
  with `$env:MIGRATION_DATABASE_URL` set to the `$neon` address from step 4. Then choose **Manual Deploy** on Render.
  Pushing alone publishes nothing.
- **Fresh data:** the demo's dates grow old. In Neon run `DROP DATABASE edubridge WITH (FORCE);`, then
  `CREATE DATABASE edubridge OWNER edubridge_owner;` (each on its own), and repeat steps 3 and 4. This also deletes any
  "Book a visit" requests.
- **Closing it:** delete the service on Render and the project on Neon.
