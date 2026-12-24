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
    FEED["BBL 2026-27 live feed<br/>(planned)"]
  end

  subgraph APP["One Node.js process on Render"]
    REST["REST API<br/>/api"]
    SRC["Score source<br/>simulator today<br/>BBL ingester next"]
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
    MATCH[(matches)]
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

Read it left to right: who writes → the database → the server's watchers → the sockets → the browser. The browser appears on both ends because it both sends requests and receives live updates. Dotted arrows are **MongoDB change streams**: the database pushes every change to the server, no polling. The BBL feed is planned (see [section 4](#4-live-score)).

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

**Today:** the simulator owns the `matches` document.

```mermaid
flowchart LR
  ADM["Admin console"] -- "start / pause / resume" --> API["REST API"]
  API --> MATCH[(matches<br/>_id: live)]
  SIM["Simulator<br/>advance(state, rng)"] -- "replaceOne({_id, seq})<br/>every 3.5 s" --> MATCH
  MATCH -. "change stream" .-> SS["Score stream"]
  SS --> WSS["/ws/score"]
  WSS --> FANS["Every viewer<br/>snapshot on connect, then updates"]
```

- **Optimistic concurrency:** each write is `replaceOne({ _id: "live", seq })`. If the admin paused the match since the simulator last read it, `seq` has moved on, the write matches nothing, and the stale ball is dropped.
- **Not durable on purpose:** a score only needs its latest state, and a new viewer gets a full snapshot on connect, so no resume token is kept.

**Phase 2 (planned):** real **Big Bash League 2026‑27** matches replace the simulator. The rest of the pipeline stays as it is: anything that writes the scorecard into `matches` is a valid source.

```mermaid
flowchart LR
  FEED["Live cricket data feed<br/>(provider to be chosen)"] -. "poll" .-> ING["BBL ingester<br/>normalise to our match shape"]
  ING -- "write only when the score changed" --> MATCH[(matches)]
  SIM["Simulator<br/>fallback when no match is live"] -.-> MATCH
  MATCH -. "change stream" .-> SS["Score stream"] --> WSS["/ws/score"] --> FANS["Viewers"]
```

The design work is in the ingester: mapping the provider's data to our scorecard shape, respecting its rate limits, and showing a sensible state between matches.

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
| `matches` | One live match document, `_id: "live"`, with a `seq` counter | Optimistic concurrency |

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
