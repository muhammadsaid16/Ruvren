import { describe, it, expect } from "vitest";
import {
  PRESET_AVATARS,
  emojiToDataUrl,
  getInitials,
} from "./avatar-helper";

describe("Avatar Helper Utilities", () => {
  it("provides a rich list of preset avatars", () => {
    expect(PRESET_AVATARS.length).toBeGreaterThan(5);
    const grad = PRESET_AVATARS.find((p) => p.id === "grad");
    expect(grad).toBeDefined();
    expect(grad?.emoji).toBe("🎓");
  });

  it("converts emoji to a valid SVG data URI", () => {
    const dataUrl = emojiToDataUrl("🎓", "#3b82f6");
    expect(dataUrl.startsWith("data:image/svg+xml;utf8,")).toBe(true);
    expect(dataUrl).toContain("%F0%9F%8E%93"); // URL-encoded 🎓
    expect(dataUrl).toContain("%233b82f6"); // URL-encoded #3b82f6
  });

  it("computes initials accurately for single, multiple, and empty names", () => {
    expect(getInitials("")).toBe("U");
    expect(getInitials(null)).toBe("U");
    expect(getInitials("   ")).toBe("U");

    // Single name
    expect(getInitials("Ahmed")).toBe("AH");
    expect(getInitials("أحمد")).toBe("أح");

    // Two names
    expect(getInitials("Sarah Connor")).toBe("SC");
    expect(getInitials("أحمد محمد")).toBe("أم");

    // Three names (first and last)
    expect(getInitials("John Ronald Tolkien")).toBe("JT");
  });
});
