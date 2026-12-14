// Keep the spotlight clear of the guide, including in landscape. The card
// scrolls internally when neither side fits its full content.
export function tourPlacement(viewport: number, top: number, bottom: number, content: number) {
  const above = top - 72 - 16;
  const below = viewport - bottom - 16 - 16;
  const useTop = below < content && above > below;
  const available = useTop ? above : below;
  return {
    top: useTop ? "72px" : "auto",
    bottom: useTop ? "auto" : "16px",
    maxHeight: Math.min(viewport * 0.65, Math.max(88, available)) + "px",
  };
}
