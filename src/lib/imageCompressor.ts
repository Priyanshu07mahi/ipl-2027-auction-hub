/**
 * Client-side image compression and Chrome drag-and-drop extraction utilities.
 * Resizes uploaded or dragged images to compact WebP/JPEG/PNG Data URLs
 * suitable for storing directly inside Firestore documents.
 */
export class ImageCorsBlockedError extends Error {
  constructor(message = "External host blocked pixel extraction via CORS.") {
    super(message);
    this.name = "ImageCorsBlockedError";
  }
}

export type ImageFitMode = "cover" | "contain";

export type DroppedImagePayload =
  | { kind: "file"; file: File }
  | { kind: "url"; url: string };

function unwrapGoogleImgresUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.hostname.includes("google.") &&
      parsed.pathname.includes("imgres")
    ) {
      const imgUrl = parsed.searchParams.get("imgurl");
      if (imgUrl) return imgUrl;
    }
  } catch {
    // Not a full URL; return as-is.
  }
  return rawUrl;
}

function decodeHtmlAttr(raw: string): string {
  return raw
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Extracts a dropped image file or image URL from Chrome drags, local file drops,
 * HTML <img> snippets, URI lists, or Google Images /imgres links.
 */
export function extractImageFromDataTransfer(
  dt: DataTransfer
): DroppedImagePayload | null {
  if (dt.files && dt.files.length > 0) {
    for (let i = 0; i < dt.files.length; i++) {
      const f = dt.files[i];
      if (
        f.type.startsWith("image/") ||
        /\.(png|jpe?g|webp|gif|svg)$/i.test(f.name)
      ) {
        return { kind: "file", file: f };
      }
    }
  }

  const html = dt.getData("text/html");
  if (html) {
    const srcMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (srcMatch?.[1]) {
      const decoded = unwrapGoogleImgresUrl(decodeHtmlAttr(srcMatch[1].trim()));
      if (decoded) {
        return { kind: "url", url: decoded };
      }
    }
  }

  const uriList = dt.getData("text/uri-list");
  if (uriList) {
    const firstUri = uriList
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith("#"));
    if (firstUri) {
      return { kind: "url", url: unwrapGoogleImgresUrl(firstUri) };
    }
  }

  const plain = dt.getData("text/plain")?.trim();
  if (
    plain &&
    (plain.startsWith("http://") ||
      plain.startsWith("https://") ||
      plain.startsWith("data:image/"))
  ) {
    return { kind: "url", url: unwrapGoogleImgresUrl(plain) };
  }

  return null;
}

function renderImageToCompressedDataUrl(
  img: HTMLImageElement,
  maxSize: number,
  quality: number,
  fit: ImageFitMode
): string {
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  if (!width || !height) {
    throw new Error("Selected image has invalid dimensions.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = maxSize;
  canvas.height = maxSize;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is not available in this browser.");
  }

  ctx.clearRect(0, 0, maxSize, maxSize);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  if (fit === "contain") {
    const scale = Math.min(maxSize / width, maxSize / height);
    const drawWidth = width * scale;
    const drawHeight = height * scale;
    const dx = (maxSize - drawWidth) / 2;
    const dy = (maxSize - drawHeight) / 2;
    ctx.drawImage(img, 0, 0, width, height, dx, dy, drawWidth, drawHeight);

    const webpUrl = canvas.toDataURL("image/webp", quality);
    if (webpUrl.startsWith("data:image/webp")) {
      return webpUrl;
    }
    return canvas.toDataURL("image/png");
  }

  // Center-crop to square so portrait/landscape photos fill the avatar cleanly.
  const cropSize = Math.min(width, height);
  const sx = (width - cropSize) / 2;
  const sy = (height - cropSize) / 2;

  ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, maxSize, maxSize);

  const webpUrl = canvas.toDataURL("image/webp", quality);
  if (webpUrl.startsWith("data:image/webp")) {
    return webpUrl;
  }

  return canvas.toDataURL("image/jpeg", quality);
}

function loadImageElement(
  src: string,
  useAnonymousCors: boolean
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (useAnonymousCors) {
      image.crossOrigin = "anonymous";
    }
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error("Could not load the selected image."));
    image.src = src;
  });
}

export async function compressImageFileToDataUrl(
  file: File,
  maxSize = 220,
  quality = 0.82,
  fit: ImageFitMode = "cover"
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select a valid image file (PNG, JPG, WebP, etc.).");
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await loadImageElement(objectUrl, false);
    return renderImageToCompressedDataUrl(img, maxSize, quality, fit);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressImageUrlToDataUrl(
  imageUrl: string,
  maxSize = 220,
  quality = 0.82,
  fit: ImageFitMode = "cover"
): Promise<string> {
  const trimmed = imageUrl.trim();
  if (!trimmed) {
    throw new Error("Image URL is empty.");
  }

  if (trimmed.startsWith("data:image/")) {
    const img = await loadImageElement(trimmed, false);
    return renderImageToCompressedDataUrl(img, maxSize, quality, fit);
  }

  try {
    const img = await loadImageElement(trimmed, true);
    return renderImageToCompressedDataUrl(img, maxSize, quality, fit);
  } catch {
    throw new ImageCorsBlockedError();
  }
}
