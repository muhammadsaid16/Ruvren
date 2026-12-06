/**
 * Geidea server helpers used by checkout.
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
