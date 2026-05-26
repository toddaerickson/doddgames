#!/bin/bash
# DoddGames SessionStart hook.
#
# Two jobs:
#   1. Install Python + Node deps so pytest, ruff, vitest, and the Playwright
#      E2E job all work in a fresh Claude Code on the web container.
#   2. Surface .claude/loose-ends.md as additional session context so each
#      session opens already aware of the running backlog.
#
# Skipped outside remote sessions so local dev environments aren't disturbed.

set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
    exit 0
fi

cd "$CLAUDE_PROJECT_DIR"

# ── Python deps ──────────────────────────────────────────
# Flask + gunicorn power the server under test; pytest + ruff power CI.
# `pip install` is idempotent.
pip install --quiet \
    -r rummy5000/requirements.txt \
    pytest \
    ruff

# ── Node deps ────────────────────────────────────────────
# vitest + jsdom + @playwright/test live in package.json devDependencies.
npm install --no-audit --no-fund --silent

# ── Playwright browser ───────────────────────────────────
# Chromium only — Firefox/WebKit are not exercised by tests/e2e.
npx playwright install --with-deps chromium >/dev/null

# ── Inject the running backlog into session context ──────
# SessionStart hooks can emit a JSON envelope with `additionalContext` and
# the harness prepends it to the model's first turn. Safely JSON-encode the
# markdown body via Python so newlines / quotes don't break the payload.
if [ -f .claude/loose-ends.md ]; then
    python3 - <<'PY'
import json
import pathlib
body = pathlib.Path('.claude/loose-ends.md').read_text()
print(json.dumps({
    "hookSpecificOutput": {
        "hookEventName": "SessionStart",
        "additionalContext": body,
    }
}))
PY
fi
