/* Theme visual audit (v2, 12 themes) — screenshots + programmatic checks.
 *
 * For every page x every theme it:
 *   1) seeds localStorage `study-prefs` so the no-flash script in app/layout.tsx
 *      resolves the theme the same way production does (setting the DOM
 *      attribute alone can be re-overridden by the Zustand store after hydration),
 *   2) screenshots full-page to _e2e/screenshots-v2/<theme>/<page>.png,
 *   3) records the resolved --color-* token map, body bg, WCAG-AA text-contrast
 *      failures, horizontal overflow, and invisible text (fg ~ bg),
 *   4) flags themes whose resolved canvas/accent collapse onto another theme —
 *      the "8 identical dark swatches" class of bug.
 *
 * Run against a built server:  npm run build && npm run start -- -p 3457
 * then:                        node _e2e/_theme-sweep.cjs
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.env.E2E_BASE_URL || "http://localhost:3457";
const OUT = path.join(__dirname, "screenshots-v2");
const REPORT = path.join(__dirname, "audit-v2.json");

const THEMES = [
  "aurora", "midnight", "nebula", "matrix", "ember", "rosewood",
  "cyberpunk", "arctic", "sandstone", "mono", "light", "paper",
];

// Expected canvas per theme, read from globals.css: the 9 brand-dark themes
// inherit the @theme default ramp, mono/light/paper override it.
const THEME_BG = {
  aurora: "#0B1326", midnight: "#080C1E", nebula: "#150C24", matrix: "#04140D",
  ember: "#1C0F07", rosewood: "#1E0C17", cyberpunk: "#141306", arctic: "#06141D",
  sandstone: "#1B150E", mono: "#09090B", light: "#F8FAFC", paper: "#FAF7F2",
};

// Companion foreground per theme
const THEME_FG = {
  aurora: "#F8FAFC", midnight: "#F8FAFC", nebula: "#FAF8FC", matrix: "#F5FCF8",
  ember: "#FCFAF8", rosewood: "#FCF8FA", cyberpunk: "#FAF9F5", arctic: "#F6FAFC",
  sandstone: "#FAF8F5", mono: "#FAFAFA", light: "#0F172A", paper: "#292018",
};

const PAGES = [
  ["dashboard", "/"],
  ["subjects", "/subjects"],
  ["notes", "/notes"],
  ["sessions", "/sessions"],
  ["review", "/review"],
  ["stats", "/stats"],
  ["plan", "/plan"],
  ["settings", "/settings"],
];

const TOKENS = [
  "--color-bg", "--color-surface", "--color-surface-raised", "--color-muted",
  "--color-fg", "--color-muted-fg", "--color-outline", "--color-border",
  "--color-primary", "--color-primary-container", "--color-on-primary-container",
  "--color-accent", "--color-accent-fg", "--color-accent-soft",
  "--color-secondary", "--color-tertiary", "--color-error", "--color-danger",
  "--color-info", "--color-on-color", "--color-glass",
];


// ─── in-page probe: serialized into the browser, must be self-contained ──
function probe(tokenList) {
  const parse = (str) => {
    const m = String(str).match(/rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
    return m ? [+m[1], +m[2], +m[3]] : null;
  };
  // Must capture the OPTIONAL 4th channel only: a bare rgb(r,g,b) has no alpha,
  // and a greedy pattern would happily read the BLUE channel as alpha (returning
  // 59 for rgb(30, 41, 59)), which then blew every blend out of the 0-255 range.
  const alphaOf = (str) => {
    const m = String(str).match(
      /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/,
    );
    if (!m) return 1;
    return m[4] === undefined ? 1 : Math.min(1, Math.max(0, parseFloat(m[4])));
  };
  // Tokens are hex in globals.css but computed styles come back as rgb().
  const parseAny = (str) => {
    const s = String(str).trim();
    if (s.startsWith("#")) {
      const h = s.slice(1);
      const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
      return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
    }
    return parse(s);
  };
  const blend = (over, under, a) =>
    over.map((c, i) => Math.max(0, Math.min(255, Math.round(c * a + under[i] * (1 - a)))));
  const lum = (rgb) => {
    const [r, g, b] = rgb.map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const l1 = lum(a), l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  // An absolutely-positioned sibling that fully covers this element sits BEHIND it
  // (e.g. the active pill in a segmented control: `motion.span` + `span`). It is
  // what the text really paints on, but it is not an ancestor, so walking up
  // alone would compare the label against the card instead of the pill.
  const covers = (a, b) =>
    a.left <= b.left + 2 && a.top <= b.top + 2 && a.right >= b.right - 2 && a.bottom >= b.bottom - 2;
  const coveringSibling = (el) => {
    const parent = el.parentElement;
    if (!parent) return null;
    const rect = el.getBoundingClientRect();
    let found = null;
    for (const sib of parent.children) {
      if (sib === el) continue;
      const cs = getComputedStyle(sib);
      if (cs.position !== "absolute" && cs.position !== "fixed") continue;
      if (covers(sib.getBoundingClientRect(), rect)) found = sib;
    }
    return found;
  };

  // A background can be a gradient (background-image), which getComputedStyle
  // reports as `background-color: transparent`. Average the gradient stops to
  // approximate what sits behind the text.
  const gradientColor = (image) => {
    if (!image || image === "none") return null;
    const stops = [];
    for (const m of image.matchAll(/rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/g)) {
      stops.push([+m[1], +m[2], +m[3]]);
    }
    for (const m of image.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) {
      stops.push(parseAny(`#${m[1]}`));
    }
    if (!stops.length) return null;
    return [0, 1, 2].map((i) => Math.round(stops.reduce((s, c) => s + c[i], 0) / stops.length));
  };

  // composited effective background: blend translucent ancestors over the canvas
  const effBg = (el) => {
    let acc = null;
    const absorb = (node) => {
      if (!node || node === document.documentElement) return;
      const cs = getComputedStyle(node);
      let rgb = parse(cs.backgroundColor);
      let a = alphaOf(cs.backgroundColor);
      if (!rgb || a <= 0.02) {
        rgb = gradientColor(cs.backgroundImage);
        a = rgb ? 1 : 0;
      }
      if (!rgb || a <= 0.02) return;
      acc = acc === null ? { rgb, a } : { rgb: blend(rgb, acc.rgb, a), a: a + acc.a * (1 - a) };
    };

    const sib = coveringSibling(el);
    if (sib) absorb(sib);
    if (!acc || acc.a < 0.98) {
      let node = el;
      while (node && node !== document.documentElement && (!acc || acc.a < 0.98)) {
        absorb(node);
        node = node.parentElement;
      }
    }
    // Canvas fallback. document.body is transparent whenever a wallpaper is active
    // (html[data-wallpaper-active="true"] body { background: transparent }), so the
    // real canvas comes from the --color-bg token, not from body.
    const canvasRaw = getComputedStyle(document.documentElement).getPropertyValue("--color-bg").trim();
    const canvas = parseAny(canvasRaw) || [11, 18, 32];
    return acc ? blend(acc.rgb, canvas, acc.a) : canvas;
  };

  const root = getComputedStyle(document.documentElement);
  const tokens = {};
  for (const t of tokenList) tokens[t] = root.getPropertyValue(t).trim();

  const vw = document.documentElement.clientWidth;
  const lowContrast = [], overflow = [], invisible = [];
  const seenOverflow = new Set();
  let textNodes = 0;

  const els = document.querySelectorAll("h1,h2,h3,h4,p,span,a,button,label,li,td,th,summary,div");
  for (const el of els) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;

    if (rect.right > vw + 2 && rect.width > 10) {
      const key = el.tagName + "|" + Math.round(rect.right);
      if (!seenOverflow.has(key)) {
        seenOverflow.add(key);
        overflow.push({ tag: el.tagName, cls: String(el.className || "").slice(0, 70), right: Math.round(rect.right), vw });
      }
    }

    // Only measure elements that render their OWN text node. A container inherits
    // its colour but paints nothing, which produced false "invisible text" hits
    // (e.g. the theme-picker buttons, whose label span sets its own colour).
    const txt = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .join(" ")
      .trim();
    if (!txt) continue;
    textNodes++;
    const cs = getComputedStyle(el);
    const fg = parse(cs.color);
    if (!fg) continue;
    const bg = effBg(el);
    const ratio = contrast(fg, bg);
    const fs = parseFloat(cs.fontSize);
    if (ratio < 4.5 && rect.width > 20 && fs >= 11) {
      lowContrast.push({
        text: txt.slice(0, 34), ratio: +ratio.toFixed(2), fg: cs.color,
        bg: `rgb(${bg.join(", ")})`, fs, cls: String(el.className || "").slice(0, 70),
      });
    }
    if (ratio < 1.25) invisible.push({ text: txt.slice(0, 34), ratio: +ratio.toFixed(2), fg: cs.color });
  }

  return {
    bodyBg: getComputedStyle(document.body).backgroundColor,
    htmlBg: getComputedStyle(document.documentElement).backgroundColor,
    wallpaper: document.documentElement.getAttribute("data-wallpaper-active"),
    resolvedTheme: document.documentElement.getAttribute("data-theme"),
    tokens,
    lowContrast: lowContrast.slice(0, 12),
    overflow: overflow.slice(0, 8),
    invisible: invisible.slice(0, 8),
    textNodes,
  };
}

const NOISE = ["webpack-hmr", "WebSocket", "Download the React DevTools", "404 (Not Found)"];

// ─── driver ─────────────────────────────────────────────────────────────
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  const consoleErrors = [];
  const pageErrors = [];
  const shots = [];
  const issues = [];
  const canvasByTheme = {};
  const tokensByTheme = {};

  for (const theme of THEMES) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    // Seed the persisted pref before any page script, so the no-flash init script
    // and the Zustand store agree with what we are auditing.
    await ctx.addInitScript((t) => {
      try { localStorage.setItem("study-prefs", JSON.stringify({ theme: t })); } catch { /* about:blank */ }
    }, theme);

    const page = await ctx.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error" && !NOISE.some((n) => msg.text().includes(n))) {
        consoleErrors.push({ theme, url: page.url(), text: msg.text().slice(0, 300) });
      }
    });
    page.on("pageerror", (err) => pageErrors.push({ theme, url: page.url(), text: String(err).slice(0, 300) }));

    for (const [pageName, route] of PAGES) {
      const url = BASE + route;
      try {
        await page.goto(url, { waitUntil: "load", timeout: 30000 });
        await page.waitForLoadState("domcontentloaded");
        await page.waitForTimeout(1500); // hydrate + client fetches

        const audit = await page.evaluate(probe, TOKENS);

        if (pageName === "dashboard") {
          canvasByTheme[theme] = audit.tokens["--color-bg"];
          tokensByTheme[theme] = audit.tokens;

          // Verify the token layer actually resolved for this theme. document.body
          // is transparent when a wallpaper is active, so compare the resolved
          // tokens instead of a painted background.
          const applied =
            audit.tokens["--color-bg"]?.toLowerCase() === THEME_BG[theme].toLowerCase() &&
            audit.tokens["--color-fg"]?.toLowerCase() === THEME_FG[theme].toLowerCase();
          if (!applied) {
            issues.push({
              theme, page: pageName, issue: "THEME NOT APPLIED",
              resolvedBg: audit.tokens["--color-bg"], expectedBg: THEME_BG[theme],
              resolvedFg: audit.tokens["--color-fg"], expectedFg: THEME_FG[theme],
            });
          }
          if (audit.resolvedTheme !== theme) {
            issues.push({ theme, page: pageName, issue: "RESOLVED THEME MISMATCH", resolved: audit.resolvedTheme });
          }
        }

        if (audit.lowContrast.length) issues.push({ theme, page: pageName, issue: "LOW CONTRAST", items: audit.lowContrast });
        if (audit.invisible.length) issues.push({ theme, page: pageName, issue: "INVISIBLE TEXT", items: audit.invisible });
        if (audit.overflow.length) issues.push({ theme, page: pageName, issue: "OVERFLOW", items: audit.overflow });

        const dir = path.join(OUT, theme);
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${pageName}.png`);
        await page.screenshot({ path: file, fullPage: true });
        shots.push({ theme, page: pageName, route, file: path.relative(OUT, file), ok: true, textNodes: audit.textNodes });
      } catch (e) {
        shots.push({ theme, page: pageName, route, ok: false, error: String(e).slice(0, 200) });
      }
    }

    await ctx.close();
  }

  await browser.close();

  // Themes whose resolved canvas AND accent both collapse onto another theme's —
  // the swatch-collapse bug (a theme that looks identical to another in the picker).
  const byKey = {};
  for (const [theme, bg] of Object.entries(canvasByTheme)) {
    const key = `${bg}|${tokensByTheme[theme]?.["--color-primary"] ?? ""}`;
    (byKey[key] ||= []).push(theme);
  }
  const collapsed = Object.entries(byKey)
    .filter(([, list]) => list.length > 1)
    .map(([key, list]) => ({ key, themes: list }));

  fs.writeFileSync(REPORT, JSON.stringify({
    generatedAt: new Date().toISOString(),
    base: BASE,
    themes: THEMES,
    issuesByType: issues.reduce((acc, i) => ((acc[i.issue] = (acc[i.issue] || 0) + 1), acc), {}),
    collapsedCanvases: collapsed,
    canvasByTheme,
    tokensByTheme,
    shots,
    consoleErrors,
    pageErrors,
    issues,
  }, null, 2));

  const ok = shots.filter((s) => s.ok).length;
  console.log(`screenshots: ${ok}/${shots.length} -> ${path.relative(process.cwd(), OUT)}`);
  console.log("report:", path.relative(process.cwd(), REPORT));
  console.log("issues by type:", JSON.stringify(issues.reduce((a, i) => ((a[i.issue] = (a[i.issue] || 0) + 1), a), {})));
  console.log("console errors:", consoleErrors.length, "page errors:", pageErrors.length);
  console.log("collapsed canvases:", JSON.stringify(collapsed));
  const failed = shots.filter((s) => !s.ok);
  if (failed.length) console.log("FAILED:", JSON.stringify(failed, null, 2));
})().catch((e) => { console.error("FATAL", e); process.exit(1); });

