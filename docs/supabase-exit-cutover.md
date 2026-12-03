# Cutover: Supabase -> plain Postgres

One-time move of production Nokan from self-hosted Supabase to its own Postgres
and local file storage. Supabase is left untouched until the end, so rollback is
"redeploy the previous image".

Expected downtime: 10-20 minutes (dump + restore + file copy).

## What changes

| Before | After |
|---|---|
| Browser and server talk to PostgREST with the anon / service key | Server only, Prisma over `DATABASE_URL` |
| Supabase Storage (6 buckets) | Files under `STORAGE_DIR` (`nokan-storage` Docker volume), served by `/api/files/...` and access-checked routes |
| Supabase Realtime | Postgres `LISTEN/NOTIFY` (`nokan_changes`) + SSE at `/api/realtime` |
| Migrations run by hand in the SQL editor | `prisma migrate deploy` runs on every deploy (`nokan-migrate` image) |

Env removed: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SERVICE_ROLE_KEY`.
Env added: `DATABASE_URL`.

Deploys moved from Woodpecker to Jenkins (`Jenkinsfile`, `ci/deploy.sh`): the app environment,
`DATABASE_URL` included, stays on the server in `/root/nokan-app.env` (root-only).

## 0. Before the day

1. Start a Postgres 17 container on the server, in `traefik-network`, with a volume:
   ```bash
   docker run -d --name nokan-db --restart unless-stopped --network traefik-network \
     -e POSTGRES_DB=nokan -e POSTGRES_USER=nokan -e POSTGRES_PASSWORD='<strong password>' \
     -v nokan-db:/var/lib/postgresql/data postgres:17
   ```
2. Put `DATABASE_URL=postgresql://nokan:<password>@nokan-db:5432/nokan` in `/root/nokan-app.env` (root-only).
3. Rehearse steps 2-4 against a scratch database (`nokan_rehearsal`) to time them.

## 1. Freeze

```bash
docker stop nokan-taskboard
```

## 2. Dump the public schema from Supabase

```bash
docker exec supabase-db pg_dump -U supabase_admin -d postgres -n public -Fc --no-owner --no-acl > nokan.dump
# Leave out RLS policies: they reference Supabase roles and auth.uid(), and the app no longer uses them
pg_restore -l nokan.dump | grep -v ' POLICY ' > nokan.list
```

## 3. Restore into the new database

```bash
# Old column defaults still call extensions.uuid_generate_v4(); migration 0002 replaces them
docker exec -i nokan-db psql -U nokan -d nokan -c 'CREATE SCHEMA IF NOT EXISTS extensions; CREATE EXTENSION IF NOT EXISTS "uuid-ossp" SCHEMA extensions;'
docker cp nokan.dump nokan-db:/tmp/nokan.dump && docker cp nokan.list nokan-db:/tmp/nokan.list
docker exec nokan-db pg_restore -U nokan -d nokan --no-owner --no-acl -L /tmp/nokan.list /tmp/nokan.dump
```

Then mark the baseline as applied and run the rest:

```bash
docker build --target migrate -t nokan-migrate:latest .
docker run --rm --network traefik-network -e DATABASE_URL="$DATABASE_URL" nokan-migrate:latest npx prisma migrate resolve --applied 0001_baseline
docker run --rm --network traefik-network -e DATABASE_URL="$DATABASE_URL" nokan-migrate:latest
```

Check: `SELECT count(*) FROM users; SELECT count(*) FROM tasks;` match Supabase.

## 4. Files

```bash
docker run --rm --network traefik-network -v nokan-storage:/app/storage \
  -e SUPABASE_URL=https://api.supabase.nkdlab.space -e SUPABASE_SERVICE_KEY='<service key>' \
  -e STORAGE_DIR=/app/storage -e DATABASE_URL="$DATABASE_URL" \
  nokan-migrate:latest node scripts/migrate-storage.mjs --dry-run
# same command without --dry-run
```

The script copies every bucket (skips files already copied) and rewrites stored
`https://api.supabase.nkdlab.space/storage/v1/object/public/...` URLs to `/api/files/...`
in every text/json column. Both halves are safe to re-run.

## 5. Deploy

Merge the PR to `main`. Jenkins (`Jenkinsfile`, `ci/deploy.sh`) builds both images, runs
`prisma migrate deploy` and starts the app with `/root/nokan-app.env` and the `nokan-storage` volume.
The new container must answer the MCP probe with 401, otherwise the previous one comes back.

## 6. Smoke test (5 min)

- Sign in with password and with Google.
- Open a board, move a task, add a comment and an attachment, open the attachment.
- Chat: two browsers, send a message, see it arrive live and the typing indicator.
- Notification arrives live (bell) after assigning a task to the other user.
- MCP probe: `POST /api/mcp` with `Authorization: Bearer nmcp_at_probe` returns 401.
- Public API: `GET /api/public/board` with a board token returns 200.

## Rollback

Stop the new container and start the previous one (`nokan-taskboard-prev`, or the old
Supabase image `nokan-taskboard` with its old env). Supabase still has all data up to the freeze;
anything written after cutover would need to be copied back by hand.

## After a week without issues

- Revoke the Supabase service key and anon key, stop the Supabase stack.
- `DROP SCHEMA extensions CASCADE;` in the new database.
