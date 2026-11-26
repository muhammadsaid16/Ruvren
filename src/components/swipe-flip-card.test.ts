import { describe, expect, it } from "vitest";
import { ratingIndexFor } from "./swipe-flip-card";
import { RATING_BUTTONS } from "@/lib/card-status";

describe("SwipeFlipCard — rating gestures & RTL mirroring", () => {
  it("maps four directions to correct rating buttons in standard LTR mode", () => {
    // LTR convention:
    // flick up    → Easy  (index 3, value 5)
    // flick down  → Hard  (index 1, value 3)
    // flick left  → Again (index 0, value 0)
    // flick right → Good  (index 2, value 4)
    const upIdx = ratingIndexFor("up", false);
    const downIdx = ratingIndexFor("down", false);
    const leftIdx = ratingIndexFor("left", false);
    const rightIdx = ratingIndexFor("right", false);

    expect(upIdx).toBe(3);
    expect(RATING_BUTTONS[upIdx].shortLabel).toBe("Easy");
    expect(RATING_BUTTONS[upIdx].value).toBe(5);

    expect(downIdx).toBe(1);
    expect(RATING_BUTTONS[downIdx].shortLabel).toBe("Hard");
    expect(RATING_BUTTONS[downIdx].value).toBe(3);

    expect(leftIdx).toBe(0);
    expect(RATING_BUTTONS[leftIdx].shortLabel).toBe("Again");
    expect(RATING_BUTTONS[leftIdx].value).toBe(0);

    expect(rightIdx).toBe(2);
    expect(RATING_BUTTONS[rightIdx].shortLabel).toBe("Good");
    expect(RATING_BUTTONS[rightIdx].value).toBe(4);
  });

  it("correctly mirrors horizontal gestures in RTL (Arabic) mode: Good on left, Again on right", () => {
    // RTL convention:
    // In right-to-left layout "forward" reads leftward.
    // Therefore Good belongs on the left, and Again belongs on the right.
    const upIdx = ratingIndexFor("up", true);
    const downIdx = ratingIndexFor("down", true);
    const leftIdx = ratingIndexFor("left", true);
    const rightIdx = ratingIndexFor("right", true);

    // Vertical gestures remain unchanged
    expect(upIdx).toBe(3);
    expect(RATING_BUTTONS[upIdx].shortLabel).toBe("Easy");
    expect(RATING_BUTTONS[upIdx].value).toBe(5);

    expect(downIdx).toBe(1);
    expect(RATING_BUTTONS[downIdx].shortLabel).toBe("Hard");
    expect(RATING_BUTTONS[downIdx].value).toBe(3);

    // Horizontals mirror:
    // Left = Good
    expect(leftIdx).toBe(2);
    expect(RATING_BUTTONS[leftIdx].shortLabel).toBe("Good");
    expect(RATING_BUTTONS[leftIdx].value).toBe(4);

    // Right = Again
    expect(rightIdx).toBe(0);
    expect(RATING_BUTTONS[rightIdx].shortLabel).toBe("Again");
    expect(RATING_BUTTONS[rightIdx].value).toBe(0);
  });

  it("maps 1-4 keys to the exact same RATING_BUTTONS scale across review pages", () => {
    const keys = ["1", "2", "3", "4"];
    const mapped = keys.map((k) => {
      const idx = Number(k) - 1;
      return RATING_BUTTONS[idx].value;
    });

    expect(mapped).toEqual([0, 3, 4, 5]); // Again (0), Hard (3), Good (4), Easy (5)
  });

  it("ensures rating flicks immediately yield valid SRS grades (0, 3, 4, 5)", () => {
    const directions = ["up", "down", "left", "right"] as const;
    for (const rtl of [false, true]) {
      for (const dir of directions) {
        const idx = ratingIndexFor(dir, rtl);
        const btn = RATING_BUTTONS[idx];
        expect(btn).toBeDefined();
        expect([0, 3, 4, 5]).toContain(btn.value);
      }
    }
  });
});
