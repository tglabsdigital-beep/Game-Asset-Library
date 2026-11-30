# TGLabs Game Asset Library

Merkezi, yeniden kullanılabilir oyun varlıkları. Lisansları yeniden dağıtıma izin veren kaynaklar kullanılır. Katalogdaki adaylar, doğrulama raporunda `verified` listesine girene kadar indirilmiş sayılmaz.

## Koleksiyonlar

| Katalog | Doğrulama raporu | İçerik |
|---|---|---|
| [Kenney temel paketler](catalog/sources.json) | [Temel envanter](catalog/inventory.json) | Doğa, hayatta kalma, korsan, gıda, mobilya |
| [Poly Haven koleksiyonu](catalog/coastal-sources.json) | [PBR/model/HDRI envanteri](catalog/coastal-inventory.json) | 1K albedo, normal, roughness, ARM, glTF ve HDRI |
| [Çok türden stüdyo paketleri](catalog/studio-pack-sources.json) | [Paket envanteri](catalog/studio-pack-inventory.json) | 2D, 3D, animasyon, UI, ses, VFX, çevre |
| [Üretim kaynakları](catalog/production-sources.json) | [Üretim envanteri](catalog/production-inventory.json) | Ayrı SFX/BGM, font, ikon, shader, video ve motor referansları |

## Kaynaklar ve lisans
- [Poly Haven](https://polyhaven.com/license): CC0 assets; asset collection powered by Poly Haven API. [API terms](https://polyhaven.com/our-api).
- [Kenney](https://kenney.nl/assets): CC0 asset packs.
- [KayKit](https://kaylousberg.com/game-assets): CC0 packs listed individually in the catalog.
- [Quaternius](https://quaternius.com/packs/universalanimationlibrary.html): CC0 free Standard humanoid animation packs.
- [Ludots-Assets](https://github.com/MightyBubble/Ludots-Assets): checksum-pinned CC0 archive mirror; original creators and original licensing references are preserved in the catalog.

Do not import paid-only, non-commercial, extraction-only, or redistribution-restricted packages. Preserve per-pack licenses. Do not execute scripts embedded inside downloaded archives.

## Game integration
Select assets according to a game's art direction. CC0 and stylized assets do not automatically guarantee studio-quality art. Optimize polygon counts, atlas/texture sizes, LODs, animation rigs and draw calls. The archive validation checks bytes and ZIP integrity, not visual quality or engine compatibility. Test actual imports and rendered scenes per game.

Workflows run when source catalogs/import scripts change, or when manually dispatched. They reuse verified downloads, retain source links and hashes, and list errors separately. Use small, deliberate batches; do not mirror an entire external service without reviewing its terms and storage limits.

## Games
- [Kayıp Kıyı Android](games/lost-shore-android)

## Production asset taxonomy

- Meshes, sprites, textures, materials/shaders, animation/rigs, SFX, BGM, UI, particles, fonts, icons and licensed clips: reusable source files, organized by provider and license.
- Prefabs (Godot PackedScene, Unity Prefab), tilemaps and level data: engine/version-dependent. Adapt and validate in each project.
- Reflection/light probes, baked lighting, physics materials/colliders and navigation meshes: generate or bake against the actual scene geometry. Never substitute unrelated precomputed data.
- Data assets: Godot Resource/TRES, Unity ScriptableObject, JSON schemas as appropriate. Official engine references are examples, not drop-in production content.
- Cinematic clips: reference footage is not a game-specific cutscene. Produce original story/character scenes for the actual title.
- Fonts: keep OFL notices with redistributed fonts. CC BY media: preserve creator, source, license and modification notices. MIT/ISC source: retain copyright and license. Review any third-party dependencies before shipping.

Audio and other libraries must be auditioned or visually inspected, not merely checksum-verified. For mobile builds, normalize formats and file sizes, verify shaders against the target renderer, retarget rigs, and profile in-device performance.
