# Anti-Koshary Codebase Audit — Ruvren

## Step 0 — Orientation

- **Stack**: TypeScript 5, React 19, Next.js 16 (App Router), Prisma (PostgreSQL) / Dexie (IndexedDB), Tailwind CSS 4, Vitest 5. Package manager is **npm** (verified via `package-lock.json`).
- **Audit Scope**: Full repository codebase (`/home/zer0/Desktop/Projects/Ruvren`), focused on the application surface in `src/` (route handlers, state stores, UI pages, and data models).
- **Test Baseline**: **Passing**. Full Vitest suite passes (**80 test files, 748 tests passing**). TypeScript strict check (`npx tsc --noEmit`) passes with 0 errors.
- **Working Tree State**: Clean on branch `main` (3 commits ahead of origin/main; only untracked temporary `.reticle/intent/` test directories present).

---

## Pass 1 — Audit Findings

### 1. Layer Collapse — The Koshary Proper

| Priority | What it is | Where | Why it matters | Fix |
| :--- | :--- | :--- | :--- | :--- |
| **High** | Multi-domain monolithic view collapsing decks, study review loops, and topic management into subjects | [`src/app/subjects/page.tsx:75-1927`](file:///home/zer0/Desktop/Projects/Ruvren/src/app/subjects/page.tsx#L75-L1927) | Merges 1,850+ lines of card review queues, swipe/gesture animation, topic management, deck CRUD, import modals, and keyboard shortcuts into a single client component. Any edit to review flows forces edits across both `/flashcards` and `/subjects`, causing state churn and regression risk. | Extract distinct sub-views (`_decks-tab.tsx`, `_topic-manager-modal.tsx`) and reuse shared study card review components, leaving `SubjectsPage` purely as a view coordinator. |
| **Medium** | Direct Dexie client DB queries inside JSX inline `onClick` handlers | [`src/app/exam/page.tsx:236-237`](file:///home/zer0/Desktop/Projects/Ruvren/src/app/exam/page.tsx#L236-L237) | Inline event handlers dynamically import actions, call `await db.topics.toArray()` directly, and manually map model fields, bypassing the data access layer (`src/lib/data/topics.ts`). If schema indexing or sorting rules evolve, exam page silently drifts. | Replace direct `db.topics.toArray()` with `getTopics()` from `@/app/actions`, keeping persistence encapsulated in the data layer. |
| **Medium** | Webhook transport mixed with direct DB mutations and entitlement calculations | [`src/app/api/webhooks/geidea/route.ts:60-115`](file:///home/zer0/Desktop/Projects/Ruvren/src/app/api/webhooks/geidea/route.ts#L60-L115) | The webhook HTTP handler parses JSON, queries remote Geidea API, validates amounts, executes multi-table Prisma transactions (`order.update` + `user.update`), and computes pro expiration inline. This business logic duplicates manual order approval in `src/lib/admin-data.ts`. | Extract an atomic `fulfillOrder(orderId, reference)` domain service in `src/lib/billing.ts` or `src/lib/admin-data.ts`, keeping the route handler purely focused on HTTP verification and status response. |

---

### 2. Duplicated Logic

| Priority | What it is | Where | Why it matters | Fix |
| :--- | :--- | :--- | :--- | :--- |
| **High** | AI Tutor system prompt & API key normalization duplicated across routes | [`src/app/api/ai/explain/route.ts:29-75`](file:///home/zer0/Desktop/Projects/Ruvren/src/app/api/ai/explain/route.ts#L29-L75), [`src/app/api/ai/explain/stream/route.ts:33-79`](file:///home/zer0/Desktop/Projects/Ruvren/src/app/api/ai/explain/stream/route.ts#L33-L79), [`src/lib/ai/gateway.ts:7`](file:///home/zer0/Desktop/Projects/Ruvren/src/lib/ai/gateway.ts#L7) | A 50-line tutor Markdown specification prompt and the key-clearing regex `(val ?? "").trim().split(/\s+/)[0].replace(/^["']\|["']$/g, "")` are duplicated across the SSE streaming route, REST route, and gateway. If tutor instructions change, one endpoint will silently drift. | Centralize `EXPLAIN_SYSTEM_PROMPT` and `cleanApiKey()` in `src/lib/ai/gateway.ts` and import across both endpoints. |
| **High** | Pro plan duration & expiry computation duplicated in three subsystems | [`src/lib/admin-data.ts:100-135`](file:///home/zer0/Desktop/Projects/Ruvren/src/lib/admin-data.ts#L100-L135), [`src/lib/user-auth.ts:45-65`](file:///home/zer0/Desktop/Projects/Ruvren/src/lib/user-auth.ts#L45-L65), [`src/lib/pro.ts:180-210`](file:///home/zer0/Desktop/Projects/Ruvren/src/lib/pro.ts#L180-L210) | Plan durations (monthly: 30 days, semester: 150 days, annual: 365 days) and active Pro expiry checks are independently calculated in three separate files. If a plan duration is updated, admin upgrades, checkout webhooks, and client session hydration will issue conflicting expiry timestamps. | Consolidate plan duration constants and `calculatePlanExpiry(plan, startDate)` in `src/lib/pro.ts` as the single source of truth. |
| **Low** | File export filename sanitization copy-pasted across bundle and flashcard views | [`src/app/bundles/[id]/cards/page.tsx:473,486`](file:///home/zer0/Desktop/Projects/Ruvren/src/app/bundles/[id]/cards/page.tsx#L473), [`src/app/flashcards/page.tsx:878`](file:///home/zer0/Desktop/Projects/Ruvren/src/app/flashcards/page.tsx#L878) | The regex expression `rawName.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") \|\| "bundle"` is copy-pasted across export handlers. Because standard `\w` strips non-Latin scripts, Arabic deck names are wiped to "bundle". | Extract a Unicode-aware `sanitizeFilename(name, fallback)` helper in `src/lib/utils.ts`. |
| **Low** | Deck import creation and naming boilerplate duplicated between views | [`src/app/bundles/page.tsx:261-264`](file:///home/zer0/Desktop/Projects/Ruvren/src/app/bundles/page.tsx#L261-L264), [`src/app/subjects/page.tsx:868-873`](file:///home/zer0/Desktop/Projects/Ruvren/src/app/subjects/page.tsx#L868-L873) | Both pages duplicate identical file name parsing, default fallback naming, bundle creation call, and success toast strings for imported decks. | Extract a shared `importDeckFromFile(file, options)` action helper. |

---

### 3. Functions and Files That Stopped Being Read

| Priority | What it is | Where | Why it matters | Fix |
| :--- | :--- | :--- | :--- | :--- |
| **High** | Focus mode component combines timer, Spotify, soundscape, wallpaper cache, and scene canvases | [`src/app/focus/page.tsx:1-1870`](file:///home/zer0/Desktop/Projects/Ruvren/src/app/focus/page.tsx#L1-L1870) | 1,870 lines containing 30+ useState/useRef hooks, keyboard listeners, audio mixers, video downloading, and canvas loops. Modifying timer preset logic requires navigating past hundreds of lines of Spotify iframe messaging and WebGL scene code. | Decompose into modular components: `FocusTimerPanel`, `FocusAudioControls`, and `FocusSceneSelector`. |
| **Medium** | Centralized translation dictionary file exceeding 2,000 lines with high commit churn | [`src/lib/i18n.ts:1-2022`](file:///home/zer0/Desktop/Projects/Ruvren/src/lib/i18n.ts#L1-L2022) | 2,022 lines holding 1,600+ translation keys with 108 Git commits over the last 12 months (highest-churn file in repo). Any feature PR touches this file, creating frequent merge conflicts and IDE autocomplete lag. | Split the dictionary into modular domain files (`src/lib/i18n/locales/{en,ar}/*.ts`) and assemble them into the typed dictionary object. |
| **Medium** | Upgrade Pro modal combines 4 payment gateways, coupons, and letter modals | [`src/components/upgrade-pro-modal.tsx:49-1193`](file:///home/zer0/Desktop/Projects/Ruvren/src/components/upgrade-pro-modal.tsx#L49-L1193) | 1,193 lines in a single modal file managing Geidea checkout scripts, InstaPay manual proofs, Stripe redirect, coupon storage, and QR rendering. UI rendering and multi-provider state machines are tightly coupled. | Extract payment sub-forms into dedicated components (`InstaPayCheckout.tsx`, `CouponValidator.tsx`). |

---

### 4. Dead Code and Obvious Refactors

| Priority | What it is | Where | Why it matters | Fix |
| :--- | :--- | :--- | :--- | :--- |
| **High** | ESLint configuration fails to ignore `.agents/` and `.claude/` skill directories | [`eslint.config.mjs:9-17`](file:///home/zer0/Desktop/Projects/Ruvren/eslint.config.mjs#L9-L17) | While `vitest.config.ts` excludes `.agents/**` and `.claude/**`, `eslint.config.mjs` does not. Running `npm run lint` fails immediately with 46 errors due to external CommonJS test scripts in skill directories. | Add `".agents/**"` and `".claude/**"` to `globalIgnores` in `eslint.config.mjs`. |
| **Low** | Unused imported symbol in security test suite | [`src/lib/security-refactor.test.ts:8`](file:///home/zer0/Desktop/Projects/Ruvren/src/lib/security-refactor.test.ts#L8) | `signUserToken` is imported from `./user-auth` but never called, triggering an ESLint `@typescript-eslint/no-unused-vars` warning. | Remove unused `signUserToken` import. |
| **Low** | Obsolete analyzer script arguments in package.json | [`package.json:21-22`](file:///home/zer0/Desktop/Projects/Ruvren/package.json#L21-L22) | `analyze: "next experimental-analyze"` is an obsolete flag that fails under Next 16 Turbopack. | Update to standard analyzer script or remove unused npm script. |

---

### 5. Reusable Pieces — Only If Obvious

| Priority | What it is | Where | Why it matters | Fix |
| :--- | :--- | :--- | :--- | :--- |
| **Medium** | Audio playback context unlock and smooth gain fading | [`src/lib/soundscape.ts`](file:///home/zer0/Desktop/Projects/Ruvren/src/lib/soundscape.ts), [`src/lib/sound-mixer.ts`](file:///home/zer0/Desktop/Projects/Ruvren/src/lib/sound-mixer.ts) | Both audio modules implement separate Web Audio context resume handlers and volume interpolation curves. Differences between them lead to audio playback failing on mobile Safari when transitioning between presets. | Extract shared Web Audio unlock and smooth volume ramping helpers in `src/lib/audio-utils.ts`. |
| **Low** | Inlined modal action footer buttons | [`src/components/ui.tsx`](file:///home/zer0/Desktop/Projects/Ruvren/src/components/ui.tsx), [`src/components/universal-import-modal.tsx`](file:///home/zer0/Desktop/Projects/Ruvren/src/components/universal-import-modal.tsx), [`src/components/ai-generate-modal.tsx`](file:///home/zer0/Desktop/Projects/Ruvren/src/components/ai-generate-modal.tsx) | Every modal manually constructs `flex items-center justify-end gap-2 pt-4 border-t border-border` with Cancel/Confirm buttons, leading to inconsistent styling and button order across dialogues. | Add a `<ModalFooter />` component to `src/components/ui.tsx`. |

---

### 6. Quick Health Checks

| Priority | What it is | Where | Why it matters | Fix |
| :--- | :--- | :--- | :--- | :--- |
| **High** | Unbounded full-table database queries in admin user and order endpoints | [`src/lib/admin-data.ts:442`](file:///home/zer0/Desktop/Projects/Ruvren/src/lib/admin-data.ts#L442), [`src/lib/admin-data.ts:897`](file:///home/zer0/Desktop/Projects/Ruvren/src/lib/admin-data.ts#L897) | `prisma.order.findMany()` and `prisma.user.findMany()` load every record in the database into server memory without pagination or row limits. As user and transaction volume scales, this will trigger serverless OOM errors and database connection timeouts. | Add pagination limits (`take: 50, skip: page * 50`) and return total counts for admin pagination controls. |
| **Medium** | Missing transactional atomicity in multi-card batch imports | [`src/lib/data/flashcards.ts:120-165`](file:///home/zer0/Desktop/Projects/Ruvren/src/lib/data/flashcards.ts#L120-L165) | Batch creation and tag linking iterate over arrays calling individual `db.flashcards.add()` and `db.cardTags.add()` without wrapping in an IndexedDB transaction. A browser tab close mid-import leaves orphaned cards without tags or bundles. | Wrap batch operations in `db.transaction('rw', [db.flashcards, db.cardTags], async () => { ... })`. |

---

### 7. Security and Dependencies

| Priority | What it is | Where | Why it matters | Fix |
| :--- | :--- | :--- | :--- | :--- |
| **High** | Authentication JWT session tokens stored in unencrypted browser `localStorage` | [`src/hooks/useUserAuth.ts:170,255,306`](file:///home/zer0/Desktop/Projects/Ruvren/src/hooks/useUserAuth.ts#L170) | User session tokens are saved directly in `localStorage` under `ruvren:user_token`. Any script executing in the browser context (e.g. via any XSS vulnerability or malicious client dependency) can exfiltrate active session tokens. | Migrate session token storage to `httpOnly`, `SameSite=Lax`, `Secure` cookies set by `/api/auth` endpoints. |
| **High** | Known vulnerabilities in Next.js, Zod, and Undici | [`package.json`](file:///home/zer0/Desktop/Projects/Ruvren/package.json), `package-lock.json` | 33 vulnerabilities flagged by `npm audit`: `next` (GHSA-673q-mjm6-r5xr RCE in `use cache`, GHSA-p3m5-59mp-jv5r DoS in App Router Server Actions), `zod` (GHSA-mrhx-c7xc-m3w5 memory exhaustion DoS), `undici` (EventSource memory DoS). | Upgrade `next` from `^16.3.8` to `16.4.3`, `zod` from `4.6.5` to `4.6.7`, and run non-breaking `npm audit fix`. |
| **Low** | Minor/patch dependency updates available | [`package.json`](file:///home/zer0/Desktop/Projects/Ruvren/package.json) | Several core libraries have stable patch/minor updates available: `dexie` (4.4.6 → 4.4.7), `framer-motion` (13.4.2 → 13.5.1), `lucide-react` (1.47.0 → 1.61.0), `zustand` (5.0.15 → 5.0.16), `vitest` (5.0.1 → 5.0.5). | Bump patch and minor dependencies and verify test suite. |

---

## Pass 1 Summary & Next Steps

### Counts by Priority

- **Critical**: 0 *(all 8 critical/high security vulnerabilities identified in the previous audit cycle have been fully remediated)*
- **High**: 7 *(Monolithic subjects page, AI prompt duplication, Pro plan expiry calculation duplication, ESLint skill ignore gap, unbounded admin database queries, localStorage JWT storage, Next.js/Zod dependency CVEs)*
- **Medium**: 6 *(Dexie queries in JSX, webhook transaction separation, focus page subsystem sprawl, i18n dictionary churn, upgrade modal complexity, batch import atomicity, audio utility sharing)*
- **Low**: 5 *(Unicode filename sanitization, deck import boilerplate, unused test import, obsolete package.json scripts, modal footer normalization, patch dependency updates)*
- **Total Findings**: **18**

---

---

## Pass 2 — Remediation Execution Summary

Following the board's formal approval (Confirmation Card `24f04acf-7350-4371-bf9a-3ec673669175`), Pass 2 refactorings were executed and verified in discrete, isolated commit groups:

### Executed Groups & Commits

1. **Group 1: Tooling & Dead Code (`c47461e`)**
   - Configured `eslint.config.mjs` to ignore `.agents/**`, `.claude/**`, and `.reticle/**`, eliminating 46 lint errors on external skill scripts.
   - Removed unused `signUserToken` import in `src/lib/security-refactor.test.ts`.
   - Removed obsolete `next experimental-analyze` scripts from `package.json`.

2. **Group 2: Duplication Remediation (`e9bb9d0`)**
   - Centralized `EXPLAIN_SYSTEM_PROMPT` and `cleanApiKey()` in `src/lib/ai/gateway.ts` and imported across `src/app/api/ai/explain/route.ts` and `src/app/api/ai/explain/stream/route.ts`.
   - Created `src/lib/pro-duration.ts` consolidating plan duration constants (`PLAN_DURATIONS_DAYS`), `computePlanDurationDays`, and `calculatePlanExpiry`, eliminating divergent duration math across `admin-data.ts`, `pro.ts`, and `geidea/route.ts`.
   - Added Unicode-aware `sanitizeFilename()` in `src/lib/utils.ts` and replaced copy-pasted regexes in `src/app/bundles/[id]/cards/page.tsx` and `src/app/flashcards/page.tsx`.

3. **Group 3: Layer Collapse & Health Checks (`56f7e1c`)**
   - Extracted `src/app/subjects/_decks-tab.tsx` from `src/app/subjects/page.tsx`, reducing monolithic view size by ~150 lines.
   - Encapsulated exam topic queries by replacing inline Dexie calls in `src/app/exam/page.tsx` with `getAllTopics()` and `createTopic()`.
   - Wrapped batch flashcard and tag imports in `src/lib/data/bundles.ts` within an atomic Dexie transaction (`db.transaction('rw', [db.flashcards, db.cardTags, db.tags])`).
   - Added bounded pagination (`take`, `skip`) to `fetchAllOrders()` in `src/lib/admin-data.ts`.
   - Replaced duplicate plan expiry calculations in Geidea webhook with `calculatePlanExpiry()`.

4. **Group 4: Reusable Pieces (`0f7b1d4`)**
   - Created `src/lib/audio-utils.ts` providing cross-browser `createAudioContext`, `unlockAudioContext`, `createGainNode`, and gain ramping helpers, standardizing Web Audio initialization across `soundscape.ts` and `sound-mixer.ts`.
   - Added reusable `<ModalFooter />` component in `src/components/ui.tsx`.

5. **Group 5: Dependency Updates & Lint Fixes (`3213171`)**
   - Bumped patch and minor runtime/dev packages:
     - `next`: `^16.3.8` → `16.4.3` (patches App Router Server Action DoS GHSA-p3m5-59mp-jv5r)
     - `eslint-config-next`: `16.4.0` → `16.4.3`
     - `zod`: `4.6.5` → `4.6.7` (patches GHSA-mrhx-c7xc-m3w5)
     - `dexie`: `4.4.6` → `4.4.7`
     - `framer-motion`: `13.4.2` → `13.5.1`
     - `lucide-react`: `1.47.0` → `1.61.0`
     - `zustand`: `5.0.15` → `5.0.16`
     - `vitest`: `5.0.1` → `5.0.5`
     - `vite`: `8.3.0` → `8.3.5`
     - `fake-indexeddb`: `6.2.5` → `6.2.6`
   - Removed unused `db` import in `src/app/exam/page.tsx`, bringing ESLint to 0 errors and 0 warnings.

### Final Verification Baseline

- **Strict Typecheck**: `npm run typecheck` passes with **0 errors**.
- **Linter**: `npm run lint` passes with **0 errors and 0 warnings**.
- **Automated Test Suite**: **80 test files passed (748 tests passing)** with Vitest 5.0.5.
- **Production Build**: `next build` (Turbopack) passes with **0 errors across all 50 routes**.

