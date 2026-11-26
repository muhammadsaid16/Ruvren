# Ruvren Release Notes — Version 0.2.1
**Release Date:** October 24, 2026  
**Audience:** All Ruvren Users & Students  
**Status:** General Availability  

---

## 🌟 Overview: Fluidity, Precision, and Focus

Ruvren version **0.2.1** brings a major upgrade to your daily study workflow. We redesigned the flashcard review experience from the ground up with responsive 3D card physics, full Arabic language and gesture support, a refined Quiet Intelligence visual design, and mathematically verified offline scheduling.

Best of all: **this upgrade is 100% backward compatible and non-destructive.** All your existing decks, cards, study logs, and settings stay completely safe in your browser.

---

## ✨ What’s New in 0.2.1

### 1. 🎴 Fluid 3D Swipe & Flip Study Cards
Reviewing flashcards is now as fast and tactile as holding real paper cards:
- **Natural Touch Physics:** Drag cards with direct pointer tracking that follows your finger or cursor with 1:1 fidelity.
- **Directional Flick Ratings:** Rate cards instantly using natural flick gestures:
  - **Flick Up** ⬆️: **Easy** — rapid interval boost for cards you know cold.
  - **Flick Down** ⬇️: **Hard** — keeps interval short for challenging concepts.
  - **Flick Lateral** ⬅️ / ➡️: **Again** or **Good** (mirrors based on reading direction).
- **Instant Response:** When you flick a card, your rating registers immediately with zero lag. You do not have to wait for the animation to finish before moving to the next question.
- **Full Keyboard Parity:** Prefer keyboard studying? Use `Space` or `Enter` to flip the card, and press `1` (Again), `2` (Hard), `3` (Good), or `4` (Easy).

### 2. 🌍 Native Arabic RTL Experience & Mirrored Gestures
For Arabic-speaking students, Ruvren now provides a truly native Right-to-Left (RTL) study experience:
- **Mirrored Gesture Controls:** In Arabic mode (`lang === "ar"`), lateral flick directions automatically mirror:
  - Swiping **Left** records **Good** (moving forward along the natural reading direction).
  - Swiping **Right** records **Again** (review again).
- **Mirrored Visual Feedback:** Rating HUDs, hints, and progress indicators align naturally to the Arabic text flow.

### 3. 🎨 Quiet Intelligence Design & Sora Typography
We refined the visual hierarchy to keep your attention on what matters — your learning:
- **Sora Typography:** Brand lockups and titles now render with crisp Sora typography without external font latency.
- **Calibrated Contrast:** Outline borders and surface tokens across all 12 color themes meet strict WCAG 2.1 AA accessibility standards (minimum 4.5:1 contrast).
- **Reduced Transparency Mode:** Added support for system `prefers-reduced-transparency` and high-contrast preferences for clear, glare-free study sessions.

### 4. 🧠 Rock-Solid FSRS-4.5 Scheduling & Offline P2P Sync
Your memory algorithm and offline data sync are more reliable than ever:
- **Strict Clamping Bounds:** The Free Spaced Repetition Scheduler (FSRS-4.5) now strictly bounds memory stability between 0.01 and 36,525 days and difficulty between 1 and 10, preventing runaway intervals or schedule glitches.
- **P2P Multi-Device Sync:** Safely sync decks between devices over peer-to-peer connections without central cloud storage.
- **Tombstone Delete Protection:** Deleted cards or topics leave behind tombstone markers that cascade across sync sessions, preventing deleted cards from mysteriously reappearing.

---

## 🔒 100% Backward Compatibility & Safe Upgrade

Your study history is sacred. We guarantee that updating to version 0.2.1 is completely seamless:
- **Zero Data Loss:** All cards, notes, decks, exams, and review heatmaps are preserved.
- **Persistent Storage:** Uses the existing `studymax` IndexedDB database schema and `openstudy.*` browser storage keys.
- **No Cloud Account or Migration Required:** Simply open the updated app in your browser or launch your installed PWA. All local data loads immediately.

---

## 🕹️ Quick Controls Cheat Sheet

| Action | Mouse / Touch Gesture (English / LTR) | Mouse / Touch Gesture (Arabic / RTL) | Keyboard Shortcut |
| :--- | :--- | :--- | :--- |
| **Flip Card** | Tap / Click anywhere on card | Tap / Click anywhere on card | `Space` or `Enter` |
| **Again (Rating 0)** | Flick Left ⬅️ | Flick Right ➡️ | `1` |
| **Hard (Rating 3)** | Flick Down ⬇️ | Flick Down ⬇️ | `2` |
| **Good (Rating 4)** | Flick Right ➡️ | Flick Left ⬅️ | `3` |
| **Easy (Rating 5)** | Flick Up ⬆️ | Flick Up ⬆️ | `4` |

---

## 🛠️ Verification & Quality Sign-Off
Before releasing this update, WhiteRoom Labs completed rigorous multi-layer verification:
- **741 Unit & Integration Tests:** 100% passing across 79 test suites.
- **End-to-End Tests:** Full Playwright mobile navigation, gesture, and reload tests passing.
- **Static Verification:** TypeScript compiler (`tsc --noEmit`) and ESLint pass with 0 errors.
- **Production Build:** Next.js Turbopack build cleanly compiled all 50 application routes and PWA service workers.
