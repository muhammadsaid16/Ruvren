import QRCode from "qrcode";

export interface QrOptions {
  margin?: number;
  width?: number;
}

/**
 * Generates an SVG string representation of the text or URL for rendering on a light card.
 */
export async function generateQrSvg(text: string, options: QrOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    QRCode.toString(
      text,
      {
        type: "svg",
        margin: options.margin ?? 1,
        width: options.width ?? 200,
        color: {
          dark: "#0a0a0c",
          light: "#ffffff",
        },
      },
      (err: Error | null | undefined, svg: string) => {
        if (err) reject(err);
        else resolve(svg);
      }
    );
  });
}

/**
 * Checks if the current browser execution environment is a secure context
 * (HTTPS or localhost), which is required for navigator.mediaDevices.getUserMedia camera access.
 */
export function isCameraContextSecure(): boolean {
  if (typeof window === "undefined") return false;
  if (window.isSecureContext) return true;
  const proto = window.location.protocol;
  const host = window.location.hostname;
  return proto === "https:" || host === "localhost" || host === "127.0.0.1";
}
