# Test checklist

- [ ] Registration validates nickname/email/password and rejects duplicate username or email.
- [ ] Login errors do not reveal whether an email exists; logout revokes the cookie session.
- [ ] Mutating requests reject a foreign Origin; protected endpoints reject guests.
- [ ] Profile edits cannot change rating, stats or adult-confirmation flags.
- [ ] Search returns at most 20 public profiles and does not return email.
- [ ] A user cannot invite self; active duplicate invitation and expired invitation are rejected.
- [ ] Only the recipient can accept/decline. Only the two participants can read or join a room.
- [ ] Camera permission failures are explained. Mute/camera controls work. WebRTC is tested across two devices/networks with STUN/TURN.
- [ ] AI is blocked until both adults and both consents are present. Three frame limit and payload size are enforced.
- [ ] External AI failure returns `NO_RATING`; ratings stay unchanged. Difference <=2 is a draw.
- [ ] Elo result is persisted once, including on repeat calls. Cancelled/failed matches don't change rating.
- [ ] Leaderboard sort is rating DESC, wins DESC, createdAt ASC. Top ten use 3D GLB or fallback avatars.
- [ ] Confirm there is no server-side video recording or persisted frame storage.
