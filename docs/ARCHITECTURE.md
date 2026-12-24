# Architecture

How IPL Live works, from a database write to a toast on a fan's screen.

- [1. System overview](#1-system-overview)
- [2. A team change, step by step](#2-a-team-change-step-by-step)
- [3. Coming back after being away](#3-coming-back-after-being-away)
- [4. Live score](#4-live-score)
- [5. Data model](#5-data-model)
- [6. Reliability: what happens when things go wrong](#6-reliability-what-happens-when-things-go-wrong)
- [7. Security boundaries](#7-security-boundaries)
- [8. Trade-offs and what I would change at scale](#8-trade-offs-and-what-i-would-change-at-scale)

---

## 1. System overview

```mermaid
flowchart LR
  subgraph IN["Who writes"]
    BR["Browser<br/>fan dashboard + admin console"]
    DBT["mongosh · scripts · Compass"]
    FEED["Sportmonks API<br/>BBL 2026-27 live scores"]
  end

  subgraph APP["One Node.js process on Render"]
    REST["REST API<br/>/api"]
    SRC["BBL poller<br/>(simulator in dev)"]
    ENG["Team change engine"]
    REL["Notification relay"]
    SS["Score stream"]
    WS["/ws<br/>cookie + Origin check"]
    WSS["/ws/score<br/>public, read-only"]
  end

  subgraph DB["MongoDB Atlas · replica set"]
    ACC[("users<br/>subscriptions")]
    TEAMS[(teams)]
    STATE[("teamsnapshots<br/>streamcheckpoints")]
    NOTIF[(notifications)]
    MATCH[("bbl_matches<br/>(matches in dev)")]
  end

  OUT["Browser<br/>toast · badge · live scorecard"]

  BR -- "login, follow, read,<br/>admin edits" --> REST
  REST --> ACC
  REST --> TEAMS
  DBT -- "direct edits" --> TEAMS
  FEED -. "poll" .-> SRC
  SRC --> MATCH

  TEAMS -. "change stream" .-> ENG
  ACC -- "followers + field filters" --> ENG
  STATE <-- "diff · resume token" --> ENG
  ENG -- "one per follower" --> NOTIF
  NOTIF -. "change stream" .-> REL
  REL --> WS
  ENG -- "fresh team data" --> WS
  MATCH -. "change stream" .-> SS
  SS --> WSS
  WS --> OUT
  WSS --> OUT
```

Read it left to right: who writes → the database → the server's watchers → the sockets → the browser. The browser appears on both ends because it both sends requests and receives live updates. Dotted arrows are **MongoDB change streams**: the database pushes every change to the server, no polling. The live score comes from real BBL matches (see [section 4](#4-live-score)).

**One process does everything**: REST API, both WebSockets, the background watchers, the simulator and the built React app. The browser talks to a single origin, so the session cookie is first-party and the WebSockets need no CORS.

The core idea is that **writers never notify anyone**. The admin endpoint, a script, `mongosh` and Compass all just write to `teams`. Notifications come from watching the database, so every writer is treated the same, including ones that bypass the API.

| Part | File | Job |
|---|---|---|
| REST API | `server/src/app.ts`, `routes/` | Auth, teams, follow/unfollow, notification list, mark read, admin edits |
| Notifications socket | `realtime/hub.ts` | Authenticated `/ws`; tracks each user's open tabs; sends `hello`, notifications and team refreshes |
| Team change engine | `realtime/team-change-engine.ts` | Turns one change on `teams` into one notification per eligible follower |
| Notification relay | `realtime/notification-relay.ts` | Watches new notifications and pushes them to users connected to *this* instance |
| Change stream runner | `realtime/change-stream.ts` | Shared: opens a stream, saves resume tokens, reconnects with backoff |
| Score stream + socket | `realtime/score-stream.ts`, `score-hub.ts` | Watches `matches`, broadcasts the scorecard on `/ws/score` |
| Simulator | `simulator/` | Plays T20 matches ball by ball into `matches` |
| Shared package | `shared/` | Zod schemas, types and notification wording used by server and web |

---

## 2. A team change, step by step

Someone runs `db.teams.updateOne({ short: "CSK" }, { $set: { captain: "MS Dhoni", points: 14 } })`.

```mermaid
sequenceDiagram
  autonumber
  participant W as Writer<br/>(admin / mongosh / Compass)
  participant T as teams
  participant E as Team change engine
  participant DB as snapshots · subscriptions
  participant N as notifications
  participant R as Notification relay
  participant B as Fan's browser

  W->>T: update captain + points (one write)
  T-->>E: ONE change event, both fields
  E->>DB: read last-known values
  Note over E: diff → captain: Ruturaj → Dhoni<br/>points: 12 → 14
  E-->>B: fresh team data (every open dashboard)
  E->>DB: read CSK's followers and their field filters
  Note over E: per follower: changed ∩ subscribed<br/>"Everything" → both · "Captain only" → captain · "Titles only" → skip
  E->>N: upsert one notification per follower<br/>key {userId, eventId}
  E->>DB: save new snapshot
  Note over E: then save the resume token
  N-->>R: insert events
  R->>B: push over /ws → toast + chime + unread badge
```

Things worth pointing out:

1. **Grouping is free.** One write is one change event, and one event becomes at most one notification per follower. Requirement 8 needs no extra logic.
2. **Why a snapshot?** Compass saves an edit as a full-document *replace*, which doesn't say which fields changed, and Atlas pre-images need admin rights. Keeping the last-known values lets the engine diff any kind of write, and gives the old value for "Ruturaj → Dhoni".
3. **Save first, push second.** A notification exists in the database before anyone is told about it. An offline user loses nothing.
4. **The engine never talks to sockets for notifications.** It saves, and the relay delivers. With two servers on one database, a user connected to server B still gets a notification that server A saved. (I found this bug in a production smoke test, and there is now a test for it.)
5. **Wording is decided once per field filter**, seeded by the event id. Every follower sees the same line, and a replay writes identical text.

---

## 3. Coming back after being away

```mermaid
sequenceDiagram
  autonumber
  participant B as Fan's browser
  participant H as /ws hub
  participant U as users
  participant N as notifications

  Note over B,H: Fan closes their last tab
  H->>U: lastActiveAt = now
  Note over N: changes keep arriving, saved as unread
  B->>H: logs in, opens /ws (session cookie)
  H->>H: check cookie + Origin
  H->>N: count unread since lastActiveAt
  H-->>B: hello { unreadCount, missedWhileAway }
  Note over B: "3 updates while you were away" banner
  B->>N: GET /api/notifications (paged)
```

---

## 4. Live score

The score source is chosen at startup with `SCORE_SOURCE`: **`bbl`** (real Big Bash League matches, the default when a Sportmonks token is set) or **`simulator`** (simulated IPL matches, for local development and tests). Either way, **the source only writes to MongoDB**: a change stream turns every write into a fresh scoreboard for `/ws/score`, so the browser code doesn't care where the score comes from.

### Real matches: the BBL poller

```mermaid
flowchart LR
  SM["Sportmonks Cricket API<br/>free plan: 180 calls / hour"] -. "poll" .-> P["BBL poller<br/>(one instance holds the lease)"]
  P -- "validate (Zod) → normalise<br/>write only if the scorecard changed" --> BM[(bbl_matches<br/>one doc per fixture)]
  P -- "health" --> FS[(feedstatuses)]
  P -- "lease" --> L[(leases)]
  BM -. "change stream" .-> SS["Score stream<br/>rebuild the board"]
  SS --> WSS["/ws/score"] --> FANS["Every viewer<br/>snapshot on connect, then updates"]
  FS --> ADM["Admin console<br/>feed health"]
```

How it spends its 180 calls an hour:

| When | Calls |
|---|---|
| Every 30 minutes | `GET /fixtures` for BBL, 3 days back to 10 days ahead: the schedule, plus results |
| From 15 minutes before a start until the match ends | `GET /livescores` every 25 s (~144 / hour). One call covers **every** live match, so a double-header costs the same |
| A due match missing from `/livescores` (just finished, or start delayed) | `GET /fixtures/{id}`, at most every 2 minutes |
| Nothing due | Nothing: it sleeps until shortly before the next start |

Points worth knowing:

1. **Validate, then normalise.** The provider's payload is parsed with Zod (`bbl/sportmonks.ts`); a pure function (`bbl/normalize.ts`) turns it into the same scorecard shape the simulator produces. Overs come from legal balls only (a wide shares the next ball's number), a DLS-revised target and overs come from `rpc_target` / `rpc_overs`, and the result text is the provider's note.
2. **Who's on strike** isn't in the data, so it's derived from the last ball: the batters swap ends after an odd number of runs and again at the end of an over. Checked against all 200 balls of a real match: 200/200 correct.
3. **Write only on change.** Each scorecard is fingerprinted (SHA-1); an unchanged poll writes nothing, so viewers aren't woken for nothing.
4. **One poller, many servers.** A lease document in MongoDB (`leases`, renewed every step, expires after 2 minutes) makes sure only one instance polls. If it dies, another takes over. A laptop and the cloud sharing one database don't double the calls.
5. **Rate limits.** The remaining budget is read from the `x-ratelimit-*` headers and shown in the admin console. Below 15 calls left it slows to one call every 2 minutes; on HTTP 429 it waits 5 minutes.
6. **Its own collection.** BBL fixtures live in `bbl_matches`, separate from the simulator's `matches`, so servers running different sources on one database never mix them up.

### What the scoreboard shows

A pure function (`realtime/score-board.ts`) picks it from the stored fixtures:

- every match in play, earliest first (tabs on a double-header day);
- plus a match that finished within the last hour, so fans see how it ended;
- with nothing in play, the latest result;
- and the next fixture, with a countdown.

### Development: the simulator

```mermaid
flowchart LR
  ADM["Admin console"] -- "start / pause / resume" --> API["REST API"]
  API --> MATCH[(matches<br/>_id: live)]
  SIM["Simulator<br/>advance(state, rng)"] -- "replaceOne({_id, seq})<br/>every 3.5 s" --> MATCH
  MATCH -. "change stream" .-> SS["Score stream"]
  SS --> WSS["/ws/score"]
```

- **Optimistic concurrency:** each write is `replaceOne({ _id: "live", seq })`. If the admin paused the match since the simulator last read it, `seq` has moved on, the write matches nothing, and the stale ball is dropped.
- **Admin match controls** only exist in simulator mode; with real data the admin console shows the feed's health instead.

Both streams are **not durable on purpose**: a score only needs its latest state, and a new viewer gets a full snapshot on connect, so no resume token is kept.

---

## 5. Data model

| Collection | Holds | Key indexes / notes |
|---|---|---|
| `users` | Username (display casing + lowercase key), bcrypt hash, role, `lastActiveAt` | Unique `usernameKey` |
| `teams` | The 10 IPL teams: name, short, captain, headCoach, homeGround, titles, wins, losses, points | Watched by the engine |
| `subscriptions` | `{ userId, teamId, fields: [] }`, empty = everything | Unique `{userId, teamId}` |
| `notifications` | Per follower: team, list of changes (field, old → new), headline, message, `read` | Unique `{userId, eventId}` = idempotency; paged by `createdAt` |
| `teamsnapshots` | Last-known values per team | Engine-private; makes `replace` events diffable |
| `streamcheckpoints` | Last processed resume token per stream | Lets the engine catch up after downtime |
| `bbl_matches` | One document per BBL fixture: phase (scheduled / live / finished), the scorecard, its fingerprint, the upcoming-fixture summary | Written only by the poller holding the lease |
| `leases` | Which instance runs a singleton job (the BBL poller) and until when | Expires on its own if the holder dies |
| `feedstatuses` | Last poll, last error, rate-limit budget | Shown in the admin console |
| `matches` | The simulator's match, `_id: "live"`, with a `seq` counter (dev) | Optimistic concurrency |

---

## 6. Reliability: what happens when things go wrong

| Situation | What happens |
|---|---|
| Server is down while someone edits a team in Compass | On restart the engine resumes from the saved token and processes the missed edit. |
| Server crashes after saving notifications but before saving the token | The event is replayed. Upserts on `{userId, eventId}` match the existing rows, so there are no duplicates and no double toasts. |
| Resume token is too old (the oplog rolled over) | The stream catches `ChangeStreamHistoryLost`, drops the token and restarts from now. That gap is logged. |
| Atlas connection drops | The stream reconnects with exponential backoff. |
| Browser loses its connection | The client reconnects with backoff and jitter (and immediately when the tab becomes visible or the network comes back), then refetches. |
| Two server instances on one database | Each relay delivers to its own sockets, so every user gets the notification once. |
| Admin pauses while the simulator is mid-tick | The tick's `seq` is stale, so its write is dropped. |
| Sportmonks is down, slow or returns something unexpected | 10 s timeout; Zod rejects bad payloads; the poller records the error (admin console) and retries in a minute. The last good scorecard stays on screen. |
| Rate limit reached (HTTP 429) | Waits 5 minutes, then carries on. |
| The polling instance dies | Its lease expires within 2 minutes and another instance takes over. |

In short: **events are processed at least once, and writes are idempotent**, so the result is effectively exactly once.

---

## 7. Security boundaries

```mermaid
flowchart LR
  B["Browser"] -- "httpOnly · Secure · SameSite=Strict cookie" --> API["REST API"]
  B -- "same cookie + Origin check" --> WS["/ws (private)"]
  B -- "no auth, read-only, 1000-client cap" --> WSS["/ws/score (public)"]
  API -- "requireAuth: user re-loaded every request" --> U["User routes"]
  API -- "requireAdmin" --> A["Admin routes"]
```

- **Sessions:** JWT (algorithm pinned) in an httpOnly cookie. JavaScript can't read it, and SameSite=Strict blocks cross-site requests.
- **`/ws` checks `Origin`** so another site can't open a socket with the user's cookie (cross-site WebSocket hijacking).
- **`/ws/score` is public on purpose:** no cookie means nothing to hijack, and it only broadcasts public data.
- **Input:** Zod on every body; strict admin schema (no mass assignment); 10 kB limit; login rate limited and timing-safe.
- **Headers:** Helmet with a strict CSP, HSTS, `frame-ancestors 'none'`.

---

## 8. Trade-offs and what I would change at scale

| Today | Why | At larger scale |
|---|---|---|
| One process for everything | Same origin, one deploy, free tier | Split the web/API tier from one dedicated watcher, so streams aren't opened once per instance |
| Engine runs on every instance | Simple; idempotent writes make duplicate processing harmless | Leader election (a lease document) so only one instance fans out |
| Fan-out reads all followers of a team at once | 10 teams, few users | Batch the cursor; push through a queue for very large follower counts |
| Relay watches `notifications` | No extra infrastructure | Redis pub/sub or a message broker between instances |
| Render free tier | Cost | Paid always-on instance (no cold start) |
| Polling a REST API every 25 s | The free plan has no push feed | A provider with webhooks or a streaming feed; the rest of the pipeline wouldn't change |
