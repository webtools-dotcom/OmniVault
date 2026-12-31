import React, { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { Folder, VaultItem } from "../../types";
import { folderTint } from "../../utils/folderTint";
import { folderPathLabel } from "../../utils/folderTree";
import { cn } from "../../utils/cn";
import { dateGroup } from "../../utils/dateGroup";
import { MoveItemModal } from "./MoveItemModal";
import { QuickCaptureBar, QuickCaptureBarProps } from "./QuickCaptureBar";
import { QuickInboxItemCard } from "./QuickInboxItemCard";

export type StreamFilter = "all" | "notes" | "links" | "files";

const FILTERS: { value: StreamFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "notes", label: "Notes" },
  { value: "links", label: "Links & tickers" },
  { value: "files", label: "Files" },
];

export interface ItemStreamProps extends QuickCaptureBarProps {
  items: VaultItem[];
  folders: Folder[];
  filter: StreamFilter;
  onFilterChange: (filter: StreamFilter) => void;
  /** Results come from every folder, so each says which one it is in. */
  isSearching: boolean;
  /** Present only where everything on show may be deleted at once. */
  onEmptyInbox?: () => void;
  /** What to say when there is nothing to show. Null while that is not known yet. */
  empty: { title: string; body: string } | null;
  onTogglePin: (itemId: string) => Promise<void>;
  onMoveItem: (itemId: string, folderId: string | null) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onSelectItem: (item: VaultItem) => void;
}

/** The capture bar and the cards under it: the inbox, a folder, or search results. */
export const ItemStream: React.FC<ItemStreamProps> = ({
  items,
  folders,
  filter,
  onFilterChange,
  isSearching,
  onEmptyInbox,
  empty,
  onCapture,
  onAddFile,
  onTogglePin,
  onMoveItem,
  onDeleteItem,
  onSelectItem,
}) => {
  const [itemToMove, setItemToMove] = useState<VaultItem | null>(null);
  const foldersById = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);

  const groups: { label: string; items: VaultItem[] }[] = [];
  for (const item of items) {
    const label = item.is_pinned ? "Pinned" : dateGroup(item.updated_at);
    if (groups[groups.length - 1]?.label !== label) groups.push({ label, items: [] });
    groups[groups.length - 1].items.push(item);
  }

  return (
    <div className="w-full flex flex-col">
      <QuickCaptureBar onCapture={onCapture} onAddFile={onAddFile} />

      <div className="mt-1 sm:mt-3 px-1 sm:px-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 overflow-x-auto scrollbar-none" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => onFilterChange(f.value)}
              className={cn(
                "h-10 sm:h-8 px-2.5 rounded-lg text-sm whitespace-nowrap transition-colors cursor-pointer",
                filter === f.value
                  ? "text-vault-primary font-semibold"
                  : "text-vault-muted hover:text-vault-primary",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        {onEmptyInbox && (
          <button
            type="button"
            onClick={onEmptyInbox}
            title="Delete everything in Quick Inbox"
            aria-label="Empty inbox"
            className="h-10 sm:h-8 px-2.5 shrink-0 flex items-center gap-1.5 rounded-lg text-sm text-vault-muted hover:text-vault-error hover:bg-vault-error/10 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span className="hidden sm:inline">Empty inbox</span>
          </button>
        )}
      </div>

      {items.length === 0
        ? empty && (
            <div className="flex justify-center pt-16 sm:pt-24">
              <div className="max-w-sm text-center px-6">
                <h2 className="text-xl font-semibold text-vault-primary tracking-[-0.015em] break-words">
                  {empty.title}
                </h2>
                <p className="mt-3 text-[0.8125rem] leading-relaxed text-vault-muted break-words">
                  {empty.body}
                </p>
              </div>
            </div>
          )
        : groups.map((group) => (
            <section key={`${group.label}-${group.items[0].id}`} aria-label={group.label}>
              <h2 className="px-3 sm:px-4 pt-5 pb-1.5 text-[0.8125rem] font-medium text-vault-muted">
                {group.label}
              </h2>
              {group.items.map((item) => {
                const folder = item.folder_id ? foldersById.get(item.folder_id) : undefined;
                return (
                  <QuickInboxItemCard
                    key={item.id}
                    item={item}
                    folderName={
                      isSearching
                        ? folder
                          ? folderPathLabel(folder.id, folders)
                          : "Quick Inbox"
                        : undefined
                    }
                    folderTint={folder && folderTint(folder)}
                    onTogglePin={onTogglePin}
                    onOpenMove={setItemToMove}
                    onDeleteItem={onDeleteItem}
                    onSelectItem={onSelectItem}
                  />
                );
              })}
            </section>
          ))}

      <MoveItemModal
        item={itemToMove}
        isOpen={!!itemToMove}
        onClose={() => setItemToMove(null)}
        onMove={onMoveItem}
        folders={folders}
      />
    </div>
  );
};
