# Mobile game engineering and art quality gates

These instructions apply to every mobile game in this repository, not only Metro Rush. Read this file, the game-specific source, manifests, test reports and latest release history before changing code.

## Release contract
- Turkish game UI, English source identifiers, offline single HTML when requested. Preserve saves and all working gameplay. Never label a prototype or a technically passing build as studio quality.
- One canonical source and build pipeline. Do not deliver a separately patched UI plus a different tested engine as a fully tested release. Record commit, SHA-256, size, asset manifest and test report for the exact delivered artifact. Keep the previous working release.
- Never silently fall back from WebGL to old graphics; expose a useful loading/error state. Test the complete HTML offline, including embedded decoders, audio and textures.
- Validate glTF/GLB integrity, commercial redistribution rights, pinned upstream revision and hash. Check dependencies, texture compression support, rig mapping, mesh parts and real appearance. Prefer original art or redistribution-safe assets; never upload extracted proprietary game assets.
- Static AI art: actual in-game use, optimized alpha WebP/PNG, independently cropped and visually inspected atlas cells; no baked mutable score, price, state or misleading portrait. Promotional artwork must not be mistaken for live gameplay. Menus must remain interactive and live where promised.

## Art and animation acceptance
- Define a cohesive art bible first: palette, silhouette, camera, material/lighting, icon family, typography, environment modular kit. A recolored mannequin is not clothing; a low-poly asset is not studio-quality by default. Approve character front/back/side renders, distinct real outfits, face, hands, shoes and actual animation on final rig before mass import.
- Verify idle, acceleration/run, lane lean, jump start/air/land, roll, protected hit, crash/fall, skate stance/turn/jump, transitions and foot contact. No rigid slide, invisible runner, feet floating, pose copying without visual verification, T-pose or track warnings.
- Live lobby: idle and camera motion, ambient particles, subtle logo/CTA shine, button press and transitions. Respect reduced motion. Render animated pickups, power activation/expiry and reward feedback. Keep text/controls dynamic and touch targets at least 44 CSS px.
- Use an art review separate from automated QA. Capture actual gameplay, collection, every overlay, crash and powerups on the exact build. Review consecutive frames/video, not a single screenshot. Aesthetic quality requires explicit visual acceptance.

## Gameplay and regression
- Input must not wait for animation. Fixed/substepped simulation, safe obstacle generation, collider/mesh agreement, camera occlusion and three-lane visibility. Test narrow obstacles at maximum speed and train roofs/ramps.
- World pooling must recycle only offscreen segments; no global modulo reset or visibly jumping buildings. Inspect boundaries and long runs.
- Magnet: maintain actual coin x/y/z, visibly travel toward runner even while lane-changing, jumping, rolling or boarding. Credit once on arrival, never by a widened side pickup radius. Assert intermediate rendered position, contact and score before/after; test expiry, pause and normal pickups.
- Board protection must not erase trains. Protected collision, death animation and final pose visible; preserve realistic collision positions and camera framing.
- Test real pointer/touch, all navigation, persistence/reload, purchases, previews, missions, pause/resume and audio decode/playback. Never weaken an assertion to hide a bug. Log exact failure and fix root cause.
- Capture frame-time distribution, CPU/GPU and memory on real Android devices across tiers before claiming mobile performance. SwiftShader is functional validation, not FPS evidence. Pool/instance geometry, set measured budgets, profile bottlenecks before optimization.

## References (methods, not proprietary assets)
- https://unity.com/resources/subway-surfers — custom rigs, stylized animation and responsive input.
- https://unity.com/resources/sybo-subway-surfers-city — modular chunks, profiling, stable frame pacing, quality tiers.
- https://sybo.helpshift.com/hc/en/5-subway-surfers/section/53-gameplay/ — public gameplay and power-up behavior.

## Lessons from Metro Rush V1–V7
Inline bundling corrupted JS via replacement-string interpolation; use callback replacement and parse checks. Old fallback concealed WebGL failure. Separate UI/engine testing missed final integration. Changing segment count did not fix global reset. Real clothing meshes replaced UV-only paint, but visual quality still needs approval. Atlas crops and CSS precedence hid icons. KTX2 and meshopt require embedded decoders. Geometry checks did not prove good animation; visual inspection caught clipping, foot contact and train occlusion. Every release must report remaining blockers and never exaggerate completion.
