# Browser end-to-end checks

Real-browser checks (Playwright driving the installed Google Chrome). Each
script prints one line per check; a check that fails says what it saw.

They create their own test centres (`…@example.test`). **Dev and tests share
the production database**, so after every run:

```
node --env-file=.env.local server/cleanup-test.mjs   # from apps/demo-web
```

Centre sign-up is rate-limited (5 per IP per 15 min): clean up between runs.

| Script | Needs | What it proves |
|---|---|---|
| `clinic.mjs <outDir> [baseUrl]` | dev servers or prod | The whole clinic loop: physio creates centre, patient, schedule, QR + code; patient signs in by QR, consents, does a session (simulated), it is sent; physio reviews; patient sees the feedback; a second phone signs in with the code. Screenshots in `outDir`. |
| `team.mjs <outDir> [baseUrl]` | dev servers or prod | Recovery key screen, colleague with forced password change and no owner rights, export, erasure, password recovery. |
| `a11y.mjs [light\|dark] [fr\|ar\|en]` | dev servers | axe-core WCAG 2.1 AA audit of 17 screens (patient + dashboard). Expected: 0 violations. |
| `csp.mjs [baseUrl]` | `vite preview` (port 4173) or prod | Security headers present; pose engine runs under the Content-Security-Policy; no violations; video upload host reachable. |
| `privacy-hosts.mjs [baseUrl]` | any | The patient app and camera contact no third-party origin. |
| `offline.mjs [baseUrl]` | `vite preview` or prod | Service worker installs; after one session the app opens and starts the pose engine offline. |
| `voice.mjs [baseUrl] [ar\|fr\|en]` | any | A session speaks recorded clips only (no browser speech) and loads only its language. |
| `video.mjs [baseUrl] [apiUrl]` | dev servers only | Consented video goes to private storage; the physio's signed link works; the unsigned URL is refused. |

Dev servers: `npm run dev:api -w @kine/demo-web` (port 8787) and
`npm run dev:web` (port 5173). Production preview with production headers:
`npx vite build && npx vite preview --port 4173` (in apps/demo-web).
Camera scripts use Chrome's fake camera (no person, so no reps): they test
that the pose engine starts, not counting accuracy — that is covered by the
unit tests and, ultimately, by a real person in front of a real phone.
