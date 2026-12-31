/**
 * The message to show for a caught error. Tauri rejects failed commands with a
 * plain string rather than an Error, so both shapes have to be read.
 */
export function errorText(err: unknown, fallback: string): string {
  const text = typeof err === "string" ? err : err instanceof Error ? err.message : "";
  // SQLite's wording for "that row is gone", usually deleted on another device.
  if (/query returned no rows/i.test(text)) {
    return "That no longer exists. It may have been deleted on another device.";
  }
  return text.trim() || fallback;
}
