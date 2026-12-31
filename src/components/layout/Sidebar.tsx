import React, { useState } from "react";
import { Inbox, Laptop, PanelLeftClose, Plus, QrCode, Tablet, X } from "lucide-react";
import { ActiveView, Folder, MeshSyncState } from "../../types";
import { StorageService, isTauriEnvironment } from "../../services/storageService";
import { deviceLabel } from "../../utils/platform";
import { RestoreModal } from "../backup/RestoreModal";
import {
  APP_VERSION,
  InstallState,
  UpdateCheck,
  canInstallUpdate,
  checkForUpdate,
  installUpdate,
  openExternal,
} from "../../services/updates";
import { FolderTree } from "../folders/FolderTree";
import { errorText } from "../../utils/errorText";
import { cn } from "../../utils/cn";

export interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  onToggleCollapse: () => void;
  isMobile: boolean;
  activeView: ActiveView;
  onSelectInbox: () => void;
  onSelectFolder: (folderId: string) => void;
  onCreateFolder: (
    name: string,
    parentId: string | null,
    color: string | null,
  ) => Promise<void> | void;
  onRenameFolder: (folderId: string, newName: string) => Promise<void> | void;
  onMoveFolder: (folderId: string, newParentId: string | null) => Promise<void> | void;
  onDeleteFolder: (folderId: string) => Promise<void> | void;
  onMoveItem?: (itemId: string, targetFolderId: string | null) => Promise<void> | void;
  folders?: Folder[];
  inboxCount: number;
  meshState: MeshSyncState;
  onOpenPairing?: () => void;
  zoomScale?: number;
  onCycleZoom?: () => void;
  /** Called after a restore so the views pick the new rows up. */
  onVaultRestored?: () => void;
}

const FOOTER_BUTTON =
  "h-7 [@media(hover:none)]:h-10 px-2 rounded-lg text-vault-secondary hover:text-vault-primary hover:bg-vault-primary/[0.05] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap";

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  onToggleCollapse,
  isMobile,
  activeView,
  onSelectInbox,
  onSelectFolder,
  onCreateFolder,
  onRenameFolder,
  onMoveFolder,
  onDeleteFolder,
  onMoveItem,
  folders = [],
  inboxCount,
  meshState,
  onOpenPairing,
  zoomScale = 1,
  onCycleZoom,
  onVaultRestored,
}) => {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [exportState, setExportState] = useState<"idle" | "working" | "done" | "failed">("idle");
  const [isRestoreOpen, setIsRestoreOpen] = useState(false);
  const [update, setUpdate] = useState<UpdateCheck | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [install, setInstall] = useState<{ state: InstallState; message?: string } | null>(null);

  // The app's only outbound request, made only when the user asks.
  const handleCheckForUpdate = async () => {
    if (isCheckingUpdate) return;
    setIsCheckingUpdate(true);
    try {
      setUpdate(await checkForUpdate());
    } finally {
      setIsCheckingUpdate(false);
    }
  };
  const [exportNote, setExportNote] = useState<string | null>(null);

  const handleExport = async () => {
    if (exportState === "working") return;
    setExportState("working");
    setExportNote(null);
    try {
      const summary = await StorageService.exportVault();
      const mb = summary.bytes / (1024 * 1024);
      const size =
        mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(summary.bytes / 1024))} KB`;
      setExportNote(
        `${summary.notes} note${summary.notes === 1 ? "" : "s"} saved to Downloads · ${size}`,
      );
      setExportState("done");
      window.setTimeout(() => {
        setExportState("idle");
        setExportNote(null);
      }, 6000);
    } catch (err) {
      setExportNote(errorText(err, "The export did not finish."));
      setExportState("failed");
    }
  };
  const [isInboxDragOver, setIsInboxDragOver] = useState(false);
  const isInboxActive = activeView.type === "inbox";
  const activeFolderId = activeView.type === "folder" ? activeView.folderId : null;

  return (
    <aside
      className={cn(
        "flex flex-col bg-vault-sidebar h-full transition-transform duration-200 select-none",
        isMobile
          ? cn(
              // The drawer is fixed to the screen edges, so it needs its own
              // safe-area padding to stay clear of the status and navigation bars.
              "fixed inset-y-0 left-0 z-50 w-72 shadow-2xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
              // Open means no transform at all: any transform, even a zero one,
              // traps the folder dialogs rendered inside the drawer within it.
              isOpen ? "transform-none" : "-translate-x-full pointer-events-none",
            )
          : "w-60 shrink-0 border-r border-vault-border-subtle",
      )}
    >
      {/* Brand & App Header */}
      <div className="h-14 pl-4 pr-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <img src="/icons/mark.svg" alt="" className="w-5 h-5" />
          <span className="font-semibold text-[0.9375rem] text-vault-primary">OmniVault</span>
        </div>

        {/* Desktop Collapse / Mobile Close */}
        {isMobile ? (
          <button
            onClick={onClose}
            aria-label="Close sidebar"
            className="w-6 h-6 flex items-center justify-center rounded text-vault-secondary hover:text-vault-primary hover:bg-vault-primary/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            onClick={onToggleCollapse}
            title="Collapse sidebar (Ctrl+B)"
            aria-label="Collapse sidebar"
            className="w-6 h-6 flex items-center justify-center rounded text-vault-secondary hover:text-vault-primary hover:bg-vault-primary/[0.06] transition-colors cursor-pointer"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Navigation Sections */}
      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-5 scrollbar-none">
        {/* Quick Inbox */}
        <div>
          <button
            onClick={onSelectInbox}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("application/x-omnivault-item")) {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setIsInboxDragOver(true);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setIsInboxDragOver(false);
              }
            }}
            onDrop={async (e) => {
              e.preventDefault();
              setIsInboxDragOver(false);
              const itemId = e.dataTransfer.getData("application/x-omnivault-item");
              if (itemId && onMoveItem) {
                await onMoveItem(itemId, null);
              }
            }}
            className={cn(
              "w-full h-8 [@media(hover:none)]:h-11 flex items-center gap-2 pl-2 pr-2.5 rounded-lg text-sm transition-colors text-left cursor-pointer",
              isInboxDragOver
                ? "bg-vault-accent-subtle text-vault-primary ring-2 ring-inset ring-vault-accent"
                : isInboxActive
                  ? "bg-vault-overlay text-vault-primary font-medium"
                  : "text-vault-secondary hover:text-vault-primary hover:bg-vault-primary/[0.04]",
            )}
          >
            <Inbox
              className={cn(
                "w-[1.125rem] h-[1.125rem] shrink-0",
                isInboxActive ? "text-vault-primary" : "text-vault-secondary",
              )}
            />
            <span className="flex-1 truncate">
              {isInboxDragOver ? "Drop to move here" : "Quick Inbox"}
            </span>
            <span className="text-[0.8125rem] text-vault-muted">{inboxCount}</span>
          </button>
        </div>

        {/* Folders Section with Hierarchical Tree */}
        <div>
          <div className="flex items-center justify-between px-2 py-1 mb-0.5">
            <span className="text-[0.8125rem] text-vault-muted">Folders</span>
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              title="New folder"
              aria-label="New folder"
              className="w-6 h-6 [@media(hover:none)]:w-8 [@media(hover:none)]:h-8 flex items-center justify-center rounded text-vault-muted hover:text-vault-primary hover:bg-vault-primary/[0.06] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <FolderTree
            folders={folders}
            activeFolderId={activeFolderId}
            onSelectFolder={onSelectFolder}
            onCreateFolder={onCreateFolder}
            onRenameFolder={onRenameFolder}
            onMoveFolder={onMoveFolder}
            onDeleteFolder={onDeleteFolder}
            onMoveItem={onMoveItem}
            isCreateModalOpen={isCreateOpen}
            onCloseCreateModal={() => setIsCreateOpen(false)}
          />
        </div>
      </div>

      {/* Node Profile & Mesh Status Dock */}
      <div className="px-2 pt-2 pb-3 border-t border-vault-border-subtle shrink-0 flex flex-col gap-1 text-[0.8125rem] select-none">
        <button
          type="button"
          onClick={onOpenPairing}
          disabled={!onOpenPairing}
          title={onOpenPairing ? "Connect a device" : undefined}
          className="w-full px-2 py-1.5 flex items-center gap-2.5 rounded-lg text-left enabled:hover:bg-vault-primary/[0.05] enabled:cursor-pointer transition-colors"
        >
          {isMobile ? (
            <Tablet className="w-[1.125rem] h-[1.125rem] shrink-0 text-vault-secondary" />
          ) : (
            <Laptop className="w-[1.125rem] h-[1.125rem] shrink-0 text-vault-secondary" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-vault-primary">
              {deviceLabel(isTauriEnvironment())}
            </span>
            <span
              className={cn(
                "block truncate text-xs",
                meshState.peerCount > 0 ? "text-vault-success" : "text-vault-muted",
              )}
            >
              {meshState.peerCount > 0
                ? `${meshState.peerCount} device${meshState.peerCount === 1 ? "" : "s"} connected`
                : "No devices yet"}
            </span>
          </span>
          {onOpenPairing && <QrCode className="w-4 h-4 shrink-0 text-vault-muted" />}
        </button>

        <div className="flex items-center">
          {isTauriEnvironment() && (
            <>
              <button
                type="button"
                onClick={handleExport}
                disabled={exportState === "working"}
                title="Save a copy of everything to Downloads"
                className={FOOTER_BUTTON}
              >
                {exportState === "working"
                  ? "Saving…"
                  : exportState === "done"
                    ? "Saved"
                    : "Back up"}
              </button>
              <button
                type="button"
                onClick={() => setIsRestoreOpen(true)}
                title="Bring a backup back in"
                className={FOOTER_BUTTON}
              >
                Restore
              </button>
            </>
          )}
          {onCycleZoom && (
            <button
              type="button"
              onClick={onCycleZoom}
              title="Change the text size"
              className={cn(FOOTER_BUTTON, "ml-auto")}
            >
              Text {Math.round(zoomScale * 100)}%
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 text-xs text-vault-subtle">
          <span>Version {APP_VERSION}</span>
          {!update && (
            <button
              type="button"
              onClick={handleCheckForUpdate}
              disabled={isCheckingUpdate}
              className="whitespace-nowrap text-vault-muted hover:text-vault-primary transition-colors cursor-pointer underline decoration-vault-border underline-offset-2"
            >
              {isCheckingUpdate ? "Checking…" : "Check for updates"}
            </button>
          )}
        </div>

        {update && (
          <div className="px-2 text-xs leading-relaxed">
            {update.status === "available" ? (
              <div className="flex flex-col gap-1">
                <span className="text-vault-primary">Version {update.latest} is out.</span>
                {canInstallUpdate() && install?.state !== "failed" ? (
                  <div className="flex items-center gap-2">
                    {!install || install.state === "permission" ? (
                      <button
                        type="button"
                        onClick={() =>
                          installUpdate(update.latest!, (state, message) =>
                            setInstall({ state, message }),
                          )
                        }
                        className="text-vault-primary hover:text-vault-secondary transition-colors cursor-pointer underline decoration-vault-border underline-offset-2"
                      >
                        Update now
                      </button>
                    ) : (
                      <span className="text-vault-muted">
                        {install.state === "downloading"
                          ? "Downloading…"
                          : install.state === "restarting"
                            ? "Restarting…"
                            : "Confirm in the installer."}
                      </span>
                    )}
                    {!install && <span className="text-vault-subtle">Back up first.</span>}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        if (update.url && !(await openExternal(update.url))) {
                          try {
                            await navigator.clipboard.writeText(update.url);
                            setUpdate({ ...update, message: "Link copied." });
                          } catch {
                            setUpdate({ ...update, message: update.url });
                          }
                        }
                      }}
                      className="text-vault-muted hover:text-vault-primary transition-colors cursor-pointer underline decoration-vault-border underline-offset-2"
                    >
                      Open the release page
                    </button>
                    <span className="text-vault-subtle">Back up first.</span>
                  </div>
                )}
                {install?.message && <span className="text-vault-muted">{install.message}</span>}
                {update.message && <span className="text-vault-muted">{update.message}</span>}
              </div>
            ) : update.status === "current" ? (
              <span className="text-vault-muted">This is the newest version.</span>
            ) : (
              <span className="text-vault-muted">{update.message}</span>
            )}
          </div>
        )}

        {exportNote && (
          <p
            className={cn(
              "text-xs leading-relaxed px-2",
              exportState === "failed" ? "text-vault-error" : "text-vault-muted",
            )}
          >
            {exportNote}
          </p>
        )}
      </div>
      <RestoreModal
        isOpen={isRestoreOpen}
        onClose={() => setIsRestoreOpen(false)}
        onRestored={onVaultRestored ?? (() => undefined)}
      />
    </aside>
  );
};
