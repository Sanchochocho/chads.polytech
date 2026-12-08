# REST API (`/api/v1`)

All responses are JSON; timestamps are UTC ISO 8601. Errors have `{ error: { code, message, details? } }` shape.

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/auth/register` | public | Create account and session |
| POST | `/auth/login` | public | Create session |
| POST | `/auth/logout` | session | Revoke session |
| GET | `/auth/me` | session | Current user |
| POST | `/users/me/adult-confirmation` | session | Set adult declaration |
| GET | `/users/search?q=` | session | Search up to 20 users |
| GET | `/users/:id` | public profile | Profile and recent stats |
| PATCH | `/users/me` | session | Update username, group, avatar |
| GET | `/users/me/battles` | session | Recent battle history |
| POST | `/battles/invitations` | session | Invite opponent |
| GET | `/battles/invitations/incoming` | session | Incoming invitations |
| GET | `/battles/invitations/outgoing` | session | Outgoing invitations |
| POST | `/battles/:id/accept` | opponent only | Accept invitation |
| POST | `/battles/:id/decline` | opponent only | Decline invitation |
| POST | `/battles/:id/cancel` | participant | Cancel pending/active battle |
| GET | `/battles/:id` | participant | Private battle state |
| POST | `/battles/:id/consent` | participant | Record/withdraw AI consent |
| POST | `/battles/:id/frames` | participant | Submit three temporary JPEG data URLs |
| POST | `/battles/:id/complete` | participant | Request server-side evaluation flow |
| GET | `/leaderboard?limit=50&cursor=` | public | Ranked list |
| GET | `/leaderboard/top10` | public | Top ten including model URLs |

## Socket.IO events

Client: `battle:join`, `battle:ready`, `battle:leave`, `webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate`.

Server: `battle:invitation_received`, `battle:invitation_updated`, `battle:participant_joined`, `battle:participant_left`, `battle:state_changed`, `webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate`, `battle:evaluation_started`, `battle:result`, `leaderboard:updated`.

Every protected REST and realtime event checks authenticated identity and battle membership. Clients never submit a winner, score or rating delta.
