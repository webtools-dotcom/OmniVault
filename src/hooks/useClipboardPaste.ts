import { useEffect, useCallback } from "react";

export interface UseClipboardPasteOptions {
  onPasteImage?: (file: File) => void;
  enabled?: boolean;
}

export function useClipboardPaste({ onPasteImage, enabled = true }: UseClipboardPasteOptions) {
  const handlePaste = useCallback(
    (e: ClipboardEvent) => {
      if (!enabled || !onPasteImage) return;

      const clipboardData = e.clipboardData;
      if (!clipboardData) return;

      // Excel and Word put a picture of the selection beside its text. In a text
      // field the text is what was meant.
      const target = e.target as HTMLElement | null;
      const isField = !!target?.closest?.("input, textarea, [contenteditable]");
      if (isField && clipboardData.types.includes("text/plain")) return;

      const items = clipboardData.items;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.indexOf("image") !== -1) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            onPasteImage(file);
            break;
          }
        }
      }
    },
    [enabled, onPasteImage],
  );

  useEffect(() => {
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [handlePaste]);
}
