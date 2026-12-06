# Ruvren System Architecture & Security Model

## 1. Executive Summary
Ruvren is a local-first study management operating system built with Next.js (App Router, Turbopack, React 19), Prisma ORM, PostgreSQL (Neon), and client-side Dexie.js (IndexedDB). It provides spaced-repetition flashcards (FSRS-4.5 algorithm), rich markdown notes, study sessions, local ambient soundscapes, exam simulation, and peer-to-peer (WebRTC/PeerJS) encrypted data synchronization.

## 2. Principals and Trust Boundaries
The platform establishes four primary principal classes:

1. **Anonymous / Public User**:
   - Access: Landing pages, public marketing assets, public coupon validation, client-side offline study app, and telemetry/visit pings.
   - Trust Level: Untrusted external network input.
2. **Authenticated Student User**:
   - Identity: Established via HMAC-SHA256 session token (`ruvren_session` cookie or `Authorization: Bearer <token>`).
   - Registration Models: Email/password or Google OAuth 2.0 (OpenID Connect).
   - Privilege Scope: Access to personal study data (synced locally via Dexie and P2P vault), AI generation quota (3 requests/day on Free tier, 30/day on Pro tier).
3. **Privileged System Administrator**:
   - Identity: Verified via `x-admin-key` header or HMAC-SHA256 signed admin session cookie (`ruvren_admin_session`), restricted to allowlisted email addresses (`ADMIN_EMAIL`).
   - Privilege Scope: User moderation (ban/unban, Pro subscription grant), ad campaign management, coupon generation, payment order review and approval, system diagnostics.
4. **Third-Party Gateways & External APIs**:
   - Payment Processor: Geidea PGW (merchant reference query and webhook notifications).
   - Identity Provider: Google Identity Platform OAuth 2.0.
   - LLM Providers: Google Gemini (Multimodal Flash 2.5) and Groq (Llama 3.3 70B).
   - Speech Synthesis: Microsoft Edge Read-Aloud Cognitive Services.

## 3. Technology Stack & Key Subsystems
- **Frontend / Framework**: Next.js 16 (App Router), React 19, Tailwind CSS v4, Framer Motion.
- **Data Persistence**:
  - Client: Dexie.js (IndexedDB v4) with Tombstone-driven delta sync.
  - Server: PostgreSQL via Prisma ORM v6 with failover to JSON file store (`.admin_store.json`) in local dev/offline mode.
- **P2P Transport Security**:
  - WebRTC DataChannels via PeerJS.
  - End-to-end payload encryption using AES-256-GCM with PBKDF2 (210,000 iterations, SHA-256) derived from an 8-digit pairing code.
- **Edge Routing & Protection**:
  - Next.js 16 Proxy (`src/proxy.ts`) enforcing route-level admin session gates.
  - Route-level defense-in-depth authorization checks (`isAuthenticatedAdmin`).
  - In-memory sliding window rate-limiting per client IP.

## 4. Input Surfaces and Critical Data Sinks
- **Auth Routes (`/api/auth/*`)**:
  - Entry points: `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, `/api/auth/google`, `/api/auth/google/callback`, `/api/auth/grace`.
  - Sensitive operations: Password hashing (PBKDF2-HMAC-SHA512), session token generation/verification, OAuth state verification.
- **Billing Routes (`/api/checkout/*`, `/api/webhooks/*`, `/api/orders/*`)**:
  - Entry points: `/api/checkout/geidea`, `/api/checkout/geidea/verify`, `/api/webhooks/geidea`, `/api/orders`.
  - Sensitive operations: Plan pricing calculation, discount coupon redemption, payment order status state transitions, Pro entitlement granting.
- **AI Processing Routes (`/api/ai/*`)**:
  - Entry points: `/api/ai/generate-cards`, `/api/ai/analyze-image`, `/api/ai/explain`, `/api/ai/generate-quiz`.
  - Sensitive operations: Server-side daily quota gating (`checkAiQuota`), proxying sanitized prompts to Gemini and Groq APIs.
- **Speech Synthesis (`/api/tts`)**:
  - Entry points: `/api/tts`.
  - Sensitive operations: Dynamic SSML XML document generation for upstream Bing speech service.
