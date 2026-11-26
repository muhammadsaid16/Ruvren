"use client";
import { STORAGE_KEYS } from "@/lib/storage-keys";

import { useState, useEffect, useCallback, startTransition } from "react";
import { deviceIdentity } from "@/lib/sync";
import { setProActive, isGracePeriodActive, type ProPlanId } from "@/lib/pro";
import { showToast } from "@/components/toast";
import { getDexieSetting, setDexieSetting, removeDexieSetting } from "@/lib/dexie-storage";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  isPro: boolean;
  proPlan: string | null;
  proExpiresAt: string | null;
  isBanned: boolean;
  dailyAiCount: number;
  referralSource?: string | null;
  createdAt: string;
  ordersCount?: number;
}

export interface GuestProfile {
  fullName: string;
  avatarUrl: string | null;
}

export const DEFAULT_GUEST_PROFILE: GuestProfile = {
  fullName: "طالب مجتهد",
  avatarUrl: null,
};

const USER_SESSION_KEY = STORAGE_KEYS.userSession;
const USER_TOKEN_KEY = STORAGE_KEYS.userToken;

/**
 * Trigger opening the Auth modal from anywhere in the application
 */
export function triggerAuthModal(tab: "login" | "register" = "login") {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("ruvren:open_auth_modal", {
        detail: { tab },
      })
    );
  }
}

export function useUserAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [guestProfile, setGuestProfile] = useState<GuestProfile>(DEFAULT_GUEST_PROFILE);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<"login" | "register">("login");

  const syncUserState = useCallback(() => {
    try {
      if (typeof window === "undefined") return;

      // Sync guest profile
      const rawGuest = localStorage.getItem(STORAGE_KEYS.guestProfile);
      if (rawGuest) {
        try {
          const parsedGuest = JSON.parse(rawGuest);
          startTransition(() => {
            setGuestProfile({
              fullName:
                typeof parsedGuest.fullName === "string" && parsedGuest.fullName.trim()
                  ? parsedGuest.fullName.trim()
                  : DEFAULT_GUEST_PROFILE.fullName,
              avatarUrl: parsedGuest.avatarUrl || null,
            });
          });
        } catch {}
      } else {
        getDexieSetting<GuestProfile>(STORAGE_KEYS.guestProfile)
          .then((dexieGuest) => {
            if (dexieGuest) {
              try {
                localStorage.setItem(STORAGE_KEYS.guestProfile, JSON.stringify(dexieGuest));
              } catch {}
              startTransition(() => {
                setGuestProfile(dexieGuest);
              });
            }
          })
          .catch(() => {});
      }

      const raw = localStorage.getItem(USER_SESSION_KEY);
      if (raw) {
        const parsed: AuthUser = JSON.parse(raw);
        startTransition(() => {
          setUser(parsed);
          setIsLoading(false);
        });
        // Sync Pro tier if account is Pro
        if (parsed.isPro && parsed.proPlan) {
          setProActive(true, parsed.proPlan as ProPlanId);
        } else if (!parsed.isPro && !isGracePeriodActive()) {
          setProActive(false);
        }
      } else {
        // Fallback to Dexie IndexedDB (solves mobile phone refreshes where localStorage is wiped)
        getDexieSetting<AuthUser>(USER_SESSION_KEY).then((dexieUser) => {
          if (dexieUser) {
            try {
              localStorage.setItem(USER_SESSION_KEY, JSON.stringify(dexieUser));
            } catch {}
            startTransition(() => {
              setUser(dexieUser);
              setIsLoading(false);
            });
            if (dexieUser.isPro && dexieUser.proPlan) {
              setProActive(true, dexieUser.proPlan as ProPlanId);
            }
          } else {
            startTransition(() => {
              setUser(null);
              setIsLoading(false);
            });
          }
        }).catch(() => {
          startTransition(() => {
            setUser(null);
            setIsLoading(false);
          });
        });
      }
    } catch {
      startTransition(() => {
        setUser(null);
        setIsLoading(false);
      });
    }
  }, []);

  /**
   * Drop the local session when the server says the account is suspended.
   * Clearing a cookie server-side is not enough — this hook hydrates from
   * localStorage/Dexie, so the cached copy has to go too, or the UI keeps
   * behaving as though the user were signed in.
   */
  const clearLocalSession = useCallback(() => {
    if (typeof window === "undefined") return;
    localStorage.removeItem(USER_SESSION_KEY);
    localStorage.removeItem(USER_TOKEN_KEY);
    removeDexieSetting(USER_SESSION_KEY).catch(() => {});
    removeDexieSetting(USER_TOKEN_KEY).catch(() => {});
    setProActive(false);
    setUser(null);
    window.dispatchEvent(new CustomEvent("ruvren:user_updated"));
  }, []);

  useEffect(() => {
    syncUserState();

    // Fetch authoritative server profile on boot to pick up admin upgrades / status changes
    if (typeof window !== "undefined") {
      const rawToken = localStorage.getItem(USER_TOKEN_KEY);
      const token = rawToken && rawToken !== "undefined" && rawToken !== "null" ? rawToken : null;
      const rawUser = localStorage.getItem(USER_SESSION_KEY);

      if (token || rawUser) {
        fetch("/api/auth/me", {
          credentials: "same-origin",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
          .then((r) => r.json().catch(() => null))
          .then((data) => {
            if (data?.errorCode === "BANNED") {
              clearLocalSession();
              showToast("تم تعطيل هذا الحساب. يرجى مراجعة الدعم الفني.", "danger");
            } else if (data?.ok && data.user) {
              const fresh: AuthUser = data.user;
              localStorage.setItem(USER_SESSION_KEY, JSON.stringify(fresh));
              setDexieSetting(USER_SESSION_KEY, fresh).catch(() => {});
              if (data.token) {
                localStorage.setItem(USER_TOKEN_KEY, data.token);
                setDexieSetting(USER_TOKEN_KEY, data.token).catch(() => {});
              }
              setUser(fresh);
              if (fresh.isPro && fresh.proPlan) {
                setProActive(true, fresh.proPlan as ProPlanId);
              } else if (!fresh.isPro && !isGracePeriodActive()) {
                setProActive(false);
              }
            } else if (data && !data.ok && data.error === "Invalid token") {
              localStorage.removeItem(USER_TOKEN_KEY);
              removeDexieSetting(USER_TOKEN_KEY).catch(() => {});
            }
          })
          .catch(() => {});
      }
    }

    const onUserUpdated = () => syncUserState();
    const onStorage = (e: StorageEvent) => {
      if (e.key === USER_SESSION_KEY || e.key === STORAGE_KEYS.guestProfile) {
        syncUserState();
      }
    };

    window.addEventListener("ruvren:user_updated", onUserUpdated);
    window.addEventListener("storage", onStorage);

    return () => {
      window.removeEventListener("ruvren:user_updated", onUserUpdated);
      window.removeEventListener("storage", onStorage);
    };
  }, [syncUserState, clearLocalSession]);

  // Handle Google OAuth callback parameters on page mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const urlParams = new URLSearchParams(window.location.search);
    const authSuccess = urlParams.get("auth_success");
    const authError = urlParams.get("auth_error");
    const token = urlParams.get("token");

    if (authSuccess === "google") {
      if (token) {
        localStorage.setItem(USER_TOKEN_KEY, token);
        setDexieSetting(USER_TOKEN_KEY, token).catch(() => {});
      }
      fetch("/api/auth/me", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
        .then((r) => r.json())
        .then((data) => {
          if (data.ok && data.user) {
            const u: AuthUser = data.user;
            localStorage.setItem(USER_SESSION_KEY, JSON.stringify(u));
            setDexieSetting(USER_SESSION_KEY, u).catch(() => {});
            setUser(u);
            if (u.isPro && u.proPlan) {
              setProActive(true, u.proPlan as ProPlanId);
            }
            window.dispatchEvent(new CustomEvent("ruvren:user_updated"));
            window.dispatchEvent(new CustomEvent("ruvren:pro_updated"));
            showToast(
              `مرحباً بك مجدداً ${u.fullName || ""}! تم تسجيل الدخول بواسطة Google بنجاح 🎉`,
              "success"
            );
          }
        })
        .catch(() => {});

      urlParams.delete("auth_success");
      urlParams.delete("token");
      const cleanSearch = urlParams.toString();
      const cleanUrl = window.location.pathname + (cleanSearch ? `?${cleanSearch}` : "");
      window.history.replaceState({}, "", cleanUrl);
    } else if (authError) {
      const msgs: Record<string, string> = {
        access_denied: "تم إلغاء تسجيل الدخول باستخدام Google.",
        google_oauth_misconfigured: "إعدادات Google OAuth غير مكتملة في الخادم.",
        token_exchange_failed: "فشل استبدال رمز Google. يرجى المحاولة لاحقاً.",
        profile_fetch_failed: "تعذر جلب ملف المستخدم من Google.",
        BANNED: "تم تعطيل هذا الحساب. يرجى مراجعة الدعم الفني.",
      };
      showToast(msgs[authError] || "فشل تسجيل الدخول بواسطة Google", "danger");
      urlParams.delete("auth_error");
      const cleanSearch = urlParams.toString();
      const cleanUrl = window.location.pathname + (cleanSearch ? `?${cleanSearch}` : "");
      window.history.replaceState({}, "", cleanUrl);
    }
  }, []);

  const openAuthModal = useCallback((tab: "login" | "register" = "login") => {
    setAuthModalTab(tab);
    setIsAuthModalOpen(true);
    triggerAuthModal(tab);
  }, []);

  const closeAuthModal = useCallback(() => {
    setIsAuthModalOpen(false);
  }, []);

  const login = useCallback(
    async (params: { email: string; password?: string }): Promise<{ ok: boolean; error?: string; errorCode?: string }> => {
      try {
        let deviceId = "";
        try {
          deviceId = deviceIdentity().id;
        } catch {}

        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: params.email,
            password: params.password,
            deviceId,
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.ok) {
          return { ok: false, error: data.error || "Failed to log in", errorCode: data.errorCode };
        }

        const loggedUser: AuthUser = data.user;
        if (typeof window !== "undefined") {
          localStorage.setItem(USER_SESSION_KEY, JSON.stringify(loggedUser));
          setDexieSetting(USER_SESSION_KEY, loggedUser).catch(() => {});
          if (data.token) {
            localStorage.setItem(USER_TOKEN_KEY, data.token);
            setDexieSetting(USER_TOKEN_KEY, data.token).catch(() => {});
          }
          if (loggedUser.isPro && loggedUser.proPlan) {
            setProActive(true, loggedUser.proPlan as ProPlanId);
          } else if (!loggedUser.isPro && !isGracePeriodActive()) {
            setProActive(false);
          }
          window.dispatchEvent(new CustomEvent("ruvren:user_updated"));
          window.dispatchEvent(new CustomEvent("ruvren:pro_updated"));
        }

        setUser(loggedUser);
        setIsAuthModalOpen(false);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "Connection error" };
      }
    },
    []
  );

  const register = useCallback(
    async (params: { email: string; fullName: string; password?: string }): Promise<{ ok: boolean; error?: string; errorCode?: string }> => {
      try {
        let deviceId = "";
        try {
          deviceId = deviceIdentity().id;
        } catch {}

        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: params.email,
            fullName: params.fullName,
            password: params.password,
            deviceId,
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.ok) {
          return { ok: false, error: data.error || "Failed to create account", errorCode: data.errorCode };
        }

        const registeredUser: AuthUser = data.user;
        if (typeof window !== "undefined") {
          localStorage.setItem(USER_SESSION_KEY, JSON.stringify(registeredUser));
          setDexieSetting(USER_SESSION_KEY, registeredUser).catch(() => {});
          if (data.token) {
            localStorage.setItem(USER_TOKEN_KEY, data.token);
            setDexieSetting(USER_TOKEN_KEY, data.token).catch(() => {});
          }
          if (!registeredUser.isPro && !isGracePeriodActive()) {
            setProActive(false);
          }
          window.dispatchEvent(new CustomEvent("ruvren:user_updated"));
          window.dispatchEvent(new CustomEvent("ruvren:pro_updated"));
        }

        setUser(registeredUser);
        setIsAuthModalOpen(false);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "Connection error" };
      }
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    } catch {}

    if (typeof window !== "undefined") {
      localStorage.removeItem(USER_SESSION_KEY);
      localStorage.removeItem(USER_TOKEN_KEY);
      localStorage.removeItem(STORAGE_KEYS.pendingOrderId);
      localStorage.removeItem(STORAGE_KEYS.pendingPlanId);
      localStorage.removeItem(STORAGE_KEYS.gracePeriodExpires);
      removeDexieSetting(USER_SESSION_KEY).catch(() => {});
      removeDexieSetting(USER_TOKEN_KEY).catch(() => {});
      setProActive(false);
      window.dispatchEvent(new CustomEvent("ruvren:user_updated"));
      window.dispatchEvent(new CustomEvent("ruvren:pro_updated"));
    }

    setUser(null);
    showToast("تم تسجيل الخروج بنجاح 👋", "info");
  }, []);

  // Keep server in sync with authenticated client user session (self-healing after website update)
  useEffect(() => {
    if (!user || typeof window === "undefined") return;
    const rawToken = localStorage.getItem(USER_TOKEN_KEY);
    const token = rawToken && rawToken !== "undefined" && rawToken !== "null" ? rawToken : null;
    if (!token) return;

    const timer = setTimeout(() => {
      fetch("/api/auth/me", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, user }),
      })
        .then((res) => res.json().catch(() => null))
        .then((data) => {
          // The server answers with the authoritative account. If it reports a
          // ban, stop pretending the session is valid.
          if (data?.errorCode === "BANNED") {
            clearLocalSession();
            showToast("تم تعطيل هذا الحساب. يرجى مراجعة الدعم الفني.", "danger");
          } else if (data?.ok && data.token) {
            localStorage.setItem(USER_TOKEN_KEY, data.token);
            setDexieSetting(USER_TOKEN_KEY, data.token).catch(() => {});
          }
        })
        .catch(() => {});
    }, 1500);

    return () => clearTimeout(timer);
  }, [user, clearLocalSession]);

  const refreshUser = useCallback(async () => {
    if (!user) return;
    try {
      const rawToken = typeof window !== "undefined" ? localStorage.getItem(USER_TOKEN_KEY) : null;
      const token = rawToken && rawToken !== "undefined" && rawToken !== "null" ? rawToken : null;
      let clientHeader = "";
      try {
        clientHeader = btoa(unescape(encodeURIComponent(JSON.stringify(user))));
      } catch {}

      const res = await fetch(
        `/api/auth/me?id=${encodeURIComponent(user.id)}&email=${encodeURIComponent(user.email)}`,
        {
          credentials: "same-origin",
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(clientHeader ? { "x-client-session": clientHeader } : {}),
          },
        }
      );
      const data = await res.json().catch(() => null);

      if (data?.errorCode === "BANNED") {
        clearLocalSession();
        showToast("تم تعطيل هذا الحساب. يرجى مراجعة الدعم الفني.", "danger");
        return;
      }

      if (res.ok && data?.ok && data.user) {
        const fresh: AuthUser = data.user;
        localStorage.setItem(USER_SESSION_KEY, JSON.stringify(fresh));
        setDexieSetting(USER_SESSION_KEY, fresh).catch(() => {});
        if (data.token) {
          localStorage.setItem(USER_TOKEN_KEY, data.token);
          setDexieSetting(USER_TOKEN_KEY, data.token).catch(() => {});
        }
        if (fresh.isPro && fresh.proPlan) {
          setProActive(true, fresh.proPlan as ProPlanId);
        } else if (!fresh.isPro) {
          setProActive(false);
        }
        setUser(fresh);
        window.dispatchEvent(new CustomEvent("ruvren:user_updated"));
        window.dispatchEvent(new CustomEvent("ruvren:pro_updated"));
      }
    } catch {}
  }, [user, clearLocalSession]);

  /**
   * Update student profile (display name and/or avatar).
   * Works seamlessly whether logged in (via API) or guest (via local storage).
   */
  const updateProfile = useCallback(
    async (params: {
      fullName?: string;
      avatarUrl?: string | null;
    }): Promise<{ ok: boolean; error?: string }> => {
      try {
        if (user) {
          const rawToken = typeof window !== "undefined" ? localStorage.getItem(USER_TOKEN_KEY) : null;
          const token = rawToken && rawToken !== "undefined" && rawToken !== "null" ? rawToken : null;
          const res = await fetch("/api/auth/me", {
            method: "PATCH",
            credentials: "same-origin",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify(params),
          });

          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok) {
            return { ok: false, error: data.error || "فشل تحديث البيانات في الخادم" };
          }

          const updatedUser: AuthUser = data.user;
          if (typeof window !== "undefined") {
            localStorage.setItem(USER_SESSION_KEY, JSON.stringify(updatedUser));
            setDexieSetting(USER_SESSION_KEY, updatedUser).catch(() => {});
            if (data.token) {
              localStorage.setItem(USER_TOKEN_KEY, data.token);
              setDexieSetting(USER_TOKEN_KEY, data.token).catch(() => {});
            }
            window.dispatchEvent(new CustomEvent("ruvren:user_updated"));
          }
          setUser(updatedUser);
          return { ok: true };
        } else {
          // Guest mode profile update
          const newName =
            params.fullName !== undefined
              ? (params.fullName.trim() || DEFAULT_GUEST_PROFILE.fullName)
              : guestProfile.fullName;
          const newAvatar =
            params.avatarUrl !== undefined ? params.avatarUrl : guestProfile.avatarUrl;

          const updatedGuest: GuestProfile = {
            fullName: newName,
            avatarUrl: newAvatar,
          };

          if (typeof window !== "undefined") {
            localStorage.setItem(STORAGE_KEYS.guestProfile, JSON.stringify(updatedGuest));
            setDexieSetting(STORAGE_KEYS.guestProfile, updatedGuest).catch(() => {});
            window.dispatchEvent(new CustomEvent("ruvren:user_updated"));
          }
          setGuestProfile(updatedGuest);
          return { ok: true };
        }
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "حدث خطأ أثناء حفظ الملف الشخصي",
        };
      }
    },
    [user, guestProfile]
  );

  const profile = {
    fullName: (user?.fullName && user.fullName.trim()) || guestProfile.fullName || DEFAULT_GUEST_PROFILE.fullName,
    avatarUrl: user ? (user.avatarUrl || null) : (guestProfile.avatarUrl || null),
    email: user?.email || null,
    isGuest: !user,
  };

  return {
    user,
    profile,
    guestProfile,
    isLoading,
    isLoggedIn: !!user,
    isAuthModalOpen,
    authModalTab,
    setAuthModalTab,
    openAuthModal,
    closeAuthModal,
    login,
    register,
    logout,
    refreshUser,
    updateProfile,
  };
}
