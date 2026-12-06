# Changelog

All notable changes to **Ruvren** are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.1] - 2026-10-24

### 🚀 Highlights & Added
- **Fluid 3D Swipe & Flip Card Engine (`SwipeFlipCard`)**:
  - Implemented direct-manipulation 3D card physics with velocity-aware spring projection and pointer capture across all review surfaces (`/flashcards`, `/bundles/[id]/cards`, `/subjects`).
  - Added directional flick rating gestures: Up (`Easy`), Right (`Good`), Down (`Hard`), Left (`Again`).
  - Standardized accessible keyboard controls: `Space`/`Enter` to flip; `1` (`Again`), `2` (`Hard`), `3` (`Good`), `4` (`Easy`) to rate.
  - Provided immediate score commit on gesture release without awaiting exit spring animations.
- **Bilingual & RTL Gesture Mirroring (Arabic)**:
  - Full bidirectional mirroring for gesture-driven study: when `lang === "ar"`, horizontal flicks invert so swiping Left rates `Good` and swiping Right rates `Again`, matching the visual rating legend and natural reading flow.
  - Directional commit HUD and progress indicators render with correct RTL transform origins.
- **Brand Identity & Design System Rollout**:
  - Outlined Sora 700 typography vectors in `ruvren-horizontal.svg` and `ruvren-stacked.svg` for crisp rendering across all screen densities without external webfont latency.
  - Balanced horizontal lockup viewBox (`576px`) eliminating glyph clipping.
  - Standardized master mark `ruvren-symbol-outlined.svg` with solid filled contours for high-precision vector usage.
  - Calibrated 12-theme surface hierarchy and elevated `--color-outline` contrast floors to satisfy WCAG 2.1 AA (4.5:1 minimum) across `sandstone`, `rosewood`, `nebula`, `aurora`, and `ember`.
  - Added native `prefers-reduced-transparency` and `[data-reduced-transparency="true"]` fallback locks for high-contrast accessibility.
- **Developer Ergonomics & Build Hardening**:
  - Added `npm run typecheck` (`tsc --noEmit`) to root package scripts.
  - Pinned Turbopack root and enabled `experimental.optimizePackageImports` for motion libraries.
  - Audited Service Worker cache strategies and offline static fallbacks.
  - Verified 100% green test suites: 79 test files (741 unit tests) + Playwright E2E suites passing.

### 🛡️ Backward Compatibility & Data Safety
- **Zero-Drift Database Schema**: Preserved `studymax` Dexie database name, table definitions, and indexes. Existing user decks, cards, topics, tags, and reviews load seamlessly without migration scripts.
- **Local Storage Continuity**: Maintained all `openstudy.*` localStorage keys for custom themes, settings, and user preferences.
- **P2P Sync & Scheduling Verification**:
  - Full audit of FSRS-4.5 scheduling engine: stability strictly clamped to `[0.01, 36525]` days and difficulty to `[1, 10]`.
  - Verified IndexedDB tombstone cascades preventing resurrected deletes across multi-device P2P sync.
