/**
 * Avatar utilities: presets, emoji avatar generation, and client-side image compression.
 */

export interface PresetAvatar {
  id: string;
  emoji: string;
  label: string;
  bg: string;
}

export const PRESET_AVATARS: PresetAvatar[] = [
  { id: "grad", emoji: "🎓", label: "طالب مجتهد", bg: "linear-gradient(135deg, #3b82f6, #1d4ed8)" },
  { id: "owl", emoji: "🦉", label: "بومة المعرفة", bg: "linear-gradient(135deg, #8b5cf6, #6d28d9)" },
  { id: "brain", emoji: "🧠", label: "عقل متقد", bg: "linear-gradient(135deg, #ec4899, #be185d)" },
  { id: "rocket", emoji: "🚀", label: "انطلاق وطموح", bg: "linear-gradient(135deg, #f97316, #c2410c)" },
  { id: "coder", emoji: "🧑‍💻", label: "مبرمج شغوف", bg: "linear-gradient(135deg, #06b6d4, #0e7490)" },
  { id: "books", emoji: "📚", label: "قارئ نهم", bg: "linear-gradient(135deg, #10b981, #047857)" },
  { id: "lightbulb", emoji: "💡", label: "أفكار ملهمة", bg: "linear-gradient(135deg, #eab308, #ca8a04)" },
  { id: "fox", emoji: "🦊", label: "ذكاء ودهاء", bg: "linear-gradient(135deg, #f97316, #ea580c)" },
  { id: "robot", emoji: "🤖", label: "ذكاء اصطناعي", bg: "linear-gradient(135deg, #6366f1, #4338ca)" },
  { id: "star", emoji: "🌟", label: "نجم ساطع", bg: "linear-gradient(135deg, #f59e0b, #d97706)" },
  { id: "lion", emoji: "🦁", label: "قوة وعزيمة", bg: "linear-gradient(135deg, #d97706, #b45309)" },
  { id: "artist", emoji: "🎨", label: "إبداع وتصميم", bg: "linear-gradient(135deg, #a855f7, #7e22ce)" },
];

/**
 * Generate an SVG Data URL representing an emoji with a background circle.
 */
export function emojiToDataUrl(emoji: string, bgHex = "#3b82f6"): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <radialGradient id="g" cx="30%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.3"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.2"/>
    </radialGradient>
  </defs>
  <rect width="100" height="100" rx="50" fill="${bgHex}"/>
  <rect width="100" height="100" rx="50" fill="url(#g)"/>
  <text x="50%" y="54%" font-size="52" text-anchor="middle" dominant-baseline="middle" font-family="'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif">${emoji}</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Get display initials from a full name (up to 2 characters).
 */
export function getInitials(name?: string | null): string {
  if (!name || !name.trim()) return "U";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  const first = parts[0][0] || "";
  const last = parts[parts.length - 1][0] || "";
  return `${first}${last}`.toUpperCase();
}

/**
 * Client-side resize and compression of an uploaded image file.
 * Returns a compact data URL (JPEG, typically 15-30 KB).
 */
export async function resizeImageFileToDataUrl(
  file: File,
  maxDimension = 256,
  quality = 0.85
): Promise<string> {
  if (typeof window === "undefined") {
    throw new Error("resizeImageFileToDataUrl must be called in a browser environment");
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("فشل قراءة ملف الصورة"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("فشل تحميل الصورة في المتصفح"));
      img.onload = () => {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;

        if (width <= 0 || height <= 0) {
          reject(new Error("أبعاد الصورة غير صالحة"));
          return;
        }

        const sourceDim = Math.min(width, height);
        const sourceX = (width - sourceDim) / 2;
        const sourceY = (height - sourceDim) / 2;

        const targetDim = Math.min(sourceDim, maxDimension);

        const canvas = document.createElement("canvas");
        canvas.width = targetDim;
        canvas.height = targetDim;
        const ctx = canvas.getContext("2d");

        if (!ctx) {
          reject(new Error("تعذر إنشاء سياق رسم للوحة Canvas"));
          return;
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(
          img,
          sourceX,
          sourceY,
          sourceDim,
          sourceDim,
          0,
          0,
          targetDim,
          targetDim
        );

        // Export as JPEG for compact size
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve(dataUrl);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
