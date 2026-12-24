# IPL Live: real-time team updates

Follow your IPL teams and get notified **the moment anything about them changes**, whether the change comes from the admin console, a script, `mongosh` or a hand edit in MongoDB Compass. A live scorecard streams ball by ball alongside.

**Live demo:** https://souvik-ipl-live.onrender.com
<sub>Hosted on Render's free tier. If it has been idle, the first load can take up to a minute while it wakes up.</sub>

![Dashboard](docs/dashboard.png)

> **Phase 2 in progress** on this branch: real Big Bash League live scores and a reworked architecture. See [README_PHASE_2.md](README_PHASE_2.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## What it does

| # | Requirement | How it's met |
|---|---|---|
| 1 | Register / log in, token auth | JWT (HS256) in an `httpOnly`, `Secure`, `SameSite=Strict` cookie, valid 7 days. bcrypt hashes; NIST 800‑63B password rules with a live checklist. |
| 2 | 10 teams in MongoDB | `teams` collection, seeded idempotently (`npm run seed`). |
| 3 | Follow / unfollow | `PUT` / `DELETE /api/subscriptions/:teamId`, persisted per user. On unfollow the user chooses to keep or delete that team's past notifications. |
| 4 | Real-time push | WebSocket `/ws`, authenticated by the same session cookie. Toast + chime (with mute). |
| 5 | Saved notifications | Every notification is stored **before** it's pushed. Offline users see them on next login, with a "N updates while you were away" banner. |
| 6 | Read state | Unread by default; `POST /api/notifications/read-all`, plus mark-one-read on click. |
| 7 | Admin + direct DB edits notify | Protected `PATCH /api/admin/teams/:id`. Notifications come from a **MongoDB change stream** on `teams`, so `mongosh`, scripts and Compass edits notify too. |
| 8 | One grouped notification per update | One write = one change event = one notification listing every changed field (old → new). |
| 9 | Live score WebSocket | `/ws/score`: teams, runs/wickets, overs `"15.3"` of 20, batters (runs, balls, on strike), bowler (overs, runs, wickets), this over's balls `["1","4","W","•"]`, the chase. A simulator plays matches into MongoDB. |
| 10 | **Bonus:** field-level subscriptions | "Notify me about" chips on each followed team (e.g. only *Captain*). Changes to other fields don't notify that user. |

Extras: fan-style notification wording ("👑 CSK have a new captain! MS Dhoni takes the armband from Ruturaj Gaikwad."), an admin console (edit teams, follower counts, start/pause/resume the match), and FOUR / SIX / WICKET animations.

---

## Architecture

```mermaid
flowchart LR
  subgraph Writers
    A[Admin console<br/>PATCH /api/admin/teams/:id]
    M[mongosh / scripts / Compass]
    S[Match simulator]
  end

  subgraph MongoDB Atlas - replica set
    T[(teams)]
    N[(notifications)]
    MA[(matches)]
  end

  A --> T
  M --> T
  S --> MA

  T -- change stream<br/>durable resume token --> E[Team change engine<br/>diff → field filter → copy]
  E -- idempotent upsert<br/>one per subscriber --> N
  N -- change stream: inserts --> R[Notification relay]
  R -- /ws --> U[Fans' browsers]
  MA -- change stream --> SC[Score hub] -- /ws/score --> U
```

**One Node process** serves the REST API, both WebSockets and the built React app, so everything is same-origin: session cookies stay first-party and the WebSockets need no CORS.

### Key design decisions

- **Change streams, not "notify in the endpoint".** The admin endpoint only writes to the database. All notifications come from the `teams` change stream, so every writer is treated the same, including ones that bypass the API. The stream's resume token is saved after each event, so changes made while the server is down are still processed when it comes back.
- **Diffing against a snapshot.** Compass saves an edit as a full-document *replace*, which doesn't say which fields changed, and pre-images need admin rights on Atlas. So the engine keeps a `TeamSnapshot` of the last-known values and diffs against it. This also gives each change its old value ("Rishabh Pant → Nicholas Pooran").
- **Persist first, then push, exactly once.** Notifications are upserted on a unique `{userId, eventId}` index. Replaying an event after a crash can't create duplicates or double toasts.
- **Saving and delivering are separate.** The engine saves; a relay on every server instance watches `notifications` inserts and pushes to the users connected to *that* instance. With several instances (or a laptop and the cloud on one database), users get their notification live whichever instance saved it. This is covered by a test.
- **Field-level filtering at fan-out.** A subscription stores `fields: []` (= everything) or a list. Each subscriber gets only the intersection, and nothing at all if it's empty.
- **Friendly copy, stable per event.** The most newsworthy change leads the headline (a captain change beats a points change; a win plus its points is one story). The wording version is picked from a hash of the event id: identical on every device and on replay, varied across events.
- **Live score with optimistic concurrency.** The simulator is a pure function `advance(state, rng)`. It writes with `replaceOne({_id, seq})`, so an admin's pause or restart is never overwritten by a stale tick.

### Security

- Sessions: `httpOnly` + `Secure` + `SameSite=Strict` cookie; JWT algorithm pinned; the user is re-loaded on every request (a deleted user or a changed role takes effect immediately).
- WebSocket handshakes check `Origin` (no cross-site WebSocket hijacking) and the session cookie.
- Login: rate limited (20 / 15 min / IP), timing-safe even for unknown usernames, generic errors. Admin login is a separate endpoint that never reveals whether an account exists.
- Input: Zod validation everywhere; strict schemas reject unknown fields (no mass assignment); 10 kB body limit.
- Headers: Helmet with a strict CSP (self-hosted fonts, no inline scripts), HSTS, `frame-ancestors 'none'`.
- Secrets live only in environment variables; logs redact cookies and passwords.

---

## Tech stack

**Backend:** Node.js, TypeScript, Express 5, Mongoose, MongoDB change streams, `ws`, Zod, JWT, bcrypt, Helmet, pino
**Frontend:** React 19, Vite, Tailwind CSS 4, TanStack Query, React Router
**Shared:** a `shared/` package with Zod schemas and types used by both sides
**Tests:** Vitest, Supertest, mongodb-memory-server (a real in-memory **replica set**, so change streams are tested for real)

```
shared/   Zod schemas, types, notification wording (used by server and web)
server/   Express API, WebSocket hubs, change-stream engine, simulator, tests
web/      React app (login/register, dashboard, admin console)
```

---

## Run it locally

Requirements: **Node 22+** and a MongoDB **replica set**, since change streams need one. A free MongoDB Atlas cluster works.

```bash
npm install
cp server/.env.example server/.env   # then fill in MONGODB_URI, JWT_SECRET, ADMIN_PASSWORD
npm run seed                         # 10 teams + the admin account (safe to re-run)
npm run dev                          # API on :4000, web app on http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | API (watch mode) + Vite dev server |
| `npm test` | All server tests (51) on an in-memory replica set |
| `npm run typecheck` | TypeScript across all three packages |
| `npm run build` / `npm start` | Production build, then one server for API + WebSockets + web app |
| `npm run seed -- --reset` | Restore every team to its baseline values |
| `npm run simulate` | Run the match simulator standalone (with `SIMULATOR=off` on the server) |

The admin console is at **`/admin`**. Admin credentials are not published.

### Try a direct database edit

With the app open and following CSK, run this in `mongosh` (or edit the document in Compass):

```js
db.teams.updateOne({ short: "CSK" }, { $set: { captain: "MS Dhoni", points: 14 } })
```

You get **one** notification listing both changes. If you only follow CSK's *Captain*, you get the captain change alone. If you only follow *Titles*, you get nothing.

---

## API

All endpoints are JSON under `/api`, and errors share one shape: `{ "error": { "code", "message" } }`.

| Method | Path | Auth | |
|---|---|---|---|
| POST | `/auth/register` · `/auth/login` · `/auth/logout` | – | Sets / clears the session cookie |
| POST | `/auth/admin/login` | – | Admin-only login |
| GET | `/auth/me` · `/auth/session` | user · – | Current user (`/session` returns `user: null` when logged out) |
| GET | `/teams` | user | All 10 teams |
| GET | `/subscriptions` | user | My followed teams + field filters |
| PUT | `/subscriptions/:teamId` | user | Follow / change fields: `{ "fields": ["captain"] }` (`[]` = everything) |
| DELETE | `/subscriptions/:teamId?removeNotifications=true` | user | Unfollow |
| GET | `/notifications?limit&before` | user | Newest first, cursor-paginated, with unread count |
| POST | `/notifications/read-all` · `/notifications/:id/read` | user | Mark read |
| GET | `/match` | – | Current match snapshot |
| GET · PATCH | `/admin/teams` · `/admin/teams/:id` | admin | Teams with follower counts · update fields |
| POST · PATCH | `/admin/match/start · pause · resume` · `/admin/match/settings` | admin | Control the simulator |

**WebSockets**

- `/ws` (session cookie): `hello` (unread count, missed while away), `notification`, `team` (live team data).
- `/ws/score` (public): `score` with the full match snapshot on connect and on every ball.

---

## Deployment

Deployed on **Render** from [`render.yaml`](render.yaml): a single free web service built with `npm ci --include=dev && npm run build` and started with `npm start`, with a health check on `/api/health`. `MONGODB_URI` is entered in the Render dashboard and `JWT_SECRET` is generated by Render. Atlas allows Render's dynamic outbound IPs. An uptime monitor pings the health check so the free instance stays awake.

## Possible next steps

- A dark theme.
- Web Push notifications for users without the tab open.
- Per-user notification retention (TTL index) and a notification preferences page.
