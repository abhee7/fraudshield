# FraudShield — frontend

React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Recharts.

```powershell
npm install
npm run dev      # http://localhost:5173 (proxies /api -> http://localhost:8000)
npm run build    # type-check (tsc -b) + production build
npm run lint     # oxlint
```

* Design tokens and UI kit: see `../docs/design-system.md`; dev-only style guide at `/design`.
* API contract: `../docs/architecture.md`.
* Import alias: `@/` → `src/`.
