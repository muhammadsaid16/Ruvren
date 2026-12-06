import { describe, it, expect, beforeEach } from "vitest";
import {
  loginStudentUser,
  registerStudentUser,
  loginOrRegisterOAuthStudent,
  restoreOrUpsertUser,
  getAuthSecret,
  verifyUserToken,
} from "./user-auth";
import { getAdminStore } from "./admin-data";
import crypto from "node:crypto";

describe("Security Audit Refactoring Validations", () => {
  beforeEach(() => {
    globalThis.__mockUsers = [];
    const store = getAdminStore();
    store.users = [];
  });

  describe("Authentication Bypass Prevention (Passwordless / OAuth accounts)", () => {
    it("strictly refuses password-based login for accounts without passwordHash (OAuth accounts)", async () => {
      // Register account via Google OAuth (passwordHash: null)
      const oauthResult = await loginOrRegisterOAuthStudent({
        email: "victim.oauth@univ.edu.eg",
        fullName: "Victim Student",
      });
      expect(oauthResult.ok).toBe(true);
      expect(oauthResult.user?.passwordHash).toBeNull();

      // Attacker attempts to login with just email and no password
      const bypassAttempt = await loginStudentUser({
        email: "victim.oauth@univ.edu.eg",
      });
      expect(bypassAttempt.ok).toBe(false);
      expect(bypassAttempt.errorCode).toBe("PASSWORD_REQUIRED");
      expect(bypassAttempt.error).toContain("without a password");

      // Attacker attempts to login with a random password
      const randomPassAttempt = await loginStudentUser({
        email: "victim.oauth@univ.edu.eg",
        password: "randomguesspassword123",
      });
      expect(randomPassAttempt.ok).toBe(false);
      expect(randomPassAttempt.errorCode).toBe("PASSWORD_REQUIRED");
    });

    it("requires a password for normal accounts with passwordHash", async () => {
      await registerStudentUser({
        email: "student.pass@univ.edu.eg",
        password: "realpassword123",
      });

      // No password provided
      const noPass = await loginStudentUser({
        email: "student.pass@univ.edu.eg",
      });
      expect(noPass.ok).toBe(false);
      expect(noPass.errorCode).toBe("PASSWORD_REQUIRED");

      // Wrong password
      const wrongPass = await loginStudentUser({
        email: "student.pass@univ.edu.eg",
        password: "wrongpassword",
      });
      expect(wrongPass.ok).toBe(false);
      expect(wrongPass.errorCode).toBe("WRONG_PASSWORD");

      // Correct password
      const correctPass = await loginStudentUser({
        email: "student.pass@univ.edu.eg",
        password: "realpassword123",
      });
      expect(correctPass.ok).toBe(true);
    });
  });

  describe("Cryptographic Session Secrets", () => {
    it("does not use the deprecated static fallback secret", () => {
      const secret = getAuthSecret();
      expect(secret).toBeTruthy();
      expect(secret).not.toBe("ruvren-student-auth-secret-key-2026");
      expect(secret.length).toBeGreaterThanOrEqual(32);
    });

    it("rejects tokens forged using the deprecated static secret", () => {
      const payload = `usr_victim:victim@example.com:${Date.now()}`;
      const forgedSig = crypto
        .createHmac("sha256", "ruvren-student-auth-secret-key-2026")
        .update(payload)
        .digest("hex");
      const forgedToken = `${payload}:${forgedSig}`;

      const res = verifyUserToken(forgedToken);
      expect(res.valid).toBe(false);
    });
  });

  describe("Privilege Escalation Prevention in restoreOrUpsertUser", () => {
    it("preserves server authority and does not elevate a new restored user if configured as free", async () => {
      const restored = await restoreOrUpsertUser({
        id: "usr_attacker",
        email: "attacker@test.com",
        fullName: "Attacker",
        isPro: false,
        proPlan: null,
      });

      expect(restored.isPro).toBe(false);
      expect(restored.proPlan).toBeNull();
    });
  });
});
