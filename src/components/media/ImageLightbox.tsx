import React, { useState, useEffect, useRef } from "react";
import {
  AlertCircle,
  Check,
  Download,
  ExternalLink,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { resolveMediaUrl, StorageService } from "../../services/storageService";
import { cn } from "../../utils/cn";

export interface ImageLightboxProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string;
  title?: string;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({
  isOpen,
  onClose,
  imageUrl,
  title = "Photo",
}) => {
  const resolvedUrl = resolveMediaUrl(imageUrl);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  // Two fingers pinch; one finger, or the mouse, drags once zoomed in.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = useRef<{ distance: number; zoom: number } | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<{
    text: string;
    filePath?: string;
    failed?: boolean;
  } | null>(null);
  const dragStartRef = useRef({ x: 0, y: 0 });

  // Reset zoom, pan, & download status when opening
  useEffect(() => {
    if (isOpen) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setDownloadStatus(null);
    }
  }, [isOpen]);

  // Keyboard navigation (+, -, 0, Esc)
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl with these is the text size of the whole app.
      if (e.ctrlKey || e.metaKey) return;
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "+" || e.key === "=") {
        setZoom((z) => Math.min(z + 0.25, 4));
      } else if (e.key === "-") {
        setZoom((z) => Math.max(z - 0.25, 0.5));
      } else if (e.key === "0") {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleZoomIn = () => setZoom((z) => Math.min(z + 0.25, 4));
  const handleZoomOut = () => setZoom((z) => Math.max(z - 0.25, 0.5));
  const handleResetZoom = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleDownload = async (e?: React.SyntheticEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (isDownloading) return;
    setIsDownloading(true);
    setDownloadStatus(null);
    try {
      const res = await StorageService.saveMediaToDownloads(imageUrl, title);
      if (res.success) {
        setDownloadStatus({
          text: "Saved to Downloads",
          filePath: res.filePath,
        });
      } else {
        setDownloadStatus({ text: res.error || "Could not save it", failed: true });
      }
    } catch (err) {
      console.error("Failed to download image:", err);
      setDownloadStatus({ text: "Could not save it", failed: true });
    } finally {
      setIsDownloading(false);
    }
  };

  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
    if (pointers.current.size === 2) {
      setIsDragging(false);
      pinchStart.current = { distance: spread(), zoom };
      return;
    }
    if (zoom > 1) {
      setIsDragging(true);
      dragStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinchStart.current && pointers.current.size === 2) {
      const next = pinchStart.current.zoom * (spread() / pinchStart.current.distance);
      setZoom(Math.min(4, Math.max(0.5, next)));
      return;
    }
    if (isDragging && zoom > 1) {
      setPan({
        x: e.clientX - dragStartRef.current.x,
        y: e.clientY - dragStartRef.current.y,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    pinchStart.current = null;
    setIsDragging(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-vault-bg/95 select-none animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
    >
      {/* Top Header Controls */}
      <div className="h-14 px-4 sm:px-6 border-b border-vault-border flex items-center justify-between shrink-0 bg-vault-card">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-base font-semibold tracking-[-0.01em] text-vault-primary truncate max-w-[160px] sm:max-w-md">
            {title}
          </h2>
        </div>

        {/* Zoom & Action Toolbar */}
        <div className="flex items-center gap-2">
          {/* Download Status Notification */}
          {downloadStatus && (
            <div
              role="status"
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs",
                downloadStatus.failed
                  ? "bg-vault-error/15 border-vault-error/30 text-vault-error"
                  : "bg-vault-success/15 border-vault-success/30 text-vault-success",
              )}
            >
              {downloadStatus.failed ? (
                <AlertCircle className="w-3 h-3 shrink-0" />
              ) : (
                <Check className="w-3 h-3 shrink-0" />
              )}
              <span className="truncate max-w-[120px] sm:max-w-none">{downloadStatus.text}</span>
              {downloadStatus.filePath && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    StorageService.openFileInFolder(downloadStatus.filePath!);
                  }}
                  className="ml-1 px-1.5 py-0.5 rounded bg-vault-success/25 hover:bg-vault-success/40 text-[0.741rem] text-vault-primary flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                  title="Open in File Explorer"
                >
                  <span>Show</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          )}

          <div className="flex items-center bg-vault-bg rounded-xl border border-vault-border p-1 shadow-xs">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={zoom <= 0.5}
              className="w-7 h-7 flex items-center justify-center rounded-lg text-vault-secondary hover:text-vault-primary disabled:opacity-30 transition-all active:scale-90 cursor-pointer"
              title="Zoom Out (-)"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>

            <span className="text-[0.815rem] text-vault-primary px-2.5 min-w-11 text-center select-none">
              {Math.round(zoom * 100)}%
            </span>

            <button
              type="button"
              onClick={handleZoomIn}
              disabled={zoom >= 4}
              className="w-7 h-7 flex items-center justify-center rounded-lg text-vault-secondary hover:text-vault-primary disabled:opacity-30 transition-all active:scale-90 cursor-pointer"
              title="Zoom In (+)"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleResetZoom}
              className="w-7 h-7 flex items-center justify-center rounded-lg text-vault-secondary hover:text-vault-primary transition-all border-l border-vault-border ml-1 active:scale-90 cursor-pointer"
              title="Reset Zoom (0)"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownload}
            disabled={isDownloading}
            className="h-8 px-2.5 rounded-xl bg-vault-elevated hover:bg-vault-card border border-vault-border flex items-center gap-1.5 text-vault-secondary hover:text-vault-primary transition-all active:scale-90 cursor-pointer shadow-xs disabled:opacity-50"
            title="Save to Downloads"
          >
            {isDownloading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-vault-secondary" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span className="text-xs font-medium hidden sm:inline">Save image</span>
          </button>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl hover:bg-vault-elevated flex items-center justify-center text-vault-secondary hover:text-vault-primary transition-all cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Image Viewport with Pan & Zoom */}
      <div
        className={cn(
          "flex-1 min-h-0 overflow-hidden relative flex items-center justify-center p-4 touch-none",
          zoom > 1 && "cursor-grab active:cursor-grabbing",
        )}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => (zoom === 1 ? setZoom(2) : handleResetZoom())}
        onWheel={(e) => setZoom((z) => Math.min(4, Math.max(0.5, z - Math.sign(e.deltaY) * 0.2)))}
      >
        <img
          src={resolvedUrl}
          alt={title}
          draggable={false}
          onContextMenu={(e) => {
            e.preventDefault();
            handleDownload(e);
          }}
          className="max-w-full max-h-full object-contain transition-transform duration-75 shadow-2xl rounded"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        />
      </div>

      <p className="hidden sm:block py-2 text-center text-xs text-vault-muted shrink-0">
        Scroll to zoom, drag to move around, Esc to close
      </p>
    </div>
  );
};
