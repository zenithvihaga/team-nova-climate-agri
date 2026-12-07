# Member 3 Workspace — Frontend, Map & PWA (`frontend/`)

Team Nova · AI Kasthiram Buildathon 2026 · Track 2 — Sustainability.
Read this file and `docs/api_contract.md` before writing any frontend code.

## Hard rules
- **Workspace lock:** create/edit files only inside `frontend/`. `ai/`, `backend/`, `data/`, `docs/`, root files and every `.env*` file are read-only. Mock data is copied from `data/` into `src/api/mock/`, never written back.
- **Secrets:** never open, print or commit `.env*`. No keys or tokens in frontend code (`VITE_*` values are public).
- **Git (manual-push batches):** no `git add .` / `git add -A`. Only read-only git commands (`git status --short`, `git branch --show-current`, `git diff --stat -- frontend/`); the human commits and pushes.
- **Mobile-first:** every screen works at 360px wide with no horizontal scroll, then scales to 1280px.
- **Tap targets:** every button, tab, link-button and input is ≥ 48px (`min-h-12`, plus `min-w-12` for short/icon buttons).
- **i18n:** all visible text goes through `t(key)` from `src/i18n/index.js`. Default language `si`. Sinhala/Tamil in proper Unicode script — no Singlish/Tanglish. Same key set in `si.json`, `ta.json`, `en.json`. Only exception: the language names in `LanguageSwitcher`.
- **API:** every backend call goes through `api()` in `src/api/client.js`. No `fetch(` elsewhere, no hard-coded `localhost`. The `{status, data, error}` envelope is unwrapped only in `client.js`; callers get `data` or catch an `ApiError` and show `t(errorKey(err))`.
- **Safe rendering:** never use `dangerouslySetInnerHTML`; render API/AI text as plain React text.
- **Roles:** frontend role checks (`RoleGuard`) are UX routing only; the backend enforces access.
- **Libraries:** only those in `package.json` (React 18, React Router 6, Leaflet 1.9 + react-leaflet 4, Vite 6, Tailwind 3, vite-plugin-pwa). Do not upgrade majors.

## Folder map (`frontend/src`)
```
main.jsx                 StrictMode → BrowserRouter → AuthProvider → App
App.jsx                  routes, RoleGuard, farmer/officer placeholders
index.css                Tailwind layers + base typography
api/client.js            api(), ApiError, errorKey(), mock route table
api/mock/*.json          envelope mocks + ds_divisions.json (DS coordinates)
context/AuthContext.jsx  token, role, ds_id, lang (localStorage nova_*)
i18n/index.js            useT() → t(key, vars); lookup lang → en → key
i18n/{si,ta,en}.json     translations (identical key sets)
components/LanguageSwitcher.jsx
components/RiskMap.jsx   Leaflet map, riskColor(pct), legend
pages/Login.jsx          farmer (phone + PIN) / officer (phone + password)
pages/OfficerClaim.jsx   special-code DS claim
```

## Commands (run inside `frontend/`)
```
npm install
npm run dev        # Vite on :5173, /api proxied to http://localhost:8000
npm run dev:mock   # no backend needed; uses src/api/mock/*.json
npm run build
```

## Environment variables
- `VITE_API_BASE` — backend origin for builds that are not served behind the dev proxy. Empty = same-origin `/api`.
- `VITE_USE_MOCK` — `1` forces mock mode (same as `npm run dev:mock`).

## Risk colours
Green `risk_pct < 40` · Yellow `40–79` · Red `≥ 80` (`riskColor()` in `RiskMap.jsx`).
