# KAYIP KIYI — Island survival web

Development version, not a release. Turkish landscape-first first-person mobile survival game. Single distribution file: index.html. Uses Three.js 0.180.0 (MIT) from jsDelivr and CC0 Poly Haven coastal assets from the parent repository at a pinned Git commit, verified by byte count and SHA-256 where Web Crypto is supported. Initial download is approximately 30.5 MiB excluding the engine. HTTPS is recommended; browser cache storage is best-effort, not a guarantee of offline play.

## Build and test
- Node 22: npm install; npm run build; npm test (after npx playwright install chromium).
- Output: dist/index.html. Serve it via HTTPS for full browser capabilities.
- Mobile: left joystick, drag the world to look, gather, craft, eat, sprint.
- Keyboard: WASD, mouse drag, E gather, B craft, F eat, Shift sprint.
- Save: browser localStorage; persistent storage is device/browser dependent.

The old build-assets.py is retained as legacy tooling but is not part of the current distribution build. Runtime tests, mobile performance, and complete game features must be verified before release.
