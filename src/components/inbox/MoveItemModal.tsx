import React, { useState, useEffect, useMemo } from "react";
import { Folder as FolderIcon, Inbox, Search, X } from "lucide-react";
import { Folder, VaultItem } from "../../types";
import { errorText } from "../../utils/errorText";
import { useEscape } from "../../hooks/useEscape";
import { Button } from "../common/Button";
import { folderTint } from "../../utils/folderTint";
import { getFolderPath } from "../../utils/folderTree";
import { cn } from "../../utils/cn";

export interface MoveItemModalProps {
  item: VaultItem | null;
  isOpen: boolean;
  onClose: () => void;
  onMove: (itemId: string, targetFolderId: string | null) => Promise<void> | void;
  folders: Folder[];
}

export const MoveItemModal: React.FC<MoveItemModalProps> = ({
  item,
  isOpen,
  onClose,
  onMove,
  folders,
}) => {
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && item) {
      setSelectedFolderId(item.folder_id);
      setSearchFilter("");
      setIsSubmitting(false);
      setError(null);
    }
  }, [isOpen, item]);

  const activeFolders = useMemo(() => folders.filter((f) => !f.is_deleted), [folders]);

  // Compute full hierarchical path name for each folder: e.g. "Work / Projects / OmniVault"
  const folderPaths = useMemo(() => {
    const map = new Map<string, string>();
    for (const folder of activeFolders) {
      const path = getFolderPath(folder.id, folders);
      map.set(folder.id, path.map((p) => p.name).join(" / "));
    }
    return map;
  }, [activeFolders, folders]);

  // Filtered folder list for quick 1-click selection
  const filteredFolders = useMemo(() => {
    const path = (f: Folder) => folderPaths.get(f.id) || f.name;
    const sorted = [...activeFolders].sort((a, b) => path(a).localeCompare(path(b)));
    if (!searchFilter.trim()) return sorted;
    const q = searchFilter.toLowerCase();
    return sorted.filter((f) => {
      return path(f).toLowerCase().includes(q);
    });
  }, [activeFolders, folderPaths, searchFilter]);

  useEscape(isOpen, onClose);

  if (!isOpen || !item) return null;

  // Direct 1-Click Filing Handler
  const handleDirectMove = async (targetFolderId: string | null) => {
    if (targetFolderId === item.folder_id) {
      onClose();
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);
      await onMove(item.id, targetFolderId);
      onClose();
    } catch (err) {
      setError(errorText(err, "Failed to move item"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleDirectMove(selectedFolderId);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 select-none">
      <div
        className="w-full max-w-md bg-vault-card border border-vault-border rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-item-title"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-vault-border flex items-center justify-between bg-vault-card">
          <div className="flex items-center gap-2.5 text-vault-primary font-semibold text-base">
            <span id="move-item-title">Move to a folder</span>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center text-vault-muted hover:text-vault-primary hover:bg-vault-elevated rounded-lg transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Item Summary Pill */}
        <div className="px-5 py-3 bg-vault-bg/60 border-b border-vault-border flex items-center justify-between text-[0.8125rem]">
          <div className="truncate text-vault-secondary pr-2">
            Moving{" "}
            <span className="font-semibold text-vault-primary">{item.title || "Untitled"}</span>
          </div>
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[0.815rem] font-medium bg-vault-elevated text-vault-secondary border border-vault-border shrink-0">
            {item.folder_id ? "In a folder" : "In the inbox"}
          </span>
        </div>

        {/* Search / Filter bar for rapid triage */}
        <div className="p-4 border-b border-vault-border">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-vault-muted" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Find a folder…"
              className="w-full h-8.5 pl-8.5 pr-3 bg-vault-bg border border-vault-border rounded-xl text-[0.8125rem] text-vault-primary placeholder:text-vault-muted focus:outline-none focus:border-vault-accent/50 transition-colors"
            />
          </div>
        </div>

        {/* 1-Click Filing Destination List */}
        <div className="max-h-60 overflow-y-auto px-4 py-2.5 space-y-1">
          {/* Quick Inbox Option */}
          <button
            type="button"
            onClick={() => handleDirectMove(null)}
            disabled={isSubmitting}
            className={cn(
              "w-full flex items-center justify-between px-2.5 h-9 [@media(hover:none)]:h-11 rounded-lg text-sm transition-colors text-left cursor-pointer",
              item.folder_id === null
                ? "bg-vault-overlay text-vault-primary"
                : "text-vault-secondary hover:text-vault-primary hover:bg-vault-elevated",
            )}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Inbox className="w-[1.125rem] h-[1.125rem] shrink-0" />
              <span className="truncate">Quick Inbox</span>
            </div>
            {item.folder_id === null && (
              <span className="text-[0.8125rem] text-vault-muted">Current</span>
            )}
          </button>

          {/* Folder List with Full Ancestry Path */}
          {filteredFolders.map((folder) => {
            const isCurrent = item.folder_id === folder.id;
            const fullPath = folderPaths.get(folder.id) || folder.name;

            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => handleDirectMove(folder.id)}
                disabled={isSubmitting}
                className={cn(
                  "w-full flex items-center justify-between px-2.5 h-9 [@media(hover:none)]:h-11 rounded-lg text-sm transition-colors text-left cursor-pointer",
                  isCurrent
                    ? "bg-vault-overlay text-vault-primary"
                    : "text-vault-secondary hover:text-vault-primary hover:bg-vault-elevated",
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FolderIcon
                    className="w-[1.125rem] h-[1.125rem] shrink-0"
                    style={{ color: folderTint(folder) }}
                    fill="currentColor"
                    fillOpacity={0.28}
                  />
                  <span className="truncate" title={fullPath}>
                    {fullPath}
                  </span>
                </div>
                {isCurrent && <span className="text-[0.8125rem] text-vault-muted">Current</span>}
              </button>
            );
          })}

          {filteredFolders.length === 0 && searchFilter && (
            <p className="text-center py-6 text-[0.8125rem] text-vault-muted">
              No folder matches that
            </p>
          )}
        </div>

        {error && (
          <div className="px-5 py-2.5 text-[0.8125rem] text-vault-error bg-vault-error/10 border-t border-vault-error/20">
            {error}
          </div>
        )}

        {/* Modal Footer */}
        <form
          onSubmit={handleSubmit}
          className="px-5 py-3.5 border-t border-vault-border flex items-center justify-between bg-vault-bg/40"
        >
          <span className="text-[0.815rem] text-vault-muted">Pick a folder to move it there</span>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
        </form>
      </div>
    </div>
  );
};
