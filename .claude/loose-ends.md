# Loose ends — DoddGames

Open items distilled from prior sessions. Problems above features. Update or
delete entries as they get addressed.

## Problems (highest urgency)

### P1. Game-key allowlist drift between Python and JS
Adding a brain game touches `server.py:VALID_GAME_KEYS`, `js/app.js:GAMES`,
five spots in `js/scores.js`, and one in `js/profile.js`. If the Python
allowlist is missed, `POST /api/scores` returns 400 at runtime instead of
saving. Five game-add PRs have relied on manual upkeep.
**Mitigation:** extract a shared JSON manifest both languages read, or add a
CI test that diffs `keys(GAMES)` against `VALID_GAME_KEYS`.

### P2. `/api/scores` POST has no size or per-user rate limit
The auth rate-limiter (`_auth_attempts`) covers `/api/auth/*` only. An
authenticated user can post arbitrarily large `data` JSON blobs.
**Mitigation:** body-size cap (e.g., 4KB per score) + a lightweight per-user
rate window on the score routes.

### P3. Single-worker assumption
`Dockerfile` pins `--workers 1` because `active_games` (Rummy session map)
and `_auth_attempts` (rate limiter) live in process memory. Scaling workers
fragments both. The constraint is not documented.
**Mitigation:** add a comment in `Dockerfile` plus an architectural note in
`CLAUDE.md`. Migrate to Redis if multi-worker becomes needed.

### P4. No `Content-Security-Policy` header
User content is rendered as plain text today so the active XSS surface is
small, but defense-in-depth is missing.
**Mitigation:** add a default-src 'self' CSP header in `server.py:after_request`.

### P5. VERSION computation duplicated
`server.py` and `rummy5000/app.py` both compute
`RAILWAY_GIT_COMMIT_SHA → GIT_COMMIT → timestamp`. Drift risk if either
changes.
**Mitigation:** factor into a shared module both import.

## Confirmed deferrals

### D1. stop-slop skill missing its `references/*.md`
`/root/.claude/skills/stop-slop/SKILL.md` points at `references/phrases.md`,
`structures.md`, `examples.md`. Only the top-level file was uploaded.

### D2. Tetris piece sprite colors still slop palette
`js/games/tetris.js:COLORS` includes `#00d4ff` (cyan) and `#7b2ff7` (purple)
from the pre-deslop palette. Deferred during the deslop PR as "game art, not
chrome."

### D3. Reversi stable-disc detector is corner-anchored only
`countStableDiscs` in `reversi/app.js` catches corner-anchored runs. The
full propagating algorithm would also flag line-sandwich stability (a row
or column where all same-color discs are bracketed by same-color anchors).

### D4. JS test coverage gaps in the chrome modules
Game engines are covered. `js/app.js` controller flow, `js/users.js`, and
`js/audio.js` have no unit tests. Flagged as out of scope in PR #30.

## Future / approved, never started

- **F1.** PWA service worker for offline play (manifest exists; worker does not).
- **F2.** Mobile UX audit (touch controls, small-screen sizing).
- **F3.** Accessibility audit (keyboard nav, ARIA, screen-reader announcements). Partial labels present.
- **F4.** Profile interpretation depth (per-domain trend lines, per-game sparklines on the profile screen, pattern explainer block).
- **F5.** Reversi UI: move-quality heat-map, animation polish.
- **F6.** Account-delete endpoint (GDPR right-to-erasure) and password-reset flow.
- **F7.** `CONTRIBUTING.md` / onboarding docs.
- **F8.** Internationalization (English only today).
- **F9.** CSV export per-game alongside the existing JSON export.
- **F10.** Per-game tuning: Hidden Figures adaptive difficulty, N-Back upper level cap, Reversi tournament harness in a slow-tests lane if desired.
- **F11.** Production monitoring / error tracking (Sentry-style). `/health` exists; no error pipeline.
