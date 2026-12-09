# load

k6 scripts. k6 runs from its official Docker image (version pinned below), so nothing is installed
on the host and every clone runs the same binary.

## holds-write (Phase 3 baseline)

Write-only: `POST /reservations` with quantity 1 against one tier of 1,000 units, 200 users signed
in once in `setup()`. No thresholds: it observes. The full scenario is designed in Phase 10.

```bash
docker compose up -d
pnpm migration:run
pnpm build
AUTH_THROTTLE_LIMIT=1000 node --env-file=.env dist/main.js   # separate terminal

pnpm seed:load            # before EVERY run: resets the tier; prints TIER_ID
docker run --rm --network host -v "$PWD/load:/load:ro" \
  -e TIER_ID=<printed id> grafana/k6:1.4.2 run /load/k6/holds-write.js
```

Optional variables: `BASE_URL` (default `http://127.0.0.1:3000`), `VUS` (50), `ITERATIONS`
(2000), `USERS` (200, at most the number `seed:load` creates).

Why the API needs `AUTH_THROTTLE_LIMIT`: sign-in allows 5 attempts per IP per minute, and every
VU signs in from this one machine. The limit is raised for the run, never switched off.

Read `holds_created` / `holds_sold_out` / `holds_user_limit` for outcomes and the
`{name:POST /reservations}` lines for latency; the top-level `http_req_duration` also contains the
setup sign-ins, which are slow on purpose (password hashing).
