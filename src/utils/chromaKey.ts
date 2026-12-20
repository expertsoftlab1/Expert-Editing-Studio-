import type { ChromaKeySettings } from "./timeline";

/**
 * Applies a fast RGB chroma-key alpha pass onto a 2D canvas context.
 * Targets pure green or blue screen backgrounds with smooth edge feathering.
 */
export function applyChromaKeyToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  settings: ChromaKeySettings
): void {
  if (!settings.enabled || width <= 0 || height <= 0) return;

  let imageData: ImageData;
  try {
    imageData = ctx.getImageData(0, 0, width, height);
  } catch {
    return;
  }

  const data = imageData.data;
  const tol = Math.max(15, Math.min(110, settings.tolerance));
  const soft = tol * 0.45;
  const isGreen = settings.color === "green";

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const dominant = isGreen ? g : b;
    const otherMax = isGreen ? Math.max(r, b) : Math.max(r, g);
    const spill = dominant - otherMax;

    if (spill > 18 && dominant > 65) {
      // Distance relative to tolerance
      const dist = Math.max(0, 120 - spill);
      if (dist < tol - soft) {
        data[i + 3] = 0;
      } else if (dist < tol + soft) {
        const factor = (dist - (tol - soft)) / Math.max(1, soft * 2);
        data[i + 3] = Math.round(data[i + 3] * Math.max(0, Math.min(1, factor)));
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
}
