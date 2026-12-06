import { describe, it, expect, beforeEach } from "vitest";
import {
  hashPassword,
  verifyPassword,
  signUserToken,
  verifyUserToken,
  registerStudentUser,
  loginStudentUser,
  getStudentProfile,
  loginOrRegisterOAuthStudent,
  restoreOrUpsertUser,
  updateUserProfile,
  authenticateUserSession,
} from "./user-auth";

describe("User Authentication & Student ID Linking", () => {
  beforeEach(() => {
    globalThis.__mockUsers = [];
  });

  it("hashes and verifies passwords securely", () => {
    const password = "mySecretPassword123";
    const hashed = hashPassword(password);
    expect(hashed).toBeDefined();
    expect(hashed).toContain(":");

    expect(verifyPassword(password, hashed)).toBe(true);
    expect(verifyPassword("wrongPassword", hashed)).toBe(false);
    expect(verifyPassword("", hashed)).toBe(false);
  });

  it("signs and validates session tokens", () => {
    const user = { id: "dev_student_999", email: "student@ruvren.app" };
    const token = signUserToken(user);
    expect(token).toBeDefined();
    expect(token.split(":").length).toBe(4);

    const verified = verifyUserToken(token);
    expect(verified.valid).toBe(true);
    expect(verified.userId).toBe(user.id);
    expect(verified.email).toBe(user.email);
  });

  it("rejects invalid or tampered session tokens", () => {
    const validToken = signUserToken({ id: "usr_1", email: "test@example.com" });
    const parts = validToken.split(":");

    // Tampered user ID
    const tampered = `usr_imposter:${parts[1]}:${parts[2]}:${parts[3]}`;
    expect(verifyUserToken(tampered).valid).toBe(false);

    // Invalid format
    expect(verifyUserToken("completely_bogus").valid).toBe(false);
    expect(verifyUserToken("").valid).toBe(false);
  });

  it("registers a student account linking device ID", async () => {
    const res = await registerStudentUser({
      email: "newstudent@univ.edu.eg",
      fullName: "طالب جديد",
      password: "pass1234",
      deviceId: "dev_custom_device_abc",
    });

    expect(res.ok).toBe(true);
    expect(res.user).toBeDefined();
    expect(res.user?.id).toBe("dev_custom_device_abc");
    expect(res.user?.email).toBe("newstudent@univ.edu.eg");
    expect(res.user?.fullName).toBe("طالب جديد");
    expect(res.token).toBeDefined();

    // Verify duplicate registration is prevented
    const duplicate = await registerStudentUser({
      email: "newstudent@univ.edu.eg",
      fullName: "طالب مكرر",
    });
    expect(duplicate.ok).toBe(false);
    expect(duplicate.errorCode).toBe("USER_EXISTS");
  });

  it("logs in an existing user and fetches their profile", async () => {
    await registerStudentUser({
      email: "engineer@studymax.app",
      fullName: "مهندس برمجيات",
      password: "securepassword",
      deviceId: "dev_eng_123",
    });

    const loginRes = await loginStudentUser({
      email: "engineer@studymax.app",
      password: "securepassword",
    });

    expect(loginRes.ok).toBe(true);
    expect(loginRes.user?.email).toBe("engineer@studymax.app");
    expect(loginRes.token).toBeDefined();

    // Wrong password check
    const badPass = await loginStudentUser({
      email: "engineer@studymax.app",
      password: "wrong",
    });
    expect(badPass.ok).toBe(false);
    expect(badPass.errorCode).toBe("WRONG_PASSWORD");

    // Profile lookup
    const profile = await getStudentProfile("dev_eng_123");
    expect(profile).toBeDefined();
    expect(profile?.email).toBe("engineer@studymax.app");
  });

  it("registers and logs in an OAuth student (e.g. Google) seamlessly", async () => {
    // 1. First-time registration via Google OAuth
    const googleReg = await loginOrRegisterOAuthStudent({
      email: "google.student@gmail.com",
      fullName: "طالب جوجل",
      avatarUrl: "https://lh3.googleusercontent.com/a/test-avatar",
      deviceId: "dev_google_phone_1",
    });

    expect(googleReg.ok).toBe(true);
    expect(googleReg.user).toBeDefined();
    expect(googleReg.user?.email).toBe("google.student@gmail.com");
    expect(googleReg.user?.fullName).toBe("طالب جوجل");
    expect(googleReg.user?.avatarUrl).toBe("https://lh3.googleusercontent.com/a/test-avatar");
    expect(googleReg.token).toBeDefined();

    // Verify token validity
    const verified = verifyUserToken(googleReg.token!);
    expect(verified.valid).toBe(true);
    expect(verified.email).toBe("google.student@gmail.com");

    // 2. Subsequent login with updated profile picture
    const googleLogin = await loginOrRegisterOAuthStudent({
      email: "google.student@gmail.com",
      fullName: "طالب جوجل المحدث",
      avatarUrl: "https://lh3.googleusercontent.com/a/updated-avatar",
      deviceId: "dev_google_phone_1",
    });

    expect(googleLogin.ok).toBe(true);
    expect(googleLogin.user?.email).toBe("google.student@gmail.com");
    expect(googleLogin.user?.avatarUrl).toBe("https://lh3.googleusercontent.com/a/updated-avatar");
    expect(googleLogin.token).toBeDefined();

    // 3. Profile verification
    const profile = await getStudentProfile("google.student@gmail.com");
    expect(profile).toBeDefined();
    expect(profile?.avatarUrl).toBe("https://lh3.googleusercontent.com/a/updated-avatar");
  });

  it("rejects invalid emails in OAuth registration", async () => {
    const res = await loginOrRegisterOAuthStudent({
      email: "not-an-email",
    });
    expect(res.ok).toBe(false);
    expect(res.errorCode).toBe("INVALID_INPUT");
  });

  it("restores and preserves student account upon server self-healing", async () => {
    const restored = await restoreOrUpsertUser({
      id: "usr_restored_abc123",
      email: "healed.student@ruvren.app",
      fullName: "طالب تم استعادته",
      isPro: true,
      proPlan: "semester",
    });

    expect(restored.id).toBe("usr_restored_abc123");
    expect(restored.email).toBe("healed.student@ruvren.app");
    expect(restored.isPro).toBe(true);
    expect(restored.proPlan).toBe("semester");

    const profile = await getStudentProfile("healed.student@ruvren.app");
    expect(profile).toBeDefined();
    expect(profile?.fullName).toBe("طالب تم استعادته");
    expect(profile?.isPro).toBe(true);
  });

  it("updates user display name and avatar via updateUserProfile", async () => {
    const registered = await registerStudentUser({
      email: "update.test@ruvren.app",
      fullName: "الاسم الأصلي",
      deviceId: "usr_update_profile_test",
    });
    expect(registered.ok).toBe(true);

    // 1. Update both name and avatar
    const updated = await updateUserProfile("usr_update_profile_test", {
      fullName: "الاسم الجديد",
      avatarUrl: "data:image/svg+xml;utf8,<svg></svg>",
    });
    expect(updated).toBeDefined();
    expect(updated?.fullName).toBe("الاسم الجديد");
    expect(updated?.avatarUrl).toBe("data:image/svg+xml;utf8,<svg></svg>");

    // 2. Remove avatar
    const avatarRemoved = await updateUserProfile("usr_update_profile_test", {
      avatarUrl: null,
    });
    expect(avatarRemoved).toBeDefined();
    expect(avatarRemoved?.avatarUrl).toBeNull();
    // Name remains unchanged
    expect(avatarRemoved?.fullName).toBe("الاسم الجديد");

    // 3. Verify changes persist in profile lookup
    const profile = await getStudentProfile("usr_update_profile_test");
    expect(profile?.fullName).toBe("الاسم الجديد");
    expect(profile?.avatarUrl).toBeNull();
  });

  describe("authenticateUserSession", () => {
    it("authenticates via valid bearer token", async () => {
      const token = signUserToken({ id: "usr_bearer_1", email: "bearer@test.com" });
      const auth = await authenticateUserSession(token, null);
      expect(auth.valid).toBe(true);
      expect(auth.userId).toBe("usr_bearer_1");
      expect(auth.email).toBe("bearer@test.com");
    });

    it("falls back to cookie token when bearer is invalid or undefined string", async () => {
      const validCookie = signUserToken({ id: "usr_cookie_1", email: "cookie@test.com" });
      const auth = await authenticateUserSession("undefined", validCookie);
      expect(auth.valid).toBe(true);
      expect(auth.userId).toBe("usr_cookie_1");
      expect(auth.email).toBe("cookie@test.com");
    });

    it("rejects a forged token even when its user identity matches a registered user", async () => {
      await registerStudentUser({
        email: "selfheal@test.com",
        fullName: "Self Heal User",
        deviceId: "usr_heal_1",
      });

      // Construct a token with an invalid signature
      const ts = Date.now();
      const forgedSigToken = `usr_heal_1:selfheal@test.com:${ts}:bad_signature_from_rotated_secret`;

      const auth = await authenticateUserSession(forgedSigToken, null);
      expect(auth.valid).toBe(false);
    });

    it("rejects invalid or unrecognized tokens", async () => {
      const auth = await authenticateUserSession("gibberish", "invalid_cookie");
      expect(auth.valid).toBe(false);
    });
  });
});
