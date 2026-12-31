import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { Plus, Radio, X } from "lucide-react";
import { ActiveView, BreadcrumbItem, Folder, ItemType, MeshSyncState, VaultItem } from "./types";
import { AppLayout } from "./components/layout/AppLayout";
import { Sidebar } from "./components/layout/Sidebar";
import { ContentPane } from "./components/layout/ContentPane";
import { getFolderPath } from "./utils/folderTree";
import { errorText } from "./utils/errorText";
import { isTouchDevice } from "./utils/platform";
import { openExternal } from "./services/updates";
import { StorageService, isTauriEnvironment } from "./services/storageService";
import { ItemStream, StreamFilter } from "./components/inbox/ItemStream";
import { WelcomeScreen } from "./components/onboarding/WelcomeScreen";
import { NoteEditorModal } from "./components/editor/NoteEditorModal";
import { ConfirmDeleteModal } from "./components/common/ConfirmDeleteModal";
import { ImageLightbox } from "./components/media/ImageLightbox";
import { QrConnectModal } from "./components/pairing/QrConnectModal";
import { PeerPinModal } from "./components/pairing/PeerPinModal";
import { PairRequestPrompt } from "./components/pairing/PairRequestPrompt";
import { useClipboardPaste } from "./hooks/useClipboardPaste";
import { cn } from "./utils/cn";

const FILTER_TYPES: Record<Exclude<StreamFilter, "all">, ItemType[]> = {
  notes: ["note"],
  links: ["link", "ticker"],
  files: ["image", "file"],
};

/** Keeps the previous list when nothing changed, so a poll does not re-render it. */
function sameRows<T extends { id: string; updated_at: number }>(prev: T[], next: T[]): T[] {
  const same =
    prev.length === next.length &&
    prev.every((p, i) => p.id === next[i].id && p.updated_at === next[i].updated_at);
  return same ? prev : next;
}

interface Notice {
  text: string;
  isError?: boolean;
  undo?: () => Promise<void>;
  /** How long it stays, in milliseconds. */
  lasts?: number;
}

export function App() {
  const [activeView, setActiveView] = useState<ActiveView>({ type: "inbox" });
  const [folders, setFolders] = useState<Folder[]>([]);
  const [inboxItems, setInboxItems] = useState<VaultItem[]>([]);
  /** False until the first successful read; an unread vault is not an empty one. */
  const [isInboxLoaded, setIsInboxLoaded] = useState(false);
  const [areFoldersLoaded, setAreFoldersLoaded] = useState(false);
  /** Tagged with the folder they belong to, so one folder never shows another's. */
  const [folderItems, setFolderItems] = useState<{ folderId: string; items: VaultItem[] }>();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<{ query: string; items: VaultItem[] }>();

  // Note Editor State
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editorItem, setEditorItem] = useState<VaultItem | null>(null);

  // Lightbox State
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  // QR Mobile Connect Modal State (Desktop host)
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);

  // Web Peer / Tablet Pairing Modal State
  const [isPeerPinModalOpen, setIsPeerPinModalOpen] = useState(() => {
    return !isTauriEnvironment() && !StorageService.isPaired();
  });
  // Tracks whether a browser peer has paired; the desktop and Android apps are
  // always "paired" with their own vault, which is why the Synced pill counts
  // real peers instead of reading this.
  const [, setIsPaired] = useState(() => StorageService.isPaired());

  const [streamFilter, setStreamFilter] = useState<StreamFilter>("all");

  // UI Density (0.90, 1.00, 1.15, 1.30). 1.0 renders the layout at the 16px
  // root it was authored against; the v2 key discards scales saved back when
  // the same number meant "fraction of 13.5px" and read ~26% smaller.
  const [zoomScale, setZoomScale] = useState<number>(() => {
    const saved = localStorage.getItem("omnivault_ui_scale_v2");
    if (saved) {
      const parsed = parseFloat(saved);
      if (!isNaN(parsed) && parsed >= 0.7 && parsed <= 1.5) {
        return parsed;
      }
    }
    return 1; // Native 1:1 scale
  });

  useEffect(() => {
    (document.documentElement.style as any).zoom = "";
    document.documentElement.style.setProperty("--ui-scale", String(zoomScale));
    localStorage.setItem("omnivault_ui_scale_v2", String(zoomScale));
  }, [zoomScale]);

  const handleCycleZoom = useCallback(() => {
    setZoomScale((prev) => {
      if (prev < 0.95) return 1;
      if (prev < 1.1) return 1.15;
      if (prev < 1.25) return 1.3;
      return 0.9;
    });
  }, []);

  const newNoteRef = useRef(() => {});
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        if (e.key === "-" || e.key === "_") {
          e.preventDefault();
          setZoomScale((prev) => Math.max(0.75, Math.round((prev - 0.05) * 100) / 100));
        } else if (e.key === "=" || e.key === "+") {
          e.preventDefault();
          setZoomScale((prev) => Math.min(1.5, Math.round((prev + 0.05) * 100) / 100));
        } else if (e.key === "0") {
          e.preventDefault();
          setZoomScale(1);
        } else if (e.key.toLowerCase() === "n" && !e.shiftKey) {
          e.preventDefault();
          newNoteRef.current();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const [meshState, setMeshState] = useState<MeshSyncState>({
    status: "standby",
    peerCount: 0,
  });

  const refreshFolders = useCallback(async () => {
    try {
      const data = await StorageService.getFolders();
      setFolders((prev) => sameRows(prev, data));
      setAreFoldersLoaded(true);
    } catch (err) {
      console.error("Failed to load folders:", err);
    }
  }, []);

  const refreshInboxItems = useCallback(async () => {
    try {
      const items = await StorageService.getInboxItems();
      setInboxItems((prev) => sameRows(prev, items));
      setIsInboxLoaded(true);
    } catch (err) {
      console.error("Failed to load inbox items:", err);
    }
  }, []);

  const query = searchQuery.trim();
  /** What is on screen now, so a slow answer about somewhere else is dropped. */
  const shown = useRef({ folderId: "", query: "" });
  shown.current = {
    folderId: activeView.type === "folder" ? activeView.folderId : "",
    query,
  };

  const refreshFolderItems = useCallback(async (folderId: string) => {
    try {
      const items = await StorageService.getFolderItems(folderId);
      if (shown.current.folderId !== folderId) return;
      setFolderItems((prev) => {
        if (prev?.folderId !== folderId) return { folderId, items };
        const rows = sameRows(prev.items, items);
        return rows === prev.items ? prev : { folderId, items: rows };
      });
    } catch (err) {
      console.error("Failed to load folder items:", err);
    }
  }, []);

  const refreshSearch = useCallback(async () => {
    if (!query) return;
    try {
      const items = await StorageService.searchItems(query);
      if (shown.current.query !== query) return;
      setSearchResults((prev) => ({
        query,
        items: prev?.query === query ? sameRows(prev.items, items) : items,
      }));
    } catch (err) {
      console.error("Search failed:", err);
    }
  }, [query]);

  useEffect(() => {
    const timer = setTimeout(refreshSearch, 120);
    return () => clearTimeout(timer);
  }, [refreshSearch]);

  /** Re-reads whatever is on screen after something changed. */
  const refreshItems = useCallback(async () => {
    await Promise.all([
      refreshInboxItems(),
      activeView.type === "folder" && refreshFolderItems(activeView.folderId),
      refreshSearch(),
    ]);
  }, [activeView, refreshInboxItems, refreshFolderItems, refreshSearch]);

  useEffect(() => {
    refreshFolders();
    refreshInboxItems();
  }, [refreshFolders, refreshInboxItems]);

  useEffect(() => {
    if (activeView.type === "folder") {
      refreshFolderItems(activeView.folderId);
    }
  }, [activeView, refreshFolderItems]);

  // The server can stop accepting this device (pairing revoked, vault moved to
  // a new machine, token rotated). Prompt to re-pair instead of showing what
  // looks like an empty vault.
  useEffect(() => {
    const handleUnauthorized = () => {
      setIsPaired(false);
      setIsPeerPinModalOpen(true);
    };
    window.addEventListener("omnivault:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("omnivault:unauthorized", handleUnauthorized);
  }, []);

  // Write handlers pass their promises to child components; surface any
  // failed save in one place instead of letting it vanish into the console.
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(
      () => setNotice(null),
      notice.lasts ?? (notice.isError ? 10_000 : 6_000),
    );
    return () => clearTimeout(timer);
  }, [notice]);

  // Shown once, on the app's own devices. A browser peer meets the pairing
  // screen instead, which is its own introduction.
  const ONBOARDED_KEY = "omnivault_onboarded_v1";
  const [showWelcome, setShowWelcome] = useState(() => {
    if (!isTauriEnvironment()) return false;
    try {
      return localStorage.getItem(ONBOARDED_KEY) !== "true";
    } catch {
      return false;
    }
  });

  // An upgrade is not a first run: a vault that already holds notes belongs to
  // somebody who knows what this is.
  useEffect(() => {
    if (!showWelcome) return;
    if (folders.length > 0 || inboxItems.length > 0) {
      try {
        localStorage.setItem(ONBOARDED_KEY, "true");
      } catch {
        /* nothing to do */
      }
      setShowWelcome(false);
    }
  }, [showWelcome, folders.length, inboxItems.length]);

  const dismissWelcome = useCallback((thenConnect: boolean) => {
    try {
      localStorage.setItem(ONBOARDED_KEY, "true");
    } catch {
      /* a vault that cannot remember this is still usable */
    }
    setShowWelcome(false);
    if (thenConnect) setIsQrModalOpen(true);
  }, []);
  useEffect(() => {
    const handleRejection = (e: PromiseRejectionEvent) => {
      setNotice({
        text: errorText(e.reason, "Something went wrong while saving."),
        isError: true,
      });
    };
    window.addEventListener("unhandledrejection", handleRejection);
    return () => window.removeEventListener("unhandledrejection", handleRejection);
  }, []);

  const isPollingRef = useRef(false);

  // Real-time Auto-Sync: 2.5-second background polling + window focus revalidation + Android shares
  useEffect(() => {
    const handleRevalidate = async () => {
      // Avoid interrupting active note drafting or stacking up overlapping polls
      if (isEditorOpen || isPollingRef.current) return;
      isPollingRef.current = true;
      try {
        await StorageService.checkPendingShares();
        const syncStatus = await StorageService.getMeshSyncStatus();
        setMeshState(syncStatus);
        await refreshItems();
        await refreshFolders();
      } finally {
        isPollingRef.current = false;
      }
    };

    // Global Android Share Target callback
    (window as unknown as { __onOmniVaultShare?: () => void }).__onOmniVaultShare = () => {
      handleRevalidate();
    };

    window.addEventListener("focus", handleRevalidate);
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        handleRevalidate();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    const interval = setInterval(handleRevalidate, 2500);

    return () => {
      delete (window as unknown as { __onOmniVaultShare?: () => void }).__onOmniVaultShare;
      window.removeEventListener("focus", handleRevalidate);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      clearInterval(interval);
    };
  }, [isEditorOpen, refreshItems, refreshFolders]);

  // Find active folder details if folder view
  const activeFolder = useMemo(() => {
    if (activeView.type === "folder") {
      return folders.find((f) => f.id === activeView.folderId && !f.is_deleted) || null;
    }
    return null;
  }, [activeView, folders]);

  // The open folder can disappear: deleted here with its parent, or on another
  // device. Anything captured into it after that would be filed out of sight.
  useEffect(() => {
    if (activeView.type === "folder" && areFoldersLoaded && !activeFolder) {
      setActiveView({ type: "inbox" });
    }
  }, [activeView, areFoldersLoaded, activeFolder]);

  // Compute breadcrumbs hierarchy based on active view and folder ancestry
  const breadcrumbs: BreadcrumbItem[] = useMemo(() => {
    if (activeView.type === "inbox") {
      return [{ id: "inbox", label: "Quick Inbox", active: true }];
    }

    if (activeView.type === "folder" && activeFolder) {
      const path = getFolderPath(activeFolder.id, folders);
      return path.map((folder, index) => ({
        id: folder.id,
        label: folder.name,
        active: index === path.length - 1,
        onClick:
          index < path.length - 1
            ? () => setActiveView({ type: "folder", folderId: folder.id })
            : undefined,
      }));
    }

    return [{ id: "root", label: "Workspace", active: true }];
  }, [activeView, activeFolder, folders]);

  // Going somewhere ends the search, or the results would cover the place.
  const handleSelectInbox = () => {
    setSearchQuery("");
    setActiveView({ type: "inbox" });
  };

  const handleSelectFolder = (folderId: string) => {
    setSearchQuery("");
    setActiveView({ type: "folder", folderId });
  };

  // Folder CRUD handlers
  const handleCreateFolder = async (
    name: string,
    parentId: string | null,
    color: string | null,
  ) => {
    const created = await StorageService.createFolder(name, parentId, color);
    await refreshFolders();
    setActiveView({ type: "folder", folderId: created.id });
  };

  const handleRenameFolder = async (folderId: string, newName: string) => {
    await StorageService.renameFolder(folderId, newName);
    await refreshFolders();
  };

  const handleMoveFolder = async (folderId: string, newParentId: string | null) => {
    await StorageService.moveFolder(folderId, newParentId);
    await refreshFolders();
  };

  const handleDeleteFolder = async (folderId: string) => {
    await StorageService.deleteFolder(folderId);
    // What was filed inside is now in the inbox.
    await Promise.all([refreshFolders(), refreshItems()]);
  };

  // Item CRUD handlers
  const currentFolderId = activeView.type === "folder" ? activeView.folderId : null;

  /** Shows what was just captured, even if a filter or a search would hide it. */
  const revealCaptured = async (type: ItemType) => {
    setSearchQuery("");
    setStreamFilter((f) => (f !== "all" && !FILTER_TYPES[f].includes(type) ? "all" : f));
    await refreshItems();
  };

  const handleCaptureItem = async (
    itemType: ItemType,
    title: string,
    content: string,
    metadata?: string,
  ) => {
    await StorageService.createItem(currentFolderId, itemType, title, content, metadata || null);
    await revealCaptured(itemType);
  };

  const handleAddFile = async (file: File, title?: string) => {
    const item = await StorageService.addFile(file, currentFolderId, title);
    await revealCaptured(item.item_type);
  };

  // Mobile Web Share Target: ingest shared links or text from mobile OS share sheet
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const sharedTitle = params.get("title");
    const sharedText = params.get("text");
    const sharedUrl = params.get("url");

    if (sharedTitle || sharedText || sharedUrl) {
      const title = sharedTitle || (sharedUrl ? "Shared Link" : "Shared Note");
      const contentParts: string[] = [];
      if (sharedText) contentParts.push(sharedText);
      if (sharedUrl) contentParts.push(sharedUrl);
      const content = contentParts.join("\n\n");
      const itemType = sharedUrl && !sharedText ? "link" : "note";

      handleCaptureItem(itemType, title, content).then(() => {
        // Clean up URL parameters after capture without reloading
        const cleanUrl = window.location.origin + window.location.pathname;
        window.history.replaceState({}, document.title, cleanUrl);
      });
    }
  }, []);

  // A pasted screenshot is captured directly, into the folder being looked at.
  useClipboardPaste({
    enabled: !isEditorOpen && !lightboxImage && !isPeerPinModalOpen,
    onPasteImage: (file) => {
      const time = new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
      void handleAddFile(file, `Pasted screenshot (${time})`);
    },
  });

  // Files dropped from the computer. Without this the window would navigate to
  // the file and the app would be gone.
  const [isFileOver, setIsFileOver] = useState(false);
  const dropFilesRef = useRef<(files: File[]) => Promise<void>>(async () => undefined);
  dropFilesRef.current = async (files) => {
    if (isEditorOpen || isPeerPinModalOpen || showWelcome) return;
    let failure: unknown;
    for (const file of files) await handleAddFile(file).catch((err) => (failure = err));
    if (failure) {
      setNotice({ text: errorText(failure, "Not every file could be added."), isError: true });
    } else if (files.length > 1) setNotice({ text: `${files.length} files added.` });
  };
  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setIsFileOver(true);
    };
    const onDragLeave = (e: DragEvent) => {
      if (!e.relatedTarget) setIsFileOver(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setIsFileOver(false);
      void dropFilesRef.current(Array.from(e.dataTransfer!.files));
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  // In the desktop app a web link belongs in the browser, not in a bare window
  // of our own. Captured first, because cards stop their links' clicks.
  useEffect(() => {
    if (!isTauriEnvironment() || isTouchDevice(true)) return;
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target !== "_blank" || !/^https?:$/.test(link.protocol)) return;
      e.preventDefault();
      void openExternal(link.href).then((opened) => {
        if (!opened) setNotice({ text: "That link could not be opened.", isError: true });
      });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  const handleTogglePin = async (itemId: string) => {
    await StorageService.togglePinItem(itemId);
    await refreshItems();
  };

  const handleMoveItem = async (itemId: string, newFolderId: string | null) => {
    await StorageService.moveItem(itemId, newFolderId);
    await refreshItems();
  };

  const handleDeleteItem = async (itemId: string) => {
    await StorageService.deleteItem(itemId);
    setNotice({
      text: "Deleted.",
      undo: () => StorageService.restoreItem(itemId),
    });
    await refreshItems();
  };

  const [isEmptyingInbox, setIsEmptyingInbox] = useState(false);

  /** Deletes what is in no folder, here and, as they sync, on the other devices. */
  const handleEmptyInbox = async () => {
    const seen = new Set(inboxItems.map((item) => item.id));
    // Read again: something may have been filed on another device since, and
    // something new may have come in that nobody here has seen.
    const inbox = (await StorageService.getInboxItems()).filter(
      (item) => item.folder_id === null && seen.has(item.id),
    );
    const deleted: string[] = [];
    try {
      for (const { id } of inbox) {
        await StorageService.deleteItem(id);
        deleted.push(id);
      }
    } finally {
      if (deleted.length > 0) {
        setNotice({
          text: `${deleted.length} ${deleted.length === 1 ? "item" : "items"} deleted.`,
          lasts: 30_000,
          undo: async () => {
            // Backwards, so the newest is on top again.
            for (const id of [...deleted].reverse()) await StorageService.restoreItem(id);
          },
        });
      }
      await refreshItems();
    }
  };

  const handleSelectItem = (item: VaultItem) => {
    if (item.item_type === "image") {
      setLightboxImage({ url: item.content, title: item.title });
    } else {
      setEditorItem(item);
      setIsEditorOpen(true);
    }
  };

  const handleNewNote = () => {
    setEditorItem(null);
    setIsEditorOpen(true);
  };
  newNoteRef.current = () => {
    // Any open dialog has the keyboard; a note must not open behind it.
    if (!showWelcome && !document.querySelector("[aria-modal=true]")) handleNewNote();
  };

  // Editor Save handler
  const handleSaveEditorItem = async (
    itemId: string | null,
    title: string,
    content: string,
    targetFolderId: string | null,
    itemType: ItemType,
    metadata?: string | null,
  ): Promise<VaultItem | void> => {
    let resultItem: VaultItem | null = null;
    if (itemId) {
      const updated = await StorageService.updateItem(itemId, title, content, metadata);
      if (updated.folder_id !== targetFolderId) {
        resultItem = await StorageService.moveItem(itemId, targetFolderId);
      } else {
        resultItem = updated;
      }
    } else {
      resultItem = await StorageService.createItem(
        targetFolderId,
        itemType,
        title,
        content,
        metadata || null,
      );
    }

    await refreshItems();
    return resultItem || undefined;
  };

  // What the list shows: search results from the whole vault, or this place.
  // Undefined while it has not been read yet.
  const sourceItems = query
    ? searchResults?.items
    : activeView.type === "inbox"
      ? isInboxLoaded
        ? inboxItems
        : undefined
      : folderItems?.folderId === currentFolderId
        ? folderItems.items
        : undefined;

  const visibleItems = useMemo(
    () =>
      (sourceItems ?? []).filter(
        (item) => streamFilter === "all" || FILTER_TYPES[streamFilter].includes(item.item_type),
      ),
    [sourceItems, streamFilter],
  );

  const emptyMessage = useMemo(() => {
    if (!sourceItems) return null;
    if (query) {
      return {
        title: "Nothing matches that",
        body: `Nothing in the vault contains “${query}”. Try a shorter word, or clear the search.`,
      };
    }
    if (sourceItems.length > 0) {
      return { title: "Nothing of that kind here", body: "Choose All to see everything again." };
    }
    const onTouch = isTouchDevice(isTauriEnvironment());
    if (activeView.type === "folder") {
      return {
        title: `${activeFolder?.name ?? "This folder"} is empty`,
        body: onTouch
          ? "Capture straight into it, or use Move on anything in Quick Inbox."
          : "Capture straight into it above, or drag anything here from Quick Inbox.",
      };
    }
    return {
      title: "Nothing here yet",
      body: onTouch
        ? "Anything you capture lands here first — a thought, a link, a ticker, a photo. File it into a folder later, or leave it."
        : "Anything you capture lands here first — a thought, a link, a screenshot pasted with Ctrl+V, a file dropped on the window. File it into a folder later, or leave it.",
    };
  }, [sourceItems, query, activeView, activeFolder]);

  if (showWelcome) {
    return (
      <WelcomeScreen
        onConnectDevice={() => dismissWelcome(true)}
        onDismiss={() => dismissWelcome(false)}
      />
    );
  }

  return (
    <AppLayout
      sidebar={({ isOpen, isMobile, onClose, onToggleCollapse }) => (
        <Sidebar
          isOpen={isOpen}
          isMobile={isMobile}
          onClose={onClose}
          onToggleCollapse={onToggleCollapse}
          activeView={activeView}
          onSelectInbox={() => {
            handleSelectInbox();
            if (isMobile) onClose();
          }}
          onSelectFolder={(folderId) => {
            handleSelectFolder(folderId);
            if (isMobile) onClose();
          }}
          onCreateFolder={handleCreateFolder}
          onRenameFolder={handleRenameFolder}
          onMoveFolder={handleMoveFolder}
          onDeleteFolder={handleDeleteFolder}
          onMoveItem={handleMoveItem}
          folders={folders}
          inboxCount={inboxItems.length}
          meshState={meshState}
          onOpenPairing={() => setIsQrModalOpen(true)}
          zoomScale={zoomScale}
          onCycleZoom={handleCycleZoom}
          onVaultRestored={() => {
            refreshFolders();
            refreshItems();
          }}
        />
      )}
    >
      {({ isSidebarOpen, isMobile, onToggleSidebar }) => (
        <ContentPane
          breadcrumbs={
            query ? [{ id: "search", label: "Search results", active: true }] : breadcrumbs
          }
          onNavigateHome={handleSelectInbox}
          isSidebarOpen={isSidebarOpen}
          onToggleSidebar={onToggleSidebar}
          isMobile={isMobile}
          itemCount={visibleItems.length}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          headerActions={
            <div className="flex items-center gap-2">
              {meshState.peerCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setIsQrModalOpen(true)}
                  title="Connected devices"
                  className="h-9 sm:h-8 px-2 flex items-center gap-1.5 text-sm text-vault-secondary hover:text-vault-primary hover:bg-vault-elevated rounded-lg transition-colors cursor-pointer"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-vault-success" />
                  <span className="hidden sm:inline">
                    {meshState.peerCount} device{meshState.peerCount === 1 ? "" : "s"}
                  </span>
                  <span className="sm:hidden">{meshState.peerCount}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsQrModalOpen(true)}
                  title="Connect a device"
                  aria-label="Connect a device"
                  className="h-9 sm:h-8 px-2 flex items-center gap-1.5 text-sm text-vault-secondary hover:text-vault-primary hover:bg-vault-elevated rounded-lg transition-colors cursor-pointer"
                >
                  <Radio className="w-4 h-4" />
                  <span className="hidden lg:inline">Connect device</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleNewNote}
                aria-label="New note"
                className="h-9 sm:h-8 px-2.5 sm:px-3 flex items-center gap-1.5 text-sm font-semibold text-vault-ink bg-vault-accent hover:bg-vault-accent-hover rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">New note</span>
              </button>
            </div>
          }
        >
          <ItemStream
            items={visibleItems}
            filter={streamFilter}
            onFilterChange={setStreamFilter}
            isSearching={!!query}
            onEmptyInbox={
              activeView.type === "inbox" && !query && inboxItems.length > 0
                ? () => setIsEmptyingInbox(true)
                : undefined
            }
            folders={folders}
            empty={emptyMessage}
            onCapture={handleCaptureItem}
            onAddFile={handleAddFile}
            onTogglePin={handleTogglePin}
            onMoveItem={handleMoveItem}
            onDeleteItem={handleDeleteItem}
            onSelectItem={handleSelectItem}
          />

          {isEditorOpen && (
            <NoteEditorModal
              item={editorItem}
              onClose={() => {
                setIsEditorOpen(false);
                setEditorItem(null);
              }}
              onSave={handleSaveEditorItem}
              onDelete={handleDeleteItem}
              onTogglePin={handleTogglePin}
              folders={folders}
              initialFolderId={currentFolderId}
            />
          )}

          {isEmptyingInbox && (
            <ConfirmDeleteModal
              action="Empty inbox"
              question={`Delete ${inboxItems.length === 1 ? "the one item" : `all ${inboxItems.length} items`} in Quick Inbox?`}
              detail="They go from your other devices too, pinned ones included. Everything in your folders stays."
              onClose={() => setIsEmptyingInbox(false)}
              onDelete={handleEmptyInbox}
            />
          )}

          {isFileOver && (
            <div className="fixed inset-3 z-[70] flex items-center justify-center rounded-2xl border-2 border-dashed border-vault-border-active bg-vault-bg/85 pointer-events-none">
              <p className="text-xl font-semibold text-vault-primary">
                Drop to add to {activeFolder?.name ?? "Quick Inbox"}
              </p>
            </div>
          )}

          {/* High-Res Chart & Image Lightbox with Zoom */}
          <ImageLightbox
            isOpen={!!lightboxImage}
            onClose={() => setLightboxImage(null)}
            imageUrl={lightboxImage?.url || ""}
            title={lightboxImage?.title}
          />

          <PairRequestPrompt
            onPaired={() => {
              refreshFolders();
              refreshInboxItems();
            }}
          />

          {/* QR Code Mobile & Tablet Connection Modal */}
          <QrConnectModal
            isOpen={isQrModalOpen}
            onClose={() => setIsQrModalOpen(false)}
            onSyncTriggered={() => {
              refreshFolders();
              refreshInboxItems();
            }}
          />

          {/* Tablet & Mobile Web Peer PIN Authorization Modal */}
          <PeerPinModal
            isOpen={isPeerPinModalOpen}
            onClose={() => setIsPeerPinModalOpen(false)}
            onPaired={() => {
              setIsPaired(true);
              refreshFolders();
              refreshInboxItems();
            }}
          />
          {notice && (
            <div className="fixed inset-x-0 bottom-28 sm:bottom-5 z-[70] flex justify-center px-4 pointer-events-none">
              <div
                role={notice.isError ? "alert" : "status"}
                className={cn(
                  "pointer-events-auto flex max-w-md items-center gap-3 rounded-xl border bg-vault-overlay py-2 pl-4 pr-2 text-[0.8125rem] shadow-lg",
                  notice.isError
                    ? "border-vault-error/40 text-vault-error"
                    : "border-vault-border-active text-vault-primary",
                )}
              >
                <span className="flex-1 leading-relaxed">{notice.text}</span>
                {notice.undo && (
                  <button
                    type="button"
                    onClick={async () => {
                      const undo = notice.undo!;
                      setNotice(null);
                      await undo();
                      await refreshItems();
                    }}
                    className="shrink-0 rounded-md px-2 py-1 font-semibold hover:bg-vault-primary/[0.08] cursor-pointer"
                  >
                    Undo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  className="shrink-0 rounded-md p-1.5 text-vault-muted hover:text-vault-primary cursor-pointer"
                  aria-label="Dismiss"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </ContentPane>
      )}
    </AppLayout>
  );
}

export default App;
