import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  sendDiscordWebhook,
  notifyDiscordNewOrder,
  notifyDiscordSponsorInquiry,
} from "./discord";

describe("Discord Webhook Service", () => {
  const originalEnv = process.env.DISCORD_WEBHOOK_URL;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.DISCORD_WEBHOOK_URL = originalEnv;
  });

  it("returns false cleanly if DISCORD_WEBHOOK_URL is missing", async () => {
    delete process.env.DISCORD_WEBHOOK_URL;
    const result = await sendDiscordWebhook({ content: "test" });
    expect(result).toBe(false);
  });

  it("dispatches rich embed order notification when webhook url is configured", async () => {
    process.env.DISCORD_WEBHOOK_URL = "https://discord.com/api/webhooks/123/xyz";

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      text: async () => "",
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await notifyDiscordNewOrder({
      orderId: "ord_test_123",
      planId: "semester",
      planName: "Semester Pro",
      amount: 150,
      currency: "EGP",
      paymentMethod: "instapay",
      senderPhone: "01012345678",
      userEmail: "student@example.com",
    });

    expect(result).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [calledUrl, requestInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe("https://discord.com/api/webhooks/123/xyz");
    expect(requestInit.method).toBe("POST");

    const body = JSON.parse(requestInit.body);
    expect(body.embeds).toBeDefined();
    expect(body.embeds.length).toBe(1);
    expect(body.embeds[0].title).toContain("Ruvren Pro");
  });

  it("dispatches sponsor inquiries properly", async () => {
    process.env.DISCORD_WEBHOOK_URL = "https://discord.com/api/webhooks/123/xyz";

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      text: async () => "",
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await notifyDiscordSponsorInquiry({
      name: "Acme Corp",
      contact: "ads@acme.com",
      message: "Interested in sidebar placement",
    });

    expect(result).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.embeds[0].title).toContain("رعاية");
  });
});
