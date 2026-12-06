"use client";

import { useState, useEffect, startTransition } from "react";
import { X, Lock, Mail, User as UserIcon, LogIn, UserPlus, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui";
import { useUserAuth } from "@/hooks/useUserAuth";
import { useAppStore } from "@/lib/store";
import { deviceIdentity } from "@/lib/sync";
import { showToast } from "@/components/toast";
import { cn } from "@/lib/utils";

export function GoogleIcon({ className = "h-4 w-4 shrink-0" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: "login" | "register";
}

export function AuthModal({ isOpen, onClose, initialTab = "login" }: AuthModalProps) {
  const lang = useAppStore((s) => s.lang);
  const { login, register } = useUserAuth();

  const [tab, setTab] = useState<"login" | "register">(initialTab);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState("");

  useEffect(() => {
    startTransition(() => {
      setTab(initialTab);
      setErrorMessage(null);
      setErrorCode(null);
    });
  }, [initialTab, isOpen]);

  useEffect(() => {
    try {
      const dev = deviceIdentity().id;
      startTransition(() => {
        setDeviceId(dev);
      });
    } catch {
      startTransition(() => {
        setDeviceId("local-device");
      });
    }
  }, []);

  if (!isOpen) return null;

  const handleGoogleSignIn = () => {
    setGoogleLoading(true);
    try {
      const returnUrl = typeof window !== "undefined" ? window.location.pathname + window.location.search : "/";
      const devId = deviceId || (typeof window !== "undefined" ? deviceIdentity().id : "");
      const params = new URLSearchParams({
        returnUrl,
        deviceId: devId,
      });
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = `/api/auth/google?${params.toString()}`;
    } catch {
      setGoogleLoading(false);
      setErrorMessage(lang === "ar" ? "فشل بدء تسجيل الدخول بواسطة Google" : "Failed to initiate Google sign in");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setErrorCode(null);

    if (!email.trim() || !email.includes("@")) {
      setErrorMessage(lang === "ar" ? "يرجى كتابة بريد إلكتروني صحيح" : "Please enter a valid email address");
      return;
    }

    if (tab === "register" && !fullName.trim()) {
      setErrorMessage(lang === "ar" ? "يرجى كتابة الاسم الكامل" : "Please enter your full name");
      return;
    }

    setLoading(true);
    try {
      if (tab === "login") {
        const result = await login({ email: email.trim(), password });
        if (!result.ok) {
          setErrorCode(result.errorCode || null);
          if (result.errorCode === "NOT_FOUND") {
            setErrorMessage(
              lang === "ar"
                ? "لم يتم العثور على حساب بهذا البريد. هل ترغب في إنشاء حساب جديد؟"
                : "No account found with this email. Would you like to create an account?"
            );
          } else if (result.errorCode === "WRONG_PASSWORD") {
            setErrorMessage(
              lang === "ar"
                ? "كلمة المرور غير صحيحة. يرجى المحاولة مرة أخرى."
                : "Incorrect password. Please check and try again."
            );
          } else if (result.errorCode === "BANNED") {
            setErrorMessage(
              lang === "ar"
                ? "تم تعطيل هذا الحساب. يرجى مراجعة الدعم الفني."
                : "This account has been suspended. Please contact support."
            );
          } else {
            setErrorMessage(result.error || (lang === "ar" ? "فشل تسجيل الدخول" : "Failed to log in"));
          }
        } else {
          showToast(lang === "ar" ? "مرحباً بك مجدداً! تم تسجيل الدخول بنجاح ✓" : "Welcome back! Logged in successfully ✓", "success");
          onClose();
        }
      } else {
        const result = await register({
          email: email.trim(),
          fullName: fullName.trim(),
          password,
        });
        if (!result.ok) {
          setErrorCode(result.errorCode || null);
          if (result.errorCode === "USER_EXISTS") {
            setErrorMessage(
              lang === "ar"
                ? "هذا البريد مسجل بالفعل في النظام. هل ترغب في تسجيل الدخول؟"
                : "An account with this email already exists. Would you like to log in?"
            );
          } else {
            setErrorMessage(result.error || (lang === "ar" ? "فشل إنشاء الحساب" : "Failed to create account"));
          }
        } else {
          showToast(lang === "ar" ? "تم إنشاء الحساب بنجاح 🎉" : "Account created successfully 🎉", "success");
          onClose();
        }
      }
    } catch {
      setErrorMessage(lang === "ar" ? "حدث خطأ غير متوقع في الاتصال" : "An unexpected connection error occurred");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim/75 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface-raised p-6 shadow-2xl animate-in zoom-in-95 duration-200">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 end-4 flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-surface text-muted-fg hover:text-fg hover:bg-surface-raised transition-colors"
        >
          <X size={16} />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 mb-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary border border-primary/20">
            {tab === "login" ? <LogIn size={20} /> : <UserPlus size={20} />}
          </div>
          <div>
            <h2 className="text-base font-bold text-fg tracking-tight">
              {tab === "login"
                ? lang === "ar" ? "تسجيل الدخول إلى Ruvren" : "Log In to Ruvren"
                : lang === "ar" ? "إنشاء حساب طالب جديد" : "Create Student Account"}
            </h2>
            <p className="text-xs text-muted-fg mt-0.5">
              {tab === "login"
                ? lang === "ar" ? "سجّل الدخول لحفظ تقدمك ومزامنة بطاقاتك" : "Log in to save your progress and sync cards"
                : lang === "ar" ? "أنشئ حسابك لحفظ بياناتك ومزامنتها بأمان" : "Create an account to securely save and sync your data"}
            </p>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex rounded-xl bg-surface p-1 border border-border mb-4">
          <button
            type="button"
            onClick={() => {
              setTab("login");
              setErrorMessage(null);
              setErrorCode(null);
            }}
            className={cn(
              "flex-1 py-2 text-xs font-bold rounded-lg transition-all text-center",
              tab === "login"
                ? "bg-primary text-primary-fg shadow-xs"
                : "text-muted-fg hover:text-fg"
            )}
          >
            {lang === "ar" ? "تسجيل الدخول" : "Log In"}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("register");
              setErrorMessage(null);
              setErrorCode(null);
            }}
            className={cn(
              "flex-1 py-2 text-xs font-bold rounded-lg transition-all text-center",
              tab === "register"
                ? "bg-primary text-primary-fg shadow-xs"
                : "text-muted-fg hover:text-fg"
            )}
          >
            {lang === "ar" ? "حساب جديد" : "Sign Up"}
          </button>
        </div>

        {/* Google One-Click Sign-In */}
        <div className="mb-4">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={googleLoading || loading}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-semibold text-fg shadow-xs transition-all hover:border-primary/50 hover:bg-surface-raised active:scale-[0.99] disabled:opacity-60 cursor-pointer"
          >
            {googleLoading ? (
              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            ) : (
              <GoogleIcon className="h-4 w-4 shrink-0" />
            )}
            <span>
              {tab === "login"
                ? lang === "ar" ? "المتابعة باستخدام Google" : "Continue with Google"
                : lang === "ar" ? "التسجيل باستخدام Google" : "Sign up with Google"}
            </span>
          </button>

          {/* Divider */}
          <div className="relative my-3.5 flex items-center justify-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border" />
            </div>
            <span className="relative bg-surface-raised px-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-fg">
              {lang === "ar" ? "أو باستخدام البريد الإلكتروني" : "Or with email"}
            </span>
          </div>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div className="mb-4 rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs text-danger space-y-2">
            <div className="flex items-center gap-2.5">
              <AlertCircle size={16} className="shrink-0" />
              <span>{errorMessage}</span>
            </div>
            {errorCode === "USER_EXISTS" && (
              <button
                type="button"
                onClick={() => {
                  setTab("login");
                  setErrorMessage(null);
                  setErrorCode(null);
                }}
                className="w-full mt-1.5 py-1.5 px-3 rounded-lg bg-primary text-primary-fg font-medium hover:opacity-90 transition-opacity text-center cursor-pointer shadow-xs"
              >
                {lang === "ar" ? "الانتقال لتسجيل الدخول الآن ←" : "Switch to Log In now →"}
              </button>
            )}
            {errorCode === "NOT_FOUND" && (
              <button
                type="button"
                onClick={() => {
                  setTab("register");
                  setErrorMessage(null);
                  setErrorCode(null);
                }}
                className="w-full mt-1.5 py-1.5 px-3 rounded-lg bg-primary text-primary-fg font-medium hover:opacity-90 transition-opacity text-center cursor-pointer shadow-xs"
              >
                {lang === "ar" ? "إنشاء حساب جديد الآن ←" : "Create a new account now →"}
              </button>
            )}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-3">
          {tab === "register" && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-fg">
                {lang === "ar" ? "الاسم الكامل / اسم الطالب" : "Full Name"}
              </label>
              <div className="relative">
                <UserIcon size={16} className="absolute start-3 top-3 text-muted-fg" />
                <input
                  type="text"
                  required
                  placeholder={lang === "ar" ? "مثال: أحمد مصطفى" : "e.g. John Doe"}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface py-2.5 ps-9 pe-3 text-xs text-fg placeholder:text-muted-fg/50 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-fg">
              {lang === "ar" ? "البريد الإلكتروني" : "Email Address"}
            </label>
            <div className="relative">
              <Mail size={16} className="absolute start-3 top-3 text-muted-fg" />
              <input
                type="email"
                required
                placeholder="student@university.edu.eg"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface py-2.5 ps-9 pe-3 text-xs text-fg placeholder:text-muted-fg/50 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-fg">
                {lang === "ar" ? "كلمة المرور" : "Password"}
              </label>
              <span className="text-[10px] text-muted-fg">
                {lang === "ar" ? "(اختيارية للمرونة)" : "(Optional)"}
              </span>
            </div>
            <div className="relative">
              <Lock size={16} className="absolute start-3 top-3 text-muted-fg" />
              <input
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface py-2.5 ps-9 pe-3 text-xs text-fg placeholder:text-muted-fg/50 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors"
              />
            </div>
          </div>

          {/* Submit Button */}
          <Button
            type="submit"
            variant="primary"
            disabled={loading}
            className="w-full py-2.5 text-xs font-bold gap-2 mt-2"
          >
            {loading ? (
              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : tab === "login" ? (
              <>
                <LogIn size={15} />
                <span>{lang === "ar" ? "تسجيل الدخول" : "Log In"}</span>
              </>
            ) : (
              <>
                <UserPlus size={15} />
                <span>{lang === "ar" ? "إنشاء حساب جديد" : "Create Account"}</span>
              </>
            )}
          </Button>
        </form>

        {/* Footer switch prompt */}
        <div className="mt-4 text-center">
          <p className="text-xs text-muted-fg">
            {tab === "login" ? (
              <>
                {lang === "ar" ? "ليس لديك حساب بعد؟ " : "Don't have an account? "}
                <button
                  type="button"
                  onClick={() => setTab("register")}
                  className="font-bold text-primary hover:underline"
                >
                  {lang === "ar" ? "إنشاء حساب مجاني" : "Create one for free"}
                </button>
              </>
            ) : (
              <>
                {lang === "ar" ? "لديك حساب بالفعل؟ " : "Already have an account? "}
                <button
                  type="button"
                  onClick={() => setTab("login")}
                  className="font-bold text-primary hover:underline"
                >
                  {lang === "ar" ? "تسجيل الدخول" : "Log In"}
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Global Host for Auth Modal mounted at root layout
 */
export function AuthModalHost() {
  const [isOpen, setIsOpen] = useState(false);
  const [tab, setTab] = useState<"login" | "register">("login");

  useEffect(() => {
    const handleOpen = (e: Event) => {
      const customEvent = e as CustomEvent<{ tab?: "login" | "register" }>;
      if (customEvent.detail?.tab) {
        setTab(customEvent.detail.tab);
      }
      setIsOpen(true);
    };
    const handleClose = () => setIsOpen(false);

    window.addEventListener("ruvren:open_auth_modal", handleOpen);
    window.addEventListener("ruvren:close_auth_modal", handleClose);
    return () => {
      window.removeEventListener("ruvren:open_auth_modal", handleOpen);
      window.removeEventListener("ruvren:close_auth_modal", handleClose);
    };
  }, []);

  if (!isOpen) return null;

  return <AuthModal isOpen={isOpen} onClose={() => setIsOpen(false)} initialTab={tab} />;
}
