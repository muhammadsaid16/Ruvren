# Ruvren User Guide & Controls Reference

Welcome to Ruvren — your local-first, offline Study OS. This guide provides comprehensive instructions for using Ruvren's flashcard review mode, gesture controls, keyboard shortcuts, Arabic RTL layout, and local data features.

---

## 🎴 Flashcard Review Mode

Ruvren's review interface is built on direct 3D manipulation. Cards respond to touch, mouse drags, and keyboard commands with realistic physical weight and momentum.

### 📐 Gesture Control Diagram

```text
                  ⬆️ FLICK UP: EASY (Rating 5)
               [ Boost interval to maximum ]
                             ▲
                             |
  ⬅️ FLICK LEFT              |              ➡️ FLICK RIGHT
  ------------------     [  CARD  ]     -------------------
  LTR: Again (Rating 0)      |          LTR: Good (Rating 4)
  RTL: Good  (Rating 4)      |          RTL: Again (Rating 0)
                             |
                             ▼
                 ⬇️ FLICK DOWN: HARD (Rating 3)
               [ Advance with shorter interval ]

  🔄 TAP / CLICK / SPACEBAR : Flip between Question and Answer
```

---

## ⌨️ Complete Navigation & Shortcut Legend

### Study & Review Mode Shortcuts

| Key / Gesture | Function | SRS Impact | Description |
| :--- | :--- | :--- | :--- |
| `Space` or `Enter` | **Flip Card** | — | Toggles between the front question face and the back answer face. |
| `1` or Flick (Again) | **Again** | Score 0 | Mark recall as failed. Card returns to review queue immediately. |
| `2` or Flick (Hard) | **Hard** | Score 3 | Recall succeeded with effort. Shortens the next review interval. |
| `3` or Flick (Good) | **Good** | Score 4 | Standard successful recall. Advances interval according to FSRS curve. |
| `4` or Flick (Easy) | **Easy** | Score 5 | Effortless recall. Grants a substantial spacing interval bonus. |
| `Esc` | **Exit Review** | — | Returns to deck or subject overview safely saving all progress. |

### Directional Gestures (Touch & Mouse Drag)

| Gesture Direction | English / LTR Mode | Arabic / RTL Mode | SRS Rating |
| :--- | :--- | :--- | :--- |
| **Flick Up** ⬆️ | Easy | Easy | 5 |
| **Flick Down** ⬇️ | Hard | Hard | 3 |
| **Flick Left** ⬅️ | Again | Good | 0 (LTR) / 4 (RTL) |
| **Flick Right** ➡️ | Good | Again | 4 (LTR) / 0 (RTL) |

> **Pro-Tip on Momentum:** You do not need to drag a card all the way off screen. A swift flick in any direction triggers instant commit via pointer velocity calculations.

---

## 🌍 Arabic RTL Mode & Bidirectional Mirroring

Ruvren features complete native support for the Arabic language:
1. **Layout Mirroring:** When Arabic (`ar`) is selected in Settings, the entire user interface flips to Right-to-Left (RTL).
2. **Gesture Symmetry:** In Arabic culture and reading habits, moving left represents advancing forward. Therefore, the lateral flick gestures automatically invert:
   - Flicking **Left** commits **Good** (Rating 4).
   - Flicking **Right** commits **Again** (Rating 0).
3. **On-Screen Visual HUD:** As you drag a card, visual indicators at the screen boundaries show the exact action about to be taken in Arabic.

---

## 🧠 FSRS-4.5 Spaced Repetition Engine

Ruvren utilizes the Free Spaced Repetition Scheduler (FSRS-4.5) algorithm:
- **Stability Clamping:** Minimum stability is strictly clamped to `0.01` days and maximum stability to `36,525` days (100 years).
- **Difficulty Clamping:** Card difficulty is kept strictly between `1.0` (easiest) and `10.0` (hardest).
- **Leech Detection:** Cards that receive frequent "Again" ratings are automatically flagged as leeches so you can edit the question or review the underlying concepts in your Notes.

---

## 🔄 Peer-to-Peer (P2P) Multi-Device Sync

Ruvren is local-first and does not rely on a centralized cloud database:
- **Direct P2P Sync:** Connect two devices over your local network using secure WebRTC datachannels.
- **Tombstoned Deletions:** When you delete a card or note on one device, a tombstone record is created. When syncing with another device, tombstones ensure the deleted item is deleted everywhere, preventing zombie items from returning.
- **Conflict Resolution:** Edits are merged using deterministic timestamps (`updatedAt`).

---

## 🛡️ Backward Compatibility & Data Safety

- **Local Storage Engine:** Ruvren stores all information inside your browser's IndexedDB under the database name `studymax`.
- **Zero Cloud Lock-in:** You own 100% of your data.
- **Export & Backups:** 
  - Go to **Settings → Backup & Export** to download your full database as a `.json` backup file.
  - Backups can be restored at any time on any computer or mobile browser with zero data loss.
- **Upgrade Guarantee:** Upgrading Ruvren versions never wipes or alters your existing data tables or study stats.
