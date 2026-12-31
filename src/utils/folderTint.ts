/** The colours a folder is saved with. Other values fall back to one of these. */
export const FOLDER_TINTS = ["#7E9E86", "#7D8CA8", "#9E86A0"] as const;

type StoredTint = (typeof FOLDER_TINTS)[number];

/** How each saved colour is drawn, so older vaults keep their folders' identity. */
export const TINT_SHOWN: Record<StoredTint, string> = {
  "#7E9E86": "#6FBF73",
  "#7D8CA8": "#5FA8E8",
  "#9E86A0": "#C78BE0",
};

/** Stable per folder, so a folder keeps the same colour across devices. */
export function folderTint(folder: { id: string; color?: string | null }): string {
  const stored = folder.color?.toUpperCase();
  const exact = FOLDER_TINTS.find((t) => t.toUpperCase() === stored);
  if (exact) return TINT_SHOWN[exact];

  let hash = 0;
  for (let i = 0; i < folder.id.length; i += 1) {
    hash = (hash * 31 + folder.id.charCodeAt(i)) >>> 0;
  }
  return TINT_SHOWN[FOLDER_TINTS[hash % FOLDER_TINTS.length]];
}
