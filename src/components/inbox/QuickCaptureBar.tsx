import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, FileText, Loader2, X } from "lucide-react";
import { ItemType } from "../../types";
import { cn } from "../../utils/cn";
import { titleFrom } from "../../utils/copyText";
import { errorText } from "../../utils/errorText";
import { safeHref } from "../../utils/safeUrl";

export interface QuickCaptureBarProps {
  onCapture: (
    itemType: ItemType,
    title: string,
    content: string,
    metadata?: string,
  ) => Promise<void>;
  onAddFile: (file: File, title: string) => Promise<void>;
}

const CAPTURE_TYPES: { value: ItemType; label: string; placeholder: string }[] = [
  { value: "note", label: "Note", placeholder: "Write or paste anything…" },
  { value: "ticker", label: "Ticker", placeholder: "Ticker symbol — NVDA, BTC…" },
  { value: "link", label: "Link", placeholder: "Paste a link…" },
  { value: "image", label: "Photo", placeholder: "Name the photo, if you like…" },
  { value: "file", label: "File", placeholder: "Name the file, if you like…" },
];

const formatFileSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export const QuickCaptureBar: React.FC<QuickCaptureBarProps> = ({ onCapture, onAddFile }) => {
  const [itemType, setItemType] = useState<ItemType>("note");
  const [text, setText] = useState("");
  /** The photo or document waiting to be captured. */
  const [file, setFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isPhoto = itemType === "image";
  const previewUrl = useMemo(
    () => (file && isPhoto ? URL.createObjectURL(file) : null),
    [file, isPhoto],
  );
  useEffect(() => () => void (previewUrl && URL.revokeObjectURL(previewUrl)), [previewUrl]);

  // Grows with what is typed or pasted, up to the CSS maximum.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const openPicker = (type: ItemType) =>
    (type === "image" ? photoInputRef : fileInputRef).current?.click();

  const handleCapture = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSubmitting) return;
    const typed = text.trim();
    if (!file && (isPhoto || itemType === "file")) {
      openPicker(itemType);
      return;
    }
    if (!typed && !file) return;

    setError(null);
    // Pasting a bare link or ticker says what it is; no need to pick the type.
    const type: ItemType =
      itemType !== "note"
        ? itemType
        : /^https?:\/\/\S+$/i.test(typed)
          ? "link"
          : /^\$[A-Z][A-Z0-9]{0,9}$/.test(typed)
            ? "ticker"
            : "note";

    let title = titleFrom(typed);
    let content = typed;
    let metadata: string | undefined;
    if (type === "ticker") {
      const symbol = typed.replace(/^\$/, "").toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9.&-]{0,14}$/.test(symbol)) {
        setError("That does not look like a ticker. Try a symbol such as NVDA or BTC.");
        return;
      }
      title = `$${symbol}`;
      content = title;
      metadata = JSON.stringify({ ticker: symbol });
    } else if (type === "link") {
      const url = safeHref(typed);
      let host = "";
      try {
        host = new URL(url ?? "").hostname;
      } catch {
        // Reported below.
      }
      if (!url || /\s/.test(url) || !host.includes(".")) {
        setError("That does not look like a link. Try one such as example.com/page.");
        return;
      }
      title = host.replace(/^www\./, "");
      content = url;
      metadata = JSON.stringify({ url });
    }

    setIsSubmitting(true);
    try {
      if (file) await onAddFile(file, typed);
      else await onCapture(type, title, content, metadata);
      setText("");
      setFile(null);
      // The next capture is most likely a note, not another photo.
      if (file) setItemType("note");
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1600);
    } catch (err) {
      setError(errorText(err, "Could not save that. Try again."));
    } finally {
      setIsSubmitting(false);
      // On a phone this would pop the keyboard back up over the list.
      if (window.innerWidth >= 640) setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const handlePicked = (type: ItemType) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    setError(null);
    setFile(picked);
    setItemType(type);
  };

  const clearFile = () => {
    setFile(null);
    setItemType("note");
  };

  return (
    <div
      className={cn(
        "bg-vault-card transition-shadow",
        // Phone: parked at the bottom edge, clear of the home indicator.
        "fixed inset-x-0 bottom-0 z-30 px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.35)]",
        // Anything wider: back in the flow above the list.
        "sm:static sm:mx-2 sm:rounded-xl sm:pl-4 sm:pr-2 sm:py-2 sm:shadow-none sm:bg-vault-elevated sm:border sm:border-transparent sm:focus-within:border-vault-border-active",
      )}
    >
      <input
        ref={photoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={handlePicked("image")}
        className="hidden"
      />
      <input ref={fileInputRef} type="file" onChange={handlePicked("file")} className="hidden" />

      <form
        onSubmit={handleCapture}
        className="flex flex-wrap items-center gap-2 sm:flex-nowrap sm:items-start sm:gap-2.5"
      >
        {/* Our own control, not the platform's: a native select drops a
            system-styled menu into the middle of the design. */}
        <div
          className="order-1 sm:order-2 flex items-center gap-0.5 shrink-0"
          role="group"
          aria-label="What are you capturing?"
        >
          {CAPTURE_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={itemType === t.value}
              onClick={() => {
                if (t.value !== itemType) setFile(null);
                setItemType(t.value);
                setError(null);
                if (t.value === "image" || t.value === "file") openPicker(t.value);
                else inputRef.current?.focus();
              }}
              className={cn(
                "h-9 sm:h-8 px-2.5 rounded-lg text-sm transition-colors cursor-pointer",
                itemType === t.value
                  ? "bg-vault-overlay text-vault-primary"
                  : "text-vault-muted hover:text-vault-secondary",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <textarea
          ref={inputRef}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(e) => {
            // Enter captures; Shift+Enter starts a new line.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void handleCapture();
            }
          }}
          enterKeyHint="send"
          aria-label="Quick capture"
          placeholder={CAPTURE_TYPES.find((t) => t.value === itemType)?.placeholder}
          className="order-3 sm:order-1 basis-full sm:basis-auto flex-1 min-w-0 max-h-40 resize-none bg-vault-elevated sm:bg-transparent rounded-lg sm:rounded-none px-2.5 sm:px-0 py-2 sm:py-1.5 text-base sm:text-[0.9375rem] leading-5 text-vault-primary placeholder:text-vault-muted focus:outline-none scrollbar-none"
          readOnly={isSubmitting}
        />

        {file && (
          <div className="order-4 sm:order-1 flex items-center gap-1.5 h-8 px-2 rounded-lg bg-vault-overlay text-vault-primary text-sm min-w-0 shrink-0">
            {previewUrl ? (
              <img src={previewUrl} alt="" className="w-5 h-5 rounded object-cover" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-vault-secondary shrink-0" />
            )}
            <span className="max-w-[9rem] truncate">{file.name}</span>
            <span className="text-vault-muted">{formatFileSize(file.size)}</span>
            <button
              type="button"
              onClick={clearFile}
              disabled={isSubmitting}
              className="text-vault-secondary hover:text-vault-primary p-1 -mr-1 cursor-pointer"
              aria-label="Remove"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting || (!text.trim() && !file)}
          className="order-2 sm:order-3 ml-auto sm:ml-0 h-9 sm:h-8 px-3.5 bg-vault-accent hover:bg-vault-accent-hover disabled:bg-vault-overlay disabled:text-vault-muted text-vault-ink rounded-lg text-sm font-semibold transition-colors cursor-pointer flex items-center gap-1.5 shrink-0"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Saving</span>
            </>
          ) : justSaved ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>Saved</span>
            </>
          ) : (
            <>
              <span>Save</span>
            </>
          )}
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-2 text-xs text-vault-error">
          {error}
        </p>
      )}
    </div>
  );
};
