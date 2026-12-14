import { expect, test } from "vitest";
import { tourPlacement } from "@/lib/tourPlacement";

test.each([
  [390, 844, 440, 490],
  [1440, 900, 560, 616],
  [390, 844, 705, 768],
  [844, 390, 161, 220],
  [320, 568, 213, 312],
])("guide clears the target at %i × %i for top %i", (_width, height, top, bottom) => {
  const card = tourPlacement(height, top, bottom, 222);
  const size = Math.min(222, parseFloat(card.maxHeight));
  if (card.top === "auto") expect(height - 16 - size).toBeGreaterThanOrEqual(bottom + 16);
  else expect(72 + size).toBeLessThanOrEqual(top - 16);
});
