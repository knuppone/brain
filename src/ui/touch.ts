/** true on phones and tablets, where nothing can hover */
export const isTouch = typeof matchMedia !== 'undefined' && matchMedia('(hover: none)').matches;

/** "Click" for a mouse, "Tap" for a finger */
export function tap(text: string, touch = isTouch): string {
  if (!touch) return text;
  return text.replace(/\bclick/g, 'tap').replace(/\bClick/g, 'Tap');
}
