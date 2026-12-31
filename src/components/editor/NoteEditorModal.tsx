import React, { useState, useEffect, useRef, useMemo } from "react";
import { Check, Columns2, Eye, Pin, Trash2, X } from "lucide-react";
import { Folder, ItemType, VaultItem } from "../../types";
import { MarkdownToolbar } from "./MarkdownToolbar";
import { renderMarkdown } from "../../utils/markdown";
import { titleFrom } from "../../utils/copyText";
import { folderPathLabel } from "../../utils/folderTree";
import { extractTickers } from "../../utils/tickerDetector";
import { extractLinks } from "../../utils/linkDetector";
import { SmartMarketLauncher } from "../research/SmartMarketLauncher";
import { useEscape } from "../../hooks/useEscape";
import { Button } from "../common/Button";
import { cn } from "../../utils/cn";

export interface NoteEditorModalProps {
  item: VaultItem | null;
  onClose: () => void;
  onSave: (
    itemId: string | null,
    title: string,
    content: string,
    folderId: string | null,
    itemType: ItemType,
    metadata?: string | null,
  ) => Promise<VaultItem | void>;
  onDelete?: (itemId: string) => Promise<void> | void;
  onTogglePin?: (itemId: string) => Promise<void> | void;
  folders: Folder[];
  initialFolderId?: string | null;
}

type EditorViewMode = "edit" | "split" | "preview";

/**
 * Mounted only while it is open, so every opening starts from the item it was
 * given.
 */
export const NoteEditorModal: React.FC<NoteEditorModalProps> = ({
  item,
  onClose,
  onSave,
  onDelete,
  onTogglePin,
  folders,
  initialFolderId = null,
}) => {
  const [title, setTitle] = useState(item?.title ?? "");
  const [content, setContent] = useState(item?.content ?? "");
  const [folderId, setFolderId] = useState<string | null>(item ? item.folder_id : initialFolderId);
  /**
   * Side by side suits a desktop but splits a phone screen into two unusable
   * columns, so narrow screens open in the editor and hide the split option.
   */
  const [viewMode, setViewMode] = useState<EditorViewMode>(() => {
    if (typeof window === "undefined") return "split";
    return window.innerWidth < 768 ? "edit" : "split";
  });
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "error">("saved");
  const [isPinned, setIsPinned] = useState(item?.is_pinned ?? false);

  /** Null until a new note has been saved for the first time. */
  const [currentId, setCurrentId] = useState<string | null>(item?.id ?? null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const saveTimeoutRef = useRef<number | undefined>(undefined);

  // `onSave` changes identity on every App render. Keep the latest one in a
  // ref so the autosave effect only re-runs when the note itself changes.
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  // The draft as last typed, and as last stored. They are the same object when
  // there is nothing to save.
  const draft = useMemo(() => ({ title, content, folderId }), [title, content, folderId]);
  const draftRef = useRef(draft);
  const savedRef = useRef(draft);
  draftRef.current = draft;
  const idRef = useRef<string | null>(item?.id ?? null);
  const inFlightRef = useRef<Promise<boolean> | null>(null);

  /**
   * Stores the draft, resolving to whether everything typed has reached the
   * vault. One save runs at a time and repeats until it has caught up: two at
   * once would create a new note twice, and an older one finishing last would
   * report "Saved" over text that was not.
   */
  const flush = (): Promise<boolean> => {
    window.clearTimeout(saveTimeoutRef.current);
    if (inFlightRef.current) return inFlightRef.current;
    if (savedRef.current === draftRef.current) return Promise.resolve(true);
    const run = async () => {
      try {
        while (savedRef.current !== draftRef.current) {
          const next = draftRef.current;
          const saved = await onSaveRef.current(
            idRef.current,
            next.title.trim() || titleFrom(next.content) || "Untitled note",
            next.content,
            next.folderId,
            (item?.item_type as ItemType) ?? "note",
          );
          if (saved && saved.id) {
            idRef.current = saved.id;
            setCurrentId(saved.id);
          }
          savedRef.current = next;
        }
        setSaveStatus("saved");
        return true;
      } catch (err) {
        console.error("Auto-save failed:", err);
        setSaveStatus("error");
        return false;
      } finally {
        inFlightRef.current = null;
      }
    };
    inFlightRef.current = run();
    return inFlightRef.current;
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;

  // Debounced auto-save
  useEffect(() => {
    if (savedRef.current === draftRef.current) return;
    setSaveStatus("saving");
    saveTimeoutRef.current = window.setTimeout(() => void flushRef.current(), 600);
    return () => window.clearTimeout(saveTimeoutRef.current);
  }, [title, content, folderId]);

  // A phone may never come back to a page it has put in the background.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flushRef.current();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);

  // A new note is for writing in straight away; an old one is usually for reading.
  useEffect(() => {
    if (!item) textareaRef.current?.focus();
  }, []);

  const detectedTickers = useMemo(() => extractTickers(`${title} ${content}`), [title, content]);
  const detectedLinks = useMemo(() => extractLinks(content), [content]);

  /** Types into the textarea as the keyboard would, so Ctrl+Z still works. */
  const replaceRange = (start: number, end: number, text: string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    textarea.setSelectionRange(start, end);
    if (!document.execCommand("insertText", false, text)) {
      setContent(textarea.value.slice(0, start) + text + textarea.value.slice(end));
    }
  };

  const handleInsertSyntax = (
    prefix: string,
    suffix: string = "",
    defaultPlaceholder: string = "",
  ) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const { selectionStart: start, selectionEnd: end, value } = textarea;

    // "# ", "- " and "> " only mean something at the start of a line, so they
    // go in front of every line the selection touches.
    if (!suffix && prefix.endsWith(" ")) {
      const from = value.lastIndexOf("\n", start - 1) + 1;
      const lines = value.slice(from, end).split("\n");
      const text = lines.map((l) => prefix + l).join("\n");
      replaceRange(from, end, text);
      textarea.setSelectionRange(from + text.length, from + text.length);
      return;
    }

    const selected = value.slice(start, end) || defaultPlaceholder;
    replaceRange(start, end, `${prefix}${selected}${suffix}`);
    textarea.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === "b") handleInsertSyntax("**", "**", "bold text");
    else if (key === "i") handleInsertSyntax("*", "*", "italic text");
    else return;
    e.preventDefault();
    // Ctrl+B would otherwise also collapse the sidebar behind the editor.
    e.stopPropagation();
  };

  const handleToggleTask = (line: number) => {
    const lines = content.split("\n");
    lines[line] = lines[line].replace(/\[([ xX])\]/, (_, box) => (box === " " ? "[x]" : "[ ]"));
    setContent(lines.join("\n"));
  };

  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;
  const charCount = content.length;
  const activeFolders = folders.filter((f) => !f.is_deleted);

  const handleRequestClose = async () => {
    if (!(await flush())) {
      const discard = window.confirm(
        "This note has not been saved to the vault. Close anyway and lose the unsaved changes?",
      );
      if (!discard) return;
    }
    onClose();
  };
  useEscape(true, handleRequestClose);

  const handleDelete = async () => {
    // Let a save already on its way land first, so it cannot follow the delete.
    window.clearTimeout(saveTimeoutRef.current);
    await inFlightRef.current;
    if (idRef.current) await onDelete?.(idRef.current);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 select-none">
      <div
        className="w-full max-w-5xl h-[92vh] supports-[height:100dvh]:h-[92dvh] max-h-[860px] bg-vault-card border border-vault-border rounded-2xl shadow-xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-label={title.trim() || "New note"}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            void flush();
          }
        }}
      >
        {/* Editor Header */}
        {/* On a phone the title takes its own row; beside four controls it
            was squeezed to two letters. */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-vault-border flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 shrink-0 bg-vault-card">
          <div className="flex items-center gap-3 min-w-0 flex-1 basis-full sm:basis-auto">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Untitled note"
              className="w-full font-semibold text-lg sm:text-xl text-vault-primary bg-transparent focus:outline-none placeholder-vault-subtle tracking-[-0.015em]"
            />
          </div>

          {/* Destination Folder Selector */}
          <div className="flex items-center min-w-0 flex-1 sm:flex-none">
            <select
              aria-label="Folder"
              value={folderId || ""}
              onChange={(e) => setFolderId(e.target.value ? e.target.value : null)}
              className="h-8 w-full sm:w-auto sm:max-w-[11rem] px-2 bg-vault-bg border border-vault-border rounded-lg text-[0.8125rem] text-vault-primary focus:outline-none focus:border-vault-accent/50 transition-colors cursor-pointer"
            >
              <option value="">Quick Inbox</option>
              {activeFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {folderPathLabel(f.id, folders)}
                </option>
              ))}
            </select>
          </div>

          {/* View Mode Switcher */}
          <div className="flex items-center gap-1 bg-vault-bg p-1 rounded-xl border border-vault-border shrink-0">
            <button
              type="button"
              onClick={() => setViewMode("edit")}
              className={cn(
                "px-2.5 py-1 rounded-lg text-[0.8125rem] transition-all font-medium cursor-pointer",
                viewMode === "edit"
                  ? "bg-vault-card text-vault-primary shadow-xs"
                  : "text-vault-muted hover:text-vault-secondary",
              )}
              title="Edit only"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => setViewMode("split")}
              className={cn(
                "px-2.5 py-1 rounded-lg text-[0.8125rem] transition-all font-medium hidden sm:flex items-center gap-1.5 cursor-pointer",
                viewMode === "split"
                  ? "bg-vault-card text-vault-primary shadow-xs"
                  : "text-vault-muted hover:text-vault-secondary",
              )}
              title="Split View"
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>Split</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("preview")}
              className={cn(
                "px-2.5 py-1 rounded-lg text-[0.8125rem] transition-all font-medium flex items-center gap-1.5 cursor-pointer",
                viewMode === "preview"
                  ? "bg-vault-card text-vault-primary shadow-xs"
                  : "text-vault-muted hover:text-vault-secondary",
              )}
              title="Preview only"
              aria-label="Preview only"
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Preview</span>
            </button>
          </div>

          {/* Auto-save Status Badge */}
          <div className="shrink-0 flex items-center ml-auto sm:ml-0">
            {saveStatus === "saving" ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[0.815rem] font-medium text-vault-pending">
                <span className="w-1.5 h-1.5 rounded-full bg-vault-pending animate-pulse" />
                <span className="hidden sm:inline">Saving</span>
              </span>
            ) : saveStatus === "error" ? (
              <span
                title="This note has not reached the vault. Keep this window open and check your connection — typing again retries."
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[0.815rem] font-medium text-vault-error"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-vault-error" />
                <span>Not saved</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[0.815rem] font-medium text-vault-success">
                <Check className="w-3 h-3" />
                <span className="hidden sm:inline">Saved</span>
              </span>
            )}
          </div>

          {/* Close button */}
          <button
            onClick={handleRequestClose}
            className="w-8 h-8 flex items-center justify-center text-vault-muted hover:text-vault-primary hover:bg-vault-elevated rounded-lg transition-colors shrink-0 cursor-pointer"
            aria-label="Close editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Markdown Toolbar (visible in edit or split mode) */}
        {viewMode !== "preview" && <MarkdownToolbar onInsertSyntax={handleInsertSyntax} />}

        {/* Editor Body */}
        <div className="flex-1 flex overflow-hidden">
          {/* Textarea Input (Edit or Split) */}
          {viewMode !== "preview" && (
            <div
              className={cn(
                "h-full flex flex-col bg-vault-bg",
                viewMode === "split" ? "w-1/2 border-r border-vault-border" : "w-full",
              )}
            >
              <textarea
                ref={textareaRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={handleEditorKeyDown}
                placeholder="Write anything. Markdown works, and $NVDA becomes a chart link."
                className="w-full h-full p-4 sm:p-6 bg-transparent text-vault-primary text-base sm:text-sm font-sans placeholder-vault-muted resize-none focus:outline-none leading-relaxed selection:bg-vault-accent/30 selection:text-vault-primary"
              />
            </div>
          )}

          {/* Markdown Preview (Preview or Split) */}
          {viewMode !== "edit" && (
            <div
              className={cn(
                "h-full p-4 sm:p-6 overflow-y-auto bg-vault-card/40",
                viewMode === "split" ? "w-1/2" : "w-full",
              )}
            >
              {content.trim() ? (
                <div className="vault-prose select-text">
                  {renderMarkdown(content, handleToggleTask)}
                </div>
              ) : (
                <div className="h-full flex items-center justify-center text-[0.8125rem] text-vault-muted italic">
                  The preview appears here as you write.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Live Detected Market Symbols Bar */}
        {(detectedTickers.length > 0 || detectedLinks.length > 0) && (
          <div className="px-4 sm:px-6 py-2.5 border-t border-vault-border bg-vault-bg/60 flex items-center gap-3">
            <div className="flex-1 overflow-x-auto">
              <SmartMarketLauncher tickers={detectedTickers} links={detectedLinks} />
            </div>
          </div>
        )}

        {/* Editor Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-vault-border bg-vault-card flex items-center justify-between gap-3 text-[0.8125rem] text-vault-secondary shrink-0">
          <div className="flex items-center gap-3 min-w-0 flex-wrap">
            <span className="text-[0.815rem] whitespace-nowrap">
              {wordCount} {wordCount === 1 ? "word" : "words"}
            </span>
            <span className="hidden sm:inline text-vault-muted">•</span>
            <span className="hidden sm:inline text-[0.815rem] whitespace-nowrap">
              {charCount} {charCount === 1 ? "character" : "characters"}
            </span>
            {currentId && onTogglePin && (
              <span className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsPinned(!isPinned);
                    onTogglePin(currentId);
                  }}
                  className={cn(
                    "flex items-center gap-1.5 px-2 py-1 rounded-lg transition-colors cursor-pointer",
                    isPinned
                      ? "text-vault-pending bg-vault-pending/10 font-medium"
                      : "text-vault-secondary hover:text-vault-primary hover:bg-vault-elevated",
                  )}
                >
                  <Pin className={cn("w-3.5 h-3.5", isPinned && "fill-current")} />
                  <span>{isPinned ? "Pinned" : "Pin"}</span>
                </button>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {currentId && onDelete && (
              <Button variant="ghost" size="sm" onClick={handleDelete}>
                <Trash2 className="w-3.5 h-3.5 mr-1" />
                <span>Delete</span>
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={handleRequestClose}
              className="font-medium"
            >
              Done
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
