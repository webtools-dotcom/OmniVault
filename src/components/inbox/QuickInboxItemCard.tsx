import React, { useEffect, useMemo, useState } from "react";
import {
  AlignLeft,
  Check,
  Copy,
  Download,
  Folder,
  FolderInput,
  Link2,
  MoreVertical,
  Pin,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { VaultItem } from "../../types";
import { cn } from "../../utils/cn";
import { cardPreview, copyableText } from "../../utils/copyText";
import { extractTickers } from "../../utils/tickerDetector";
import { extractLinks } from "../../utils/linkDetector";
import { SmartMarketLauncher } from "../research/SmartMarketLauncher";
import { StorageService, resolveMediaUrl } from "../../services/storageService";

export interface QuickInboxItemCardProps {
  item: VaultItem;
  /** Given when the list mixes folders, so an item says where it lives. */
  folderName?: string | null;
  folderTint?: string | null;
  onTogglePin: (itemId: string) => Promise<void> | void;
  onOpenMove: (item: VaultItem) => void;
  onDeleteItem: (itemId: string) => Promise<void> | void;
  onSelectItem: (item: VaultItem) => void;
}

/** A time today, a date before that: the heading above already says how long ago. */
function formatWhen(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

const ACTION =
  "w-7 h-7 [@media(hover:none)]:w-11 [@media(hover:none)]:h-11 flex items-center justify-center rounded-md transition-colors cursor-pointer";

export const QuickInboxItemCard: React.FC<QuickInboxItemCardProps> = ({
  item,
  folderName,
  folderTint,
  onTogglePin,
  onOpenMove,
  onDeleteItem,
  onSelectItem,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [armedToDelete, setArmedToDelete] = useState(false);
  /** Touch screens open the actions with a button; a mouse just hovers. */
  const [actionsOpen, setActionsOpen] = useState(false);

  /**
   * Whether the device's primary pointer cannot hover. Asked of the browser
   * rather than inferred from width: a narrow laptop window still has a mouse.
   */
  const isTouch =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(hover: none)").matches;

  /**
   * On touch screens the actions sit under a thumb, so Delete takes two taps:
   * the first arms it, the second deletes, and it disarms after three seconds.
   */
  const handleDelete = () => {
    if (!isTouch) {
      onDeleteItem(item.id);
      return;
    }
    if (!armedToDelete) {
      setArmedToDelete(true);
      setTimeout(() => setArmedToDelete(false), 3000);
      return;
    }
    setArmedToDelete(false);
    onDeleteItem(item.id);
  };

  /**
   * Copies the note to the clipboard. The tick is shown only once the write has
   * resolved; `writeText` rejects when the document is unfocused.
   */
  const handleCopy = async () => {
    try {
      // A photo or file's content is an internal media path, useless pasted elsewhere.
      const isMedia = item.item_type === "image" || item.item_type === "file";
      await navigator.clipboard.writeText(
        isMedia ? item.title : copyableText(item.title, item.content),
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  };
  const isImage = item.item_type === "image";
  const isFile = item.item_type === "file";
  const preview = useMemo(
    () => (isImage || isFile ? "" : cardPreview(item.title, item.content)),
    [isImage, isFile, item.title, item.content],
  );

  // A synced photo's card arrives a few seconds before the photo itself, so a
  // missing one is asked for again rather than left as a broken image.
  const [imageAttempt, setImageAttempt] = useState(0);
  const [imageMissing, setImageMissing] = useState(false);
  useEffect(() => {
    if (!imageMissing) return;
    const timer = setTimeout(() => setImageAttempt((n) => n + 1), 4000);
    return () => clearTimeout(timer);
  }, [imageMissing, imageAttempt]);

  const [fileStatus, setFileStatus] = useState<string | null>(null);

  const fileMeta = useMemo((): { fileName?: string; byteSize?: number } => {
    if (!isFile) return {};
    try {
      return JSON.parse(item.metadata || "{}");
    } catch {
      return {};
    }
  }, [isFile, item.metadata]);

  /** A document is opened by saving it where the rest of the computer can reach it. */
  const handleSaveFile = async () => {
    // A second tap while saving would save a second copy.
    if (fileStatus) return;
    setFileStatus("Saving…");
    const res = await StorageService.saveMediaToDownloads(
      item.content,
      fileMeta.fileName || item.title,
    );
    if (res.success && res.filePath) StorageService.openFileInFolder(res.filePath);
    setFileStatus(res.success ? "Saved to Downloads" : res.error || "Could not save it");
    setTimeout(() => setFileStatus(null), res.success ? 2500 : 4000);
  };

  // Auto-detect any stock/crypto tickers and web links in the item
  const detectedTickers = useMemo(() => {
    return extractTickers(`${item.title} ${item.content}`);
  }, [item.title, item.content]);

  const detectedLinks = useMemo(() => {
    return extractLinks(item.content);
  }, [item.content]);

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData("application/x-omnivault-item", item.id);
    e.dataTransfer.effectAllowed = "move";
    setIsDragging(true);
  };

  const handleDragEnd = () => {
    setIsDragging(false);
  };

  const open = () => (isFile ? handleSaveFile() : onSelectItem(item));

  const extension =
    /\.([a-z0-9]{1,4})$/i.exec(fileMeta.fileName || item.title)?.[1].toUpperCase() ?? "FILE";
  const detail = isFile
    ? fileStatus ||
      [
        fileMeta.fileName?.replace(/\.[^.]+$/, "") !== item.title.replace(/\.[^.]+$/, "") &&
          fileMeta.fileName,
        fileMeta.byteSize != null && formatSize(fileMeta.byteSize),
      ]
        .filter(Boolean)
        .join(", ")
    : isImage && imageMissing
      ? "Still arriving from the other device"
      : item.item_type === "link" && detectedLinks.length > 0
        ? "" // The link under the title says it.
        : preview;

  return (
    <div
      draggable
      tabIndex={0}
      aria-label={item.title || "Untitled"}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target === e.currentTarget) open();
      }}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onClick={open}
      className={cn(
        "group relative flex flex-wrap items-center gap-x-3 px-3 sm:px-4 py-2 rounded-lg cursor-pointer hover:bg-vault-elevated",
        isDragging && "opacity-30",
      )}
    >
      {/* What it is: the photo itself, a page with its file type, or a mark. */}
      <div className="w-10 h-10 shrink-0 flex items-center justify-center self-start">
        {isImage && item.content ? (
          <span className="w-10 h-10 rounded-md overflow-hidden bg-vault-overlay">
            <img
              key={imageAttempt}
              onLoad={() => setImageMissing(false)}
              onError={() => setImageMissing(true)}
              src={resolveMediaUrl(item.content)}
              alt=""
              loading="lazy"
              className={cn("w-full h-full object-cover block", imageMissing && "invisible")}
            />
          </span>
        ) : isFile ? (
          <span className="relative w-[1.875rem] h-9.5">
            <svg viewBox="0 0 30 38" className="w-full h-full" aria-hidden="true">
              <path
                d="M3 0h16l11 11v24a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3V3a3 3 0 0 1 3-3Z"
                className="fill-vault-primary"
              />
              <path d="M19 0v8a3 3 0 0 0 3 3h8Z" className="fill-vault-muted" />
            </svg>
            <span className="absolute inset-x-0 bottom-1 text-center text-[0.5625rem] font-bold leading-none text-vault-bg">
              {extension}
            </span>
          </span>
        ) : item.item_type === "link" ? (
          <Link2 className="w-5 h-5 text-vault-secondary" />
        ) : item.item_type === "ticker" ? (
          <TrendingUp className="w-5 h-5 text-vault-secondary" />
        ) : (
          <AlignLeft className="w-5 h-5 text-vault-secondary" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <h3 className="flex items-center gap-1.5 text-[0.9375rem] font-medium leading-5 text-vault-primary">
          <span className="truncate">{item.title || "Untitled"}</span>
          {item.is_pinned && (
            <Pin
              className="w-3.5 h-3.5 shrink-0 fill-current text-vault-accent"
              aria-label="Pinned"
            />
          )}
        </h3>
        {(detail || folderName) && (
          <p className="mt-0.5 flex items-center gap-2 text-[0.8125rem] leading-5 text-vault-muted">
            {folderName && (
              <span className="flex min-w-0 max-w-[50%] shrink-0 items-center gap-1 text-vault-secondary">
                <Folder
                  className="w-3.5 h-3.5 shrink-0"
                  style={folderTint ? { color: folderTint } : undefined}
                  aria-hidden="true"
                />
                <span className="truncate">{folderName}</span>
              </span>
            )}
            <span className="truncate" role={fileStatus ? "status" : undefined}>
              {detail}
            </span>
          </p>
        )}
        {(detectedTickers.length > 0 || detectedLinks.length > 0) && (
          <div className="mt-1.5 mb-0.5">
            <SmartMarketLauncher tickers={detectedTickers} links={detectedLinks} />
          </div>
        )}
      </div>

      <span
        className={cn(
          "shrink-0 text-[0.8125rem] text-vault-muted",
          "group-hover:invisible group-focus-within:invisible [@media(hover:none)]:!visible",
        )}
      >
        {formatWhen(item.updated_at)}
      </span>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setActionsOpen((isOpen) => !isOpen);
        }}
        aria-expanded={actionsOpen}
        aria-label="Actions"
        className="hidden [@media(hover:none)]:flex w-9 h-11 -mr-2 shrink-0 items-center justify-center text-vault-muted cursor-pointer"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {/* On hover these take the place of the time. On touch screens they open
          as a row of their own, so the list stays short. */}
      <div
        className={cn(
          "absolute right-3 top-2.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100",
          "[@media(hover:none)]:static [@media(hover:none)]:basis-full [@media(hover:none)]:justify-end",
          !actionsOpen && "[@media(hover:none)]:hidden",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {isFile && (
          <button
            type="button"
            onClick={handleSaveFile}
            title="Save to Downloads"
            aria-label="Save to Downloads"
            className={cn(
              ACTION,
              "text-vault-secondary hover:text-vault-primary hover:bg-vault-overlay",
            )}
          >
            <Download className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={handleCopy}
          title={copied ? "Copied" : "Copy the text"}
          aria-label={copied ? "Copied" : "Copy the text"}
          className={cn(
            ACTION,
            "hover:bg-vault-overlay",
            copied ? "text-vault-success" : "text-vault-secondary hover:text-vault-primary",
          )}
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => onTogglePin(item.id)}
          title={item.is_pinned ? "Unpin" : "Pin to the top"}
          aria-label={item.is_pinned ? "Unpin" : "Pin to the top"}
          className={cn(
            ACTION,
            "hover:bg-vault-overlay",
            item.is_pinned ? "text-vault-accent" : "text-vault-secondary hover:text-vault-primary",
          )}
        >
          <Pin className={cn("w-4 h-4", item.is_pinned && "fill-current")} />
        </button>
        <button
          type="button"
          onClick={() => onOpenMove(item)}
          title="Move to a folder"
          aria-label="Move to a folder"
          className={cn(
            ACTION,
            "text-vault-secondary hover:text-vault-primary hover:bg-vault-overlay",
          )}
        >
          <FolderInput className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleDelete}
          title={armedToDelete ? "Tap again to delete" : "Delete"}
          aria-label={armedToDelete ? "Tap again to delete" : "Delete"}
          className={cn(
            ACTION,
            armedToDelete
              ? "bg-vault-error text-vault-ink"
              : "text-vault-secondary hover:text-vault-error hover:bg-vault-overlay",
          )}
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
