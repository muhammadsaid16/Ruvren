import { describe, expect, it, beforeEach } from "vitest";
import { SUBJECT_ICONS, SUBJECT_ICON_NAMES } from "@/components/subject-icon-picker";
import { BUNDLE_COLORS } from "@/lib/bundle-colors";
import { db } from "@/lib/db";
import { createSubject, updateSubject } from "@/lib/data/subjects";

describe("Subject Icon and Custom Color", () => {
  beforeEach(async () => {
    await db.subjects.clear();
  });

  it("includes gamepad in icon choices and removes music from choices", () => {
    expect(SUBJECT_ICON_NAMES).toContain("gamepad");
    expect(SUBJECT_ICON_NAMES).not.toContain("music");
    expect(SUBJECT_ICONS["gamepad"]).toBeDefined();
    // Backwards compatibility for existing subjects
    expect(SUBJECT_ICONS["music"]).toBeDefined();
  });

  it("identifies custom colors vs preset colors cleanly", () => {
    const customColor = "#E11D48";
    const presetColor = BUNDLE_COLORS[0];

    const isCustom = !BUNDLE_COLORS.some((c) => c.toUpperCase() === customColor.toUpperCase());
    const isPreset = BUNDLE_COLORS.some((c) => c.toUpperCase() === presetColor.toUpperCase());

    expect(isCustom).toBe(true);
    expect(isPreset).toBe(true);
  });

  it("persists a subject with a custom color and gamepad icon in the database", async () => {
    const customHex = "#9333EA";
    const subject = await createSubject({
      name: "Gaming & Graphics",
      color: customHex,
      icon: "gamepad",
    });

    expect(subject.id).toBeDefined();
    expect(subject.color).toBe(customHex);
    expect(subject.icon).toBe("gamepad");

    // Update with another custom color
    const updated = await updateSubject(subject.id, {
      color: "#059669",
    });

    expect(updated?.color).toBe("#059669");
    expect(updated?.icon).toBe("gamepad");
  });
});
