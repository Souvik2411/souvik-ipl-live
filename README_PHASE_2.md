# IPL Live: Phase 2

> **Branch:** `ipl-live-phase-2` · **Tracking issue:** [#1](https://github.com/Souvik2411/souvik-ipl-live/issues/1)
> The submitted take-home lives on [`main`](https://github.com/Souvik2411/souvik-ipl-live/tree/main) and is unchanged. This file records how the project moves on from there.

Phase 1 delivered every requirement of the brief and is live at https://souvik-ipl-live.onrender.com. Phase 2 has two goals:

| # | Goal | Status |
|---|---|---|
| 1 | Understand and improve the architecture diagram | ✅ Done, see below and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| 2 | Replace the match simulator with real live matches from the **Big Bash League 2026‑27** | 🔜 Next |

---

## Progress log

| Date | Change |
|---|---|
| 2026‑12‑18 – 20 | **Phase 1** built, tested (51 tests), deployed and submitted from `main`. |
| 2026‑12‑24 | Phase 2 started on its own branch; `main` stays as submitted, `master` is a backup copy. |
| 2026‑12‑24 | Architecture diagram reworked into an overview plus step-by-step flows; full write-up in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). |

---

## Architecture, then and now

### Phase 1 diagram (as submitted)

The original diagram from the `main` README, kept as it was:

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

It shows the main idea well: writers only write, and change streams drive everything else. Looking at it again, it leaves out a lot:

| Gap in the Phase 1 diagram | Why it matters |
|---|---|
| `subscriptions`, `teamsnapshots`, `streamcheckpoints` and `users` aren't shown | The engine can't decide who to notify, what changed, or where to resume without them |
| No REST API: login, follow, notification list, mark read | Half of what the browser does is invisible |
| The admin console is drawn as a separate writer | It's a browser page calling our own API |
| The single Render process isn't shown | "One process, same origin" is a key design decision |
| No security boundaries | `/ws` is authenticated by cookie + Origin; `/ws/score` is public on purpose |
| Everything in one picture | Long crossing arrows hide the order of the steps |

### Phase 2 diagram

The overview now shows every part and collection. The step-by-step flows (a team change, coming back after being away, the live score, security) are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The dashed **BBL** part is planned work for goal 2.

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

Read it left to right: who writes → the database → the server's watchers → the sockets → the browser. The browser appears on both ends because it both sends requests and receives live updates. Dotted arrows are MongoDB change streams (and the planned feed poll).

**What hasn't changed:** the system is the same as in Phase 1. Only the picture is more complete. Because the score pipeline reads whatever is in `matches`, swapping the simulator for real BBL data touches only the score source.

---

## Next: live Big Bash League scores

The plan for goal 2 (details to be agreed before building):

- **Ingester:** poll a live cricket data provider for BBL 2026‑27 matches, map the response to our existing scorecard shape, and write to `matches` only when something changed.
- **No changes downstream:** the change stream, `/ws/score` and the scorecard UI stay as they are.
- **Between matches:** show the last result and the next fixture, or fall back to the simulator.
- **Open decisions:** which data provider (free tier, rate limits, licence), and how to handle double-headers.

For setup, the API, tests and the original requirements table, see the main [README](README.md).
