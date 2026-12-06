/**
 * Ruvren Discord Webhook Service
 * Dispatches real-time rich Embed alerts to Discord channels for orders & sponsor inquiries.
 */

export interface DiscordOrderAlert {
  orderId: string;
  planId: string;
  planName: string;
  amount: number | string;
  currency: string;
  paymentMethod: "instapay" | string;
  senderPhone?: string;
  userEmail?: string;
}

export interface DiscordSponsorAlert {
  name: string;
  contact: string;
  message: string;
}

export async function sendDiscordWebhook(payload: Record<string, unknown>): Promise<boolean> {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) {
    return false;
  }

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      console.error(`[Discord Webhook Error] Status ${res.status}: ${await res.text().catch(() => "")}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[Discord Webhook Network Error]", err);
    return false;
  }
}

function sanitizeDiscord(value: string, maxLen = 300): string {
  return value.replace(/[`@#:\n\r]/g, "").trim().slice(0, maxLen) || "—";
}

export async function notifyDiscordNewOrder(order: DiscordOrderAlert): Promise<boolean> {
  const methodLabel =
    order.paymentMethod === "instapay"
      ? "🟣 InstaPay"
      : sanitizeDiscord(String(order.paymentMethod), 60);

  const fields = [
    { name: "📋 الباقة (Plan)", value: `${sanitizeDiscord(order.planName)} (\`${sanitizeDiscord(order.planId, 40)}\`)`, inline: true },
    { name: "💰 المبلغ (Amount)", value: `**${sanitizeDiscord(String(order.amount), 20)} ${sanitizeDiscord(order.currency, 10)}**`, inline: true },
    { name: "💳 وسيلة الدفع", value: methodLabel, inline: true },
  ];

  if (order.senderPhone) {
    fields.push({
      name: "📱 رقم/حساب المحوّل",
      value: `\`${sanitizeDiscord(order.senderPhone, 60)}\``,
      inline: true,
    });
  }

  if (order.userEmail) {
    fields.push({
      name: "👤 البريد الإلكتروني",
      value: sanitizeDiscord(order.userEmail, 120),
      inline: true,
    });
  }

  fields.push({
    name: "🆔 رقم الطلب (Order ID)",
    value: `\`${sanitizeDiscord(order.orderId, 80)}\``,
    inline: true,
  });

  fields.push({
    name: "⏱️ فترة السماح",
    value: "⚡ **وصول فوري مفعل لمدة 24 ساعة (Grace Period Active)**",
    inline: false,
  });

  const embed = {
    title: "🔔 طلب اشتراك جديد في Ruvren Pro!",
    description: "قام طالب بإرسال تفاصيل تحويل بنكي/محفظة ومفعّل له وصول مؤقت 24 ساعة بانتظار تأكيدك.",
    color: 0x8b5cf6, // Vibrant purple
    fields,
    footer: {
      text: "لوحة تحكم إدارة Ruvren • /admin/orders",
    },
    timestamp: new Date().toISOString(),
  };

  return sendDiscordWebhook({
    content: "📢 **[طلب جديد]** طالب قام بالترقية إلى **Ruvren Pro**!",
    embeds: [embed],
  });
}

export async function notifyDiscordSponsorInquiry(inquiry: DiscordSponsorAlert): Promise<boolean> {
  const embed = {
    title: "📢 استفسار رعاية أو إعلان جديد (Native Ad Sponsor)",
    description: "ورد طلب استفسار جديد لرعاية أو حجز مساحة إعلانية.",
    color: 0x10b981, // Emerald green
    fields: [
      { name: "👤 المعلن / الاسم", value: sanitizeDiscord(inquiry.name, 120), inline: true },
      { name: "📞 وسيلة التواصل", value: `\`${sanitizeDiscord(inquiry.contact, 120)}\``, inline: true },
      { name: "💬 التفاصيل والرسالة", value: sanitizeDiscord(inquiry.message || "لا توجد تفاصيل إضافية", 1000), inline: false },
    ],
    footer: {
      text: "Ruvren Sponsor Relations",
    },
    timestamp: new Date().toISOString(),
  };

  return sendDiscordWebhook({
    content: "📢 **[طلب رعاية]** استفسار إعلاني جديد في **Ruvren**!",
    embeds: [embed],
  });
}
