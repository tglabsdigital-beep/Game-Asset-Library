# Freshmart — Market Hikâyem

Single-file Turkish mobile browser supermarket management game. Open `index.html` in a modern browser. Tap Market aç to start each day. Manage orders, stock, prices, manual checkout, staff and upgrades. The career goal is evaluated at day 12 or later; free play continues afterward.

## Release evidence
- Source and standalone deliverable are the same HTML; no build or external runtime dependencies.
- Source commit: `a5d6d2eb1617ea2038284bc4ca5ef9719d1b87ab`.
- Verified Git blob: `7679479278b69be14bf20c616e678e3e7f030b80`.
- SHA-256: `f4b38d29a6789902cefebad80f0b983b53746bd0f107581f5ba51ebc4b41a899` (42,323 bytes).
- Local QA: JavaScript parsing; Chromium mobile touch interactions, stock, order and pricing, manual checkout, staffing, goals, pause, speed/mute settings, screenshots; 14 simulated game days with career objective completed on day 12 and level 3 reached. The engine was advanced with fixed timesteps and scripted strategic actions. No recorded page errors in this run.
- Browser policy blocked file:// and localhost navigation; exact HTML was loaded offline through Playwright set_content, with a memory-backed storage test double. Native browser persistent storage across navigation is not verified.

## Asset provenance and outstanding gates
Current Canvas/SVG art is original procedural artwork. Current sounds are basic Web Audio synthesis, not recorded Foley or professional music. No third-party asset is embedded. Kenney Food Kit and Furniture Kit are CC0 candidates from the shared library (https://kenney.nl/assets/food-kit, https://kenney.nl/assets/furniture-kit); DNS blocked actual archive download in the local runner. Studio-quality art/audio, physical Android tests, measured FPS, listening review and full release acceptance remain outstanding. This is a playable implementation, not an approved studio-quality final release.
