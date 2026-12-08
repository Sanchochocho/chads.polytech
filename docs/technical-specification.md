# Mogg Battle — implementation notes

The implementation follows the supplied requirements: a two-user private video battle, optional adult-only AI evaluation with explicit dual consent, profiles, invites, Elo, global leaderboard and top-ten 3D models. Out of scope: chats, comments, spectators, tournaments, payments, moderator/admin UI and video recording.

State flow: `PENDING -> ACCEPTED -> WAITING -> ACTIVE -> EVALUATING -> COMPLETED`; rejected, expired, cancelled and failed states are terminal. Invitation expiry is configurable (default 120 seconds); reconnect/cancel grace window is 60 seconds. Rating starts at 1000, uses K=32 and changes only for a validated AI result.

Use this document together with `architecture.md`, `database.md`, `api.md`, `testing.md`, and `decisions.md` as the living project specification.
