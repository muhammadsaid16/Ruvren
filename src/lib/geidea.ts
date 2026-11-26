/**
 * Geidea server helpers — shared by checkout, webhook and verify routes.
 * Server-only: uses GEIDEA_API_PASSWORD, never import from client components.
 */

export function getGeideaCredentials(): { merchantKey: string; apiPassword: string } | null {
  const merchantKey = process.env.GEIDEA_MERCHANT_KEY?.trim();
  const apiPassword = process.env.GEIDEA_API_PASSWORD?.trim();
  if (!merchantKey || !apiPassword) return null;
  return { merchantKey, apiPassword };
}

export function geideaBasicAuth(merchantKey: string, apiPassword: string): string {
  return Buffer.from(`${merchantKey}:${apiPassword}`).toString("base64");
}

/**
 * Base URL for Geidea callback/return URLs. Ignores the ` Origin` header
 * (client-controlled) and uses only the allowlisted app URL, falling back
 * to the production domain.
 */
export function getAppBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return "https://ruvren.app";
}

export interface GeideaOrderStatus {
  found: boolean;
  paid: boolean;
  status?: string;
  detailedStatus?: string;
  amount?: number;
  currency?: string;
  raw?: unknown;
}

/**
 * Server-side verification: query Geidea for the order by merchant reference.
 * Paid = status === "Success" (detailedStatus "Paid"). Returns { found:false }
 * when Geidea has no such order or credentials are missing.
 */
export async function queryGeideaOrderByReference(
  merchantReferenceId: string
): Promise<GeideaOrderStatus> {
  const creds = getGeideaCredentials();
  if (!creds || !merchantReferenceId) return { found: false, paid: false };
  try {
    const url = `https://api.merchant.geidea.net/pgw/api/v1/direct/order?MerchantReferenceId=${encodeURIComponent(
      merchantReferenceId
    )}`;
    const res = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Basic ${geideaBasicAuth(creds.merchantKey, creds.apiPassword)}` },
    });
    if (!res.ok) return { found: false, paid: false };
    const data = (await res.json().catch(() => null)) as {
      orders?: Array<{
        status?: string;
        detailedStatus?: string;
        amount?: number;
        totalAmount?: number;
        currency?: string;
        merchantReferenceId?: string;
      }>;
    } | null;
    const orders = data?.orders;
    if (!orders || orders.length === 0) return { found: false, paid: false };
    const match =
      orders.find((o) => o.merchantReferenceId === merchantReferenceId) ?? orders[0];
    const status = match.status ?? "";
    const detailedStatus = match.detailedStatus ?? "";
    const paid =
      status.toLowerCase() === "success" &&
      (detailedStatus === "" || detailedStatus.toLowerCase() === "paid");
    return {
      found: true,
      paid,
      status,
      detailedStatus,
      amount: match.totalAmount ?? match.amount,
      currency: match.currency,
      raw: match,
    };
  } catch {
    return { found: false, paid: false };
  }
}
