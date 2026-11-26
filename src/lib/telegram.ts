/**
 * Ruvren Telegram Notification Bot Service
 * Dispatches real-time order alerts to the admin chat.
 */

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID || process.env.TELEGRAM_ADMIN_CHAT_ID;

export interface TelegramOrderAlert {
  orderId: string;
  planId: string;
  planName: string;
  amount: number | string;
  currency: string;
  paymentMethod: "instapay" | string;
  senderPhone?: string;
  userEmail?: string;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function sendTelegramNotification(text: string): Promise<boolean> {
  if (!BOT_TOKEN || !CHAT_ID) {
    console.warn("[Telegram Bot] TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID missing in environment.");
    return false;
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: CHAT_ID,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });

    const data = (await res.json()) as { ok: boolean; description?: string };
    if (!data.ok) {
      console.error("[Telegram Bot Error]", data.description);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[Telegram Bot Network Error]", err);
    return false;
  }
}

export async function notifyNewOrder(order: TelegramOrderAlert): Promise<boolean> {
  const methodLabel =
    order.paymentMethod === "instapay"
      ? "🟣 InstaPay"
      : escapeHtml(order.paymentMethod);

  const safePlanName = escapeHtml(order.planName);
  const safePlanId = escapeHtml(order.planId);
  const safeAmount = escapeHtml(String(order.amount));
  const safeCurrency = escapeHtml(order.currency);
  const safeOrderId = escapeHtml(order.orderId);
  const safeSender = order.senderPhone ? escapeHtml(order.senderPhone) : null;
  const safeEmail = order.userEmail ? escapeHtml(order.userEmail) : null;

  const msg = [
    `🔔 <b>New Ruvren Pro Order Received!</b>`,
    ``,
    `📋 <b>Plan:</b> ${safePlanName} (<code>${safePlanId}</code>)`,
    `💰 <b>Amount:</b> ${safeAmount} ${safeCurrency}`,
    `💳 <b>Method:</b> ${methodLabel}`,
    safeSender ? `📱 <b>Sender Handle/Phone:</b> <code>${safeSender}</code>` : null,
    safeEmail ? `👤 <b>Customer Email:</b> <code>${safeEmail}</code>` : null,
    `🆔 <b>Order ID:</b> <code>${safeOrderId}</code>`,
    `⏱️ <b>Grace Period:</b> 24-Hour Instant Access Active`,
    ``,
    `👉 <i>Approve or review this order in your Admin Dashboard (/admin/orders)</i>`,
  ]
    .filter(Boolean)
    .join("\n");

  return sendTelegramNotification(msg);
}

export async function notifySponsorInquiry(inquiry: {
  name: string;
  contact: string;
  message: string;
}): Promise<boolean> {
  const safeName = escapeHtml(inquiry.name);
  const safeContact = escapeHtml(inquiry.contact);
  const safeMessage = escapeHtml(inquiry.message);

  const msg = [
    `📢 <b>New Native Ad Sponsor Inquiry!</b>`,
    ``,
    `👤 <b>Advertiser:</b> ${safeName}`,
    `📞 <b>Contact:</b> <code>${safeContact}</code>`,
    `💬 <b>Details:</b> ${safeMessage}`,
  ].join("\n");

  return sendTelegramNotification(msg);
}
