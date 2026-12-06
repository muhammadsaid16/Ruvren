import { describe, expect, it } from "vitest";
import { POST } from "./route";

describe("Geidea webhook", () => {
  it("leaves orders pending for manual review", async () => {
    const response = await POST();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, message: "Order remains pending for manual review." });
  });
});
