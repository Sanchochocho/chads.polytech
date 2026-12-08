# Architecture

```mermaid
flowchart TD
  A[Browser A: React + WebRTC] <-->|Peer-to-peer media| B[Browser B: React + WebRTC]
  A -->|HTTPS REST / WSS| API[Node.js + Express + Socket.IO]
  B -->|HTTPS REST / WSS| API
  API --> ORM[Prisma ORM]
  ORM --> DB[(PostgreSQL)]
  API --> ADAPTER[AI Provider Adapter]
  ADAPTER -->|HTTPS: selected still frames only| AI[External multimodal AI]
  A -. ICE .-> STUN[STUN / TURN]
  B -. ICE .-> STUN
```

The frontend owns interface state only. The backend owns session validity, battle state transitions, authorization, AI consent checks, score validation, match outcome, Elo and statistics. PostgreSQL is the durable source of truth. Socket.IO sends invitations and WebRTC signaling, never audio/video itself.

## Main flow
1. Register/login and create a server-side session.
2. Search for an opponent and send a two-minute invitation.
3. The recipient accepts; both users join the private room.
4. Browser permissions create local media streams; Socket.IO exchanges SDP/ICE and WebRTC establishes the media path.
5. AI stays disabled unless both participants independently consent and both confirmed 18+.
6. Each participant submits three snapshots. The backend strips metadata/resizes in memory and calls the provider adapter.
7. The backend validates both scores, resolves win/draw, updates Elo and both stats in one database transaction. Failure returns `NO_RATING` without Elo changes.
```

See `database.md`, `api.md` and `testing.md` for implementation details.
