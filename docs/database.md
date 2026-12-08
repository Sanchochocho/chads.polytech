# Database model

- `User`: identity, Argon2id password hash, profile fields, rating and cached statistics.
- `Session`: hashed opaque cookie token and expiry; logout revokes it.
- `Battle`: two participants, state machine, invitation expiry, AI consent flags, result metadata.
- `AiEvaluation`: score/neutral notes/provider metadata only; never frames. Unique `(battleId, userId)`.
- `RatingEvent`: before/after/delta. Unique `(battleId, userId)` prevents repeated Elo awards.

The final match transaction verifies state and both valid evaluations, records the outcome, updates both user ratings and stats, creates two rating events, and marks the battle complete. Unique indexes make completion idempotent.
