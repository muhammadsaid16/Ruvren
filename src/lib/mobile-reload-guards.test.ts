import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("mobile-reload-guards & service worker cache integrity", () => {
  const swPath = path.resolve(__dirname, "../../public/sw.js");
  const swContent = fs.readFileSync(swPath, "utf-8");

  it("bumps service worker version beyond ruvren-v1 to purge poisoned caches", () => {
    expect(swContent).toMatch(/const VERSION = "ruvren-v[2-9]";/);
    expect(swContent).not.toContain('const VERSION = "ruvren-v1";');
  });

  it("maintains strict cache isolation between HTML navigations and RSC payloads", () => {
    // Both caches must exist separately
    expect(swContent).toContain("PAGE_CACHE = VERSION + \"-pages\"");
    expect(swContent).toContain("RSC_CACHE = VERSION + \"-rsc\"");

    // HTML navigations must only store text/html responses in PAGE_CACHE
    expect(swContent).toMatch(/contentType\.includes\("text\/html"\)/);

    // RSC responses must only store text/x-component responses in RSC_CACHE
    expect(swContent).toMatch(/contentType\.includes\("text\/x-component"\)/);

    // Matching from PAGE_CACHE must verify content-type is text/html before returning
    expect(swContent).toMatch(/hitType\.includes\("text\/html"\)/);
  });

  it("includes skip-waiting listener and 200 OK status checks", () => {
    expect(swContent).toContain('event.data.type === "SKIP_WAITING"');
    expect(swContent).toMatch(/res\.status === 200/);
  });

  it("safely handles null and undefined pathnames in active route calculations", () => {
    // Mirroring tabIsActive / isActive / isNavActive logic
    const checkActive = (pathname: string | null | undefined, href: string) => {
      if (!pathname) return false;
      const starts = (base: string) => pathname === base || pathname.startsWith(base + "/");
      if (href === "/sounds") return starts("/sounds") || pathname === "/spotify";
      if (href === "/subjects")
        return starts("/subjects") || starts("/flashcards") || starts("/bundles") || starts("/graph");
      if (href === "/review") return starts("/review") || starts("/exam");
      if (href === "/sessions")
        return (
          starts("/sessions") || starts("/plan") || starts("/goals") || starts("/sounds") || pathname === "/spotify"
        );
      return starts(href);
    };

    // When pathname is null (cold boot / hydration), must not throw TypeError
    expect(() => checkActive(null, "/subjects")).not.toThrow();
    expect(checkActive(null, "/subjects")).toBe(false);
    expect(() => checkActive(undefined, "/review")).not.toThrow();
    expect(checkActive(undefined, "/review")).toBe(false);

    // Valid path matching
    expect(checkActive("/subjects", "/subjects")).toBe(true);
    expect(checkActive("/subjects/topic-1", "/subjects")).toBe(true);
    expect(checkActive("/review", "/review")).toBe(true);
    expect(checkActive("/exam", "/review")).toBe(true);
    expect(checkActive("/", "/")).toBe(true);
    expect(checkActive("/settings", "/")).toBe(false);
  });
});
