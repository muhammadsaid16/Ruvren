# Detailed Security Audit Findings & Refactoring Report

This document details the vulnerabilities identified during the security audit conducted with the Cloudflare security audit skill, their root causes, and the code refactorings implemented.

---

## 1. Authentication Bypass on Passwordless and OAuth Accounts
- **Fingerprint**: `auth-passwordless-login-bypass`
- **Severity**: **CRITICAL** (Likelihood: High, Impact: Critical)
- **CWE**: CWE-287: Improper Authentication / CWE-304: Missing Critical Step in Authentication

### Vulnerability Analysis
In `src/lib/user-auth.ts`, `loginStudentUser` verified passwords using:
```typescript
if (dbUser.passwordHash) {
  if (!params.password) return { ok: false, errorCode: "PASSWORD_REQUIRED" };
  const isValid = verifyPassword(params.password, dbUser.passwordHash);
  if (!isValid) return { ok: false, errorCode: "WRONG_PASSWORD" };
}
```
When an account was registered via Google OAuth or device sync, `passwordHash` was stored as `null`. As a result, `if (dbUser.passwordHash)` evaluated to `false`, completely bypassing password verification. Any unauthenticated caller could submit `POST /api/auth/login` with only the victim's email address and receive a valid signed session token.

### Refactoring & Remediation
- In `src/lib/user-auth.ts`, updated both database and in-memory paths to fail closed:
  If `!dbUser.passwordHash`, reject immediately with `errorCode: "PASSWORD_REQUIRED"` and clear user guidance ("This account was registered without a password. Please sign in using Google OAuth.").
- Enforce non-empty password verification for password-based logins.
- Added regression tests in `src/lib/security-refactor.test.ts` verifying that OAuth and passwordless accounts cannot be accessed via `/api/auth/login`.

---

## 2. Privilege Escalation to Lifetime Pro via Self-Healing User Restoration
- **Fingerprint**: `auth-session-sync-privilege-escalation`
- **Severity**: **HIGH** (Likelihood: Medium, Impact: High)
- **CWE**: CWE-269: Improper Privilege Management

### Vulnerability Analysis
In `src/app/api/auth/me/route.ts`, the client session sync endpoint (`POST /api/auth/me`) invoked `restoreOrUpsertUser` with client-provided parameters:
```typescript
const restored = await restoreOrUpsertUser({
  id: verified.userId,
  email: verified.email,
  fullName: user?.fullName,
  avatarUrl: user?.avatarUrl,
  isPro: user?.isPro,
  proPlan: user?.proPlan,
  proExpiresAt: user?.proExpiresAt,
});
```
When restoring a missing user row, `restoreOrUpsertUser` used `Boolean(user.isPro)` and `user.proPlan` directly from the client. An authenticated student on the free tier could transmit `{ isPro: true, proPlan: "annual" }` to grant themselves unearned Pro status.

### Refactoring & Remediation
- Refactored `src/app/api/auth/me/route.ts` (both GET and POST handlers) to explicitly set `isPro: false, proPlan: null, proExpiresAt: null` during user restoration.
- Ensured Pro entitlement can only be activated by verified payment records (`prisma.order`) or privileged administrative action.

---

## 3. Cryptographic Token Forgery via Hardcoded Fallback Secret
- **Fingerprint**: `auth-hardcoded-secret-token-forgery`
- **Severity**: **HIGH** (Likelihood: Low, Impact: Critical)
- **CWE**: CWE-798: Use of Hard-coded Credentials / CWE-321: Use of Hard-coded Cryptographic Key

### Vulnerability Analysis
In `src/lib/user-auth.ts`, the HMAC-SHA256 session token signing key defaulted to a static string:
```typescript
const AUTH_SECRET = process.env.AUTH_SECRET || process.env.ADMIN_SECRET_KEY || "ruvren-student-auth-secret-key-2026";
```
If an operator deployed the application without setting `AUTH_SECRET` or `ADMIN_SECRET_KEY`, an attacker could compute valid HMAC signatures offline for arbitrary user IDs and emails, gaining unrestricted access as any user.

### Refactoring & Remediation
- Replaced the static fallback with `getAuthSecret()`:
  - In production (`process.env.NODE_ENV === "production"`), the server throws an explicit configuration error if no secret is set.
  - In development/testing, generates a cryptographically secure 256-bit random key (`crypto.randomBytes(32).toString("hex")`) scoped to the process.
- Verified in `src/lib/security-refactor.test.ts` that tokens signed with the legacy static string fail validation.

---

## 4. Server Payment Verification Bypass in Geidea Webhook Handler
- **Fingerprint**: `payment-geidea-webhook-verification-bypass`
- **Severity**: **HIGH** (Likelihood: Medium, Impact: High)
- **CWE**: CWE-353: Missing Support for Integrity Check / CWE-345: Insufficient Verification of Data Authenticity

### Vulnerability Analysis
In `src/app/api/webhooks/geidea/route.ts`, server-side payment verification was conditionally gated:
```typescript
if (merchantReferenceId) {
  const verification = await queryGeideaOrderByReference(String(merchantReferenceId));
  if (!verification.found || !verification.paid) return ...;
}
```
However, the route allowed requests containing only `sessionId`:
```typescript
if (!merchantReferenceId && !sessionId) return NextResponse.json({ error: "Missing reference" }, { status: 400 });
```
If an attacker omitted `merchantReferenceId` and supplied only a `sessionId` for a pending order along with `responseCode: "000"`, the verification was skipped, and the order was approved. In addition, the webhook never checked that the paid amount matched the order amount.

### Refactoring & Remediation
- Made `merchantReferenceId` mandatory in all incoming webhook events.
- Enforced that `queryGeideaOrderByReference` is always called and succeeds with `paid: true`.
- Added an explicit amount check: verifies that `Math.abs(verification.amount - matchedOrder.amount) <= 0.01` before approving the transaction.

---

## 5. OAuth Login CSRF via Unvalidated State Nonce in Google Callback
- **Fingerprint**: `oauth-csrf-state-nonce-unverified`
- **Severity**: **MEDIUM** (Likelihood: Medium, Impact: Medium)
- **CWE**: CWE-352: Cross-Site Request Forgery (CSRF)

### Vulnerability Analysis
In `src/app/api/auth/google/route.ts`, a cryptographic nonce was generated, stored in a cookie `ruvren_oauth_state`, and embedded in the `state` query parameter sent to Google.
However, in `src/app/api/auth/google/callback/route.ts`, the handler parsed `state` to extract `returnUrl` and `deviceId`, but completely omitted checking `state.nonce` against the `ruvren_oauth_state` cookie. This left users vulnerable to Login CSRF.

### Refactoring & Remediation
- In `src/app/api/auth/google/callback/route.ts`, compare `decoded.nonce` against `req.cookies.get("ruvren_oauth_state")`.
- If either is absent or they do not match, abort immediately with `auth_error: "state_mismatch"` and clear the cookie.

---

## 6. Session Token Leakage via URL Query Parameter in OAuth Redirect
- **Fingerprint**: `oauth-token-url-query-leakage`
- **Severity**: **MEDIUM** (Likelihood: High, Impact: Medium)
- **CWE**: CWE-598: Use of GET Request Method With Sensitive Query Strings / CWE-200: Exposure of Sensitive Information

### Vulnerability Analysis
In `src/app/api/auth/google/callback/route.ts`:
```typescript
if (authResult.token) {
  dest.searchParams.set("token", authResult.token);
}
```
Redirecting the user to `/?auth_success=google&token=<jwt>` leaked the sensitive session token into browser address bars, browser history, proxy access logs, and `Referer` headers on outbound links.

### Refactoring & Remediation
- Removed `dest.searchParams.set("token", authResult.token)`.
- Authentication tokens are delivered exclusively via the secure `httpOnly`, `sameSite: "lax"` cookie `ruvren_session`.

---

## 7. Repeated Grace Period Abuse Allowing Indefinite Pro Access
- **Fingerprint**: `auth-infinite-grace-trial-abuse`
- **Severity**: **MEDIUM** (Likelihood: High, Impact: Medium)
- **CWE**: CWE-799: Improper Control of Generation of Code or Resource Consumption

### Vulnerability Analysis
The endpoint `POST /api/auth/grace` granted a 24-hour Pro trial by extending `proExpiresAt` without checking whether the user had already claimed a trial. Any student account could call the endpoint daily to renew their grace period indefinitely.

### Refactoring & Remediation
- Added guards in `src/app/api/auth/grace/route.ts`:
  1. If `profile.isPro` is already true, reject (`400 Account already has active Pro access`).
  2. If `profile.proExpiresAt` is non-null (indicating a prior trial was granted), reject with `403 Trial has already been redeemed for this account`.

---

## 8. Unescaped Voice Parameter Injection in Edge TTS SSML Synthesis
- **Fingerprint**: `injection-edge-tts-ssml`
- **Severity**: **LOW** (Likelihood: Low, Impact: Low)
- **CWE**: CWE-91: XML Injection (aka Blind XPath Injection / SSML Injection)

### Vulnerability Analysis
In `src/app/api/tts/route.ts`, the `ssml()` generator escaped XML entities in user text, but interpolated `voice` and `lang` directly:
```typescript
function ssml(text: string, voice: string, lang: string) {
  const esc = text.replace(/&/g, "&amp;")...;
  return `<speak version='1.0' xml:lang='${lang}'><voice name='${voice}'>${esc}</voice></speak>`;
}
```
A client could pass an arbitrary string in `voice` containing XML closing tags and directives (e.g. `voice: "foo'><break time='5s'/><voice name='bar"`).

### Refactoring & Remediation
- Added XML escaping for all attributes.
- Implemented a strict whitelist regex (`/^[a-zA-Z0-9_-]{1,64}$/`) for `voice` and `lang` identifiers, falling back to safe default neural voice models.
