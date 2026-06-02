# agents.md

## Project Purpose

AI Batch API Runner is a local-first browser utility for executing CSV/JSON rows as HTTP/API batch jobs with safety controls. It exists because the previous day23 planner estimated batch risk but did not perform the actual user job.

## File Map

- `src/main.ts`: application state, CSV/JSON import, template renderer, scheduler, mock/real execution, export, and three.js topology.
- `src/style.css`: industrial desktop-utility visual system and responsive layout.
- `vite.config.ts`: GitHub Pages base path.
- `.github/workflows/pages.yml`: Pages deployment workflow.
- `docs/BEGINNER-GUIDE.md`: bilingual beginner instructions.
- `docs/screenshot.png` and `docs/demo.gif`: generated preview assets.

## Guardrails

- Do not turn this into a passive planner. The core value is executing and exporting batch results.
- Keep Dry Run visible and safe by default.
- Do not claim CORS bypass. Browser fetch is limited by browser security policy.
- Secrets must stay local. Do not add cloud sync or analytics.
- Avoid generic card-wall UI. The layout should remain a compact workbench: queue, composer, inspector.
- If adding new execution modes, test one realistic end-to-end batch before publishing.

## Frontend Design Pass

- Audience: developers, ops users, AI tool builders, and non-expert operators who need to run small-to-medium API batches safely.
- Aesthetic direction: industrial desktop control bench, warm paper surface, black utility controls, amber status lighting.
- Typography: serif display title plus compact system body and monospace operational labels.
- Color tokens: warm paper, coal, amber, green, red, blue focus.
- Layout strategy: three-pane workbench instead of hero plus repeated cards.
- Motion: restrained hover lift and continuously rotating status topology.
- Accessibility: visible focus states, semantic sections, labels for inputs, high contrast operational colors.

## Next-Step Ideas

- Add a service-worker backed offline demo fixture.
- Add a local proxy companion for APIs without CORS.
- Add NDJSON streaming import for very large task files.
- Add encrypted local secret slots.
- Add collection presets compatible with Bruno or Postman exports.
