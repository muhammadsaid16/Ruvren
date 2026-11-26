import "fake-indexeddb/auto";

// Unit tests must never touch a real database: `admin-data.ts` switches to
// Postgres whenever DATABASE_URL (or a Postgres alias) is set, and Vite loads
// `.env.local` into the test process — so a locally configured Neon URL would
// otherwise make the suite create/delete rows in the real DB. Force file mode.
for (const key of ["DATABASE_URL", "POSTGRES_PRISMA_URL", "POSTGRES_URL", "DIRECT_URL"]) {
  delete process.env[key];
}

// Node test env has no localStorage — the pomodoro engine persists its active
// session there. Provide a minimal in-memory shim (only when absent).
if (typeof globalThis.localStorage === "undefined") {
  let store: Record<string, string> = {};
  const shim = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = String(v);
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      store = {};
    },
    key: (i: number) => Object.keys(store)[i] ?? null,
    get length() {
      return Object.keys(store).length;
    },
  };
  Object.defineProperty(globalThis, "localStorage", { value: shim, configurable: true });
}
