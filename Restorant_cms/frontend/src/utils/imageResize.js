// Resize an uploaded logo in the browser and return a small data-URL (kept in the DB, so it works on
// Vercel without any file storage). Result is always <= ~150KB.
export const MAX_LOGO_DATAURL_CHARS = 200 * 1024; // ~150KB of image bytes after base64

const loadImage = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("ছবিটি পড়া যায়নি (Could not read the image)"));
    };
    img.src = url;
  });

const render = (img, maxSide, type, quality, background) => {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);
  return c.toDataURL(type, quality);
};

const renderByHeight = (img, maxH, maxW, type, quality, background) => {
  const iw = img.naturalWidth || 1, ih = img.naturalHeight || 1;
  const scale = Math.min(1, maxH / ih, maxW / iw);
  const w = Math.max(1, Math.round(iw * scale)), h = Math.max(1, Math.round(ih * scale));
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, w, h); }
  ctx.drawImage(img, 0, 0, w, h);
  return c.toDataURL(type, quality);
};

/**
 * @param {File} file  PNG / JPG / WebP image
 * @param {number} maxSide  longest side in px after resize
 */
export async function resizeLogoToDataUrl(file, maxSide = 400, { maxHeight = 0 } = {}) {
  if (!file || !/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
    throw new Error("শুধু PNG, JPG বা WebP ছবি দিন (PNG / JPG / WebP only)");
  }
  if (file.size > 20 * 1024 * 1024) throw new Error("ছবি ২০MB এর বেশি বড় (Image larger than 20MB)");
  const img = await loadImage(file);
  // maxHeight: scale so the HEIGHT is at most that (memo logo ~300px, proportions kept)
  const fit = maxHeight ? Math.max(maxSide, maxHeight) * 2 : maxSide;
  const sizes = maxHeight ? [maxHeight, 240, 180, 140] : [maxSide, 320, 240, 180];
  for (const side of sizes) {
    // PNG / WebP keep transparency; JPEG (white background) as the last resort
    const tries = [
      ["image/png", undefined, null],
      ["image/webp", 0.9, null],
      ["image/webp", 0.75, null],
      ["image/jpeg", 0.85, "#ffffff"],
      ["image/jpeg", 0.65, "#ffffff"],
    ];
    for (const [type, q, bg] of tries) {
      const out = maxHeight ? renderByHeight(img, side, Math.min(fit, side * 3), type, q, bg) : render(img, side, type, q, bg);
      // some browsers fall back to PNG for unsupported types - accept only real png/jpeg/webp
      if (/^data:image\/(png|jpeg|webp);base64,/.test(out) && out.length <= MAX_LOGO_DATAURL_CHARS) return out;
    }
  }
  throw new Error("ছবিটি ছোট করা যায়নি, অন্য ছবি দিন (Could not shrink the image)");
}
