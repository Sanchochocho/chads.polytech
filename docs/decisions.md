# Architecture decisions

- **Modular monolith:** Express REST API, Socket.IO and business modules run in one Node.js process for an MVP maintained by two developers.
- **PostgreSQL + Prisma:** relational constraints and transactions protect unique accounts and one-time rating updates.
- **Cookie sessions:** opaque high-entropy token, HttpOnly SameSite cookie, SHA-256 token hash stored in PostgreSQL, server-side expiry and revocation. Mutating REST requests check the Origin allowlist.
- **WebRTC peer-to-peer:** the server only relays SDP/ICE signaling; it never forwards or records the media stream.
- **Voluntary AI:** disabled by default and gated by adult confirmation plus both participants' consent. Temporary frames are held in memory only and removed after evaluation or failure.
- **Rating:** standard Elo with initial rating 1000 and K=32. `NO_RATING`, cancellation and provider failure never alter rating.
- **3D leaderboard:** Three.js loads a GLB when supplied and falls back to a locally rendered procedural 3D avatar.
- **Single-instance MVP:** transient WebRTC presence and submitted frames are in-memory. Horizontal scaling requires an explicit coordination design before deployment.
