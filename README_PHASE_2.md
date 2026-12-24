# IPL Live: Phase 2

> **Branch:** `ipl-live-phase-2` · **Tracking issue:** [#1](https://github.com/Souvik2411/souvik-ipl-live/issues/1)
> The submitted take-home lives on [`main`](https://github.com/Souvik2411/souvik-ipl-live/tree/main) and is unchanged. This file records how the project moves on from there.

Phase 1 delivered every requirement of the brief and is live at https://souvik-ipl-live.onrender.com. Phase 2 has two goals:

**Phase 2 preview:** https://souvik-ipl-live-phase2.onrender.com (live Big Bash League scores)
<sub>A separate Render service built from this branch, on the free tier and not kept awake: the first load can take about a minute. It may be offline outside demos.</sub>

| # | Goal | Status |
|---|---|---|
| 1 | Understand and improve the architecture diagram | ✅ Done, see below and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| 2 | Replace the match simulator with real live matches from the **Big Bash League 2026‑27** | ✅ Built; first live test on the 26 Dec double-header |

---

## Progress log

| Date | Change |
|---|---|
| 2026‑12‑18 – 20 | **Phase 1** built, tested (51 tests), deployed and submitted from `main`. |
| 2026‑12‑24 | Phase 2 started on its own branch; `main` stays as submitted, `master` is a backup copy. |
| 2026‑12‑24 | Architecture diagram reworked into an overview plus step-by-step flows; full write-up in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). |
| 2026‑12‑24 | Phase 2 preview deployed as a second Render service from this branch; the submitted site is unchanged. |
| 2026‑12‑24 | **Live BBL scores**: a poller for the Sportmonks Cricket API replaces the simulator in production (the simulator stays for development). Tabs for double-headers, latest result + next-match countdown, feed health in the admin console. 67 tests. |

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

The overview now shows every part and collection. The step-by-step flows (a team change, coming back after being away, the live score, security) are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The live score now comes from real Big Bash League matches (goal 2).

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
  FEED -. "poll every 25 s<br/>while a match is on" .-> SRC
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

Read it left to right: who writes → the database → the server's watchers → the sockets → the browser. The browser appears on both ends because it both sends requests and receives live updates. Dotted arrows are MongoDB change streams (and the provider poll).

**What changed, and what didn't:** the notification side is exactly as in Phase 1. On the score side only the *source* changed: the change stream, `/ws/score` and the scorecard work the same whether the data comes from the simulator or from real matches.

---

## Live Big Bash League scores

The dashboard's scorecard now follows **real BBL 2026‑27 matches**, ball by ball, from the [Sportmonks Cricket API](https://www.sportmonks.com/cricket-api/) (its free plan includes the BBL).

| Decision | Choice |
|---|---|
| Data provider | Sportmonks free plan: 180 calls an hour, ball-by-ball included |
| Nothing in play | The latest result, plus the next match with a countdown |
| Double-header days | Tabs on the scorecard, one per match |
| IPL teams, follows and notifications | Unchanged: only the scorecard became BBL |
| The simulator | Kept for development and tests (`SCORE_SOURCE=simulator`); its admin controls only appear in that mode |
| Admin console with real data | A read-only **feed health** panel: last poll, last error, API calls left this hour, matches being tracked |

**How it works** (details in [docs/ARCHITECTURE.md § 4](docs/ARCHITECTURE.md#4-live-score)):

- A poller refreshes the BBL schedule every 30 minutes and polls `/livescores` every 25 s from 15 minutes before a start until the match ends. One call covers every live match, and nothing is called between matches.
- Responses are validated with Zod, then mapped by a pure function to the same scorecard shape the simulator produced: overs from legal balls only, DLS-revised targets, the provider's result text. Who's on strike is worked out from the last ball (checked against 200 real balls: all correct).
- A scorecard is written to MongoDB only when it changed; the existing change stream then pushes the new board to every viewer.
- A lease in MongoDB makes sure only one server instance polls, so a laptop and the cloud sharing a database don't double the API calls.

**Configuration** (`server/.env`):

```bash
SPORTMONKS_API_TOKEN=...      # free token from https://my.sportmonks.com (never committed)
# SCORE_SOURCE=bbl            # default when a token is set; "simulator" otherwise
# BBL_POLL_SECONDS=25
```

For setup, the API, tests and the original requirements table, see the main [README](README.md).
