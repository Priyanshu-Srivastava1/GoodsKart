# Local setup on Windows (Postgres + PostGIS)

GoodsKart needs **PostgreSQL 16 with the PostGIS extension**. Pick one of the two options below. Option A is the quickest.

Commands are for **PowerShell**, run from the repo folder (for example `D:\goodskart`).

## 0. Node.js

- API and admin run on Node **20.19+**.
- The mobile app (Expo SDK 58, React Native 0.88) needs Node **22.13+**, so install **Node 22 LTS** from <https://nodejs.org> to run everything with one version.
- Check your version with `node -v`.

## Option A: Docker Desktop (recommended)

1. Install Docker Desktop: <https://www.docker.com/products/docker-desktop/>. Keep the WSL 2 backend on, then start Docker Desktop.
2. Start the database. This uses `docker-compose.yml` in the repo root, with user, password and database all set to `goodskart` on port 5432:
   ```powershell
   npm run db:up
   docker ps        # goodskart-db should show "healthy" after a few seconds
   ```
3. Continue with **step 2** below.

To stop the database: `docker compose down`. Your data is kept in a Docker volume. `docker compose down -v` deletes the data as well.

If port 5432 is already in use, for example by a native Postgres, change the port mapping to `"5433:5432"` in `docker-compose.yml` and use `localhost:5433` in `DATABASE_URL`.

## Option B: Native install (no Docker)

1. Download the **PostgreSQL 16** Windows installer from EDB: <https://www.enterprisedb.com/downloads/postgres-postgresql-downloads>.
   - Keep port 5432.
   - Set a password for the `postgres` user.
   - Leave **Stack Builder** ticked.
2. Install PostGIS:
   1. When Stack Builder opens, choose your PostgreSQL 16 server.
   2. Go to **Spatial Extensions** and tick **PostGIS 3.x Bundle for PostgreSQL 16**.
   3. Install it. You can skip creating a sample database.
   4. If Stack Builder didn't open, run it from the Start menu under **PostgreSQL 16, Application Stack Builder**.
3. Create the database and user. Open **SQL Shell (psql)** from the Start menu, press Enter through the prompts, give the `postgres` password, then run:
   ```sql
   CREATE ROLE goodskart LOGIN PASSWORD 'goodskart' SUPERUSER;  -- dev machine only
   CREATE DATABASE goodskart OWNER goodskart;
   \c goodskart
   CREATE EXTENSION IF NOT EXISTS postgis;
   SELECT postgis_full_version();   -- should print PostGIS 3.x
   ```
   `SUPERUSER` is only for your laptop. It lets `prisma migrate dev` create its temporary shadow database and enable PostGIS. Production uses a normal role and `db:deploy`.

## 2. Install, configure, migrate, seed

```powershell
npm install
Copy-Item apps\api\.env.example apps\api\.env
Copy-Item apps\admin\.env.example apps\admin\.env.local
Copy-Item apps\mobile\.env.example apps\mobile\.env
```

1. Open `apps\api\.env`.
   - Check that `DATABASE_URL` matches your database.
   - Change `ADMIN_PASSWORD`. It must be at least 10 characters.
2. Apply the migrations. This creates every table, the PostGIS columns and the indexes:
   ```powershell
   npm run db:deploy
   ```
3. Create the admin account from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. You can re-run this any time after changing the password:
   ```powershell
   npm run db:seed
   ```
4. Optional: add demo data. Every sample row is tagged "(sample)", and this refuses to run in production:
   ```powershell
   npm run db:seed:demo
   ```

**Updating an existing install** (for example from Day 2 to Day 3): run `npm install`, then `npm run db:deploy`. It applies only the new migrations (Day 3 adds `20261210160000_marketplace`). Keep your own `apps\api\.env`; Day 3 needs no new settings. `npm run db:seed:demo` can be re-run to add the marketplace samples.

**Updating to Day 5B (maps, tracking, payments):**
1. `npm install` (new packages: Socket.IO on the API; react-native-maps, expo-task-manager, expo-web-browser and socket.io-client in the app).
2. `npm run db:deploy` applies `20261212090000_maps_tracking_payments` (trip stages, last location, route, payments, refunds, webhook log). Existing in-transit and delivered bookings are carried over.
3. Copy the new block "Day 5B" from `apps\api\.env.example` into your `apps\api\.env`. With the values left empty everything still works: maps show a labelled estimate and online payment says it is off. Set `PUBLIC_API_URL=http://<your laptop's LAN IP>:4000/api/v1` before testing payments on the phone.
4. Keys and where to get them: `docs\maps-tracking-payments.md`.
5. In Expo Go, GPS is shared only while GoodsKart is open on the driver's phone. Background sharing needs your own development build.

When you change `apps\api\prisma\schema.prisma` later, run `npm run db:migrate` (that is `prisma migrate dev`). It creates a new migration and applies it. `npm run db:studio -w @goodskart/api` opens a table browser.

## 3. Run

Use three terminals, or in VS Code: Terminal > Run Task > **GoodsKart: start all**:

```powershell
npm run dev:api      # http://localhost:4000/api/v1, OTP codes are printed here
npm run dev:web      # http://localhost:3000  the website: drivers and suppliers sign in with their mobile number
npm run dev:admin    # http://localhost:3001/admin  staff only, sign in with ADMIN_EMAIL / ADMIN_PASSWORD
```

`npm run dev:mobile` (Expo Go, port 8081) is for the phone app later. See docs/website.md.

To check that the database is connected, open <http://localhost:4000/api/v1/health>. It should return `{"status":"ok","database":"up",...}`.

## 4. Test

```powershell
npm run test:api     # end-to-end API tests against your local database (creates users with random 7xxxxxxxxx numbers)
npm run typecheck
```

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `P1001: Can't reach database server` | Postgres isn't running. Run `docker ps`, or check that the `postgresql-x64-16` service is running in `services.msc`. |
| `type "geography" does not exist` or `extension "postgis" is not available` | PostGIS isn't installed for this server. Redo Option B step 2, or use the Docker image. |
| `permission denied to create extension "postgis"` | Run `CREATE EXTENSION postgis;` as the `postgres` user in the `goodskart` database, then run `npm run db:deploy` again. |
| `P3014 ... shadow database` on `db:migrate` | Your DB user needs `CREATEDB`: `ALTER ROLE goodskart CREATEDB;` |
| Admin login says "Email or password is incorrect" | Run `npm run db:seed` after editing `ADMIN_PASSWORD`. |
| Phone on Wi-Fi can't reach the API | Set `EXPO_PUBLIC_API_URL=http://<your PC's IPv4>:4000/api/v1` in `apps\mobile\.env` and allow Node through Windows Firewall (Private networks). |
