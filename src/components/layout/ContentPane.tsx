import React, { useEffect, useRef, useState } from "react";
import { Menu, PanelLeft, Search, X } from "lucide-react";
import { BreadcrumbItem } from "../../types";
import { Breadcrumbs } from "./Breadcrumbs";
import { cn } from "../../utils/cn";

const SEARCH_HINT = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K";

export interface ContentPaneProps {
  breadcrumbs: BreadcrumbItem[];
  onNavigateHome?: () => void;
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  isMobile: boolean;
  itemCount: number;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

export const ContentPane: React.FC<ContentPaneProps> = ({
  breadcrumbs,
  onNavigateHome,
  isSidebarOpen,
  onToggleSidebar,
  isMobile,
  itemCount,
  searchQuery,
  onSearchChange,
  headerActions,
  children,
}) => {
  const searchInputRef = useRef<HTMLInputElement>(null);
  /** Below the desktop width, search is a row that opens on demand. */
  const [isSearchRowOpen, setIsSearchRowOpen] = useState(false);

  const openSearch = () => {
    setIsSearchRowOpen(true);
    // After the row has rendered, if this opened it.
    setTimeout(() => searchInputRef.current?.focus(), 0);
  };
  const closeSearch = () => {
    setIsSearchRowOpen(false);
    onSearchChange("");
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearch();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const search = (
    <div className={cn("relative shrink", isMobile ? "flex-1" : "w-52 xl:w-72")}>
      <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-vault-muted pointer-events-none" />
      <input
        ref={searchInputRef}
        type="text"
        value={searchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          onSearchChange("");
          e.currentTarget.blur();
        }}
        aria-label="Search the whole vault"
        placeholder="Search everything…"
        className={cn(
          "w-full pl-8 bg-vault-elevated border border-transparent rounded-lg text-vault-primary placeholder:text-vault-muted focus:outline-none focus:border-vault-border-active transition-colors",
          isMobile ? "h-10 pr-8 text-base" : "h-8 pr-14 text-sm",
        )}
      />
      {searchQuery ? (
        <button
          type="button"
          onClick={() => {
            onSearchChange("");
            searchInputRef.current?.focus();
          }}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 text-vault-muted hover:text-vault-secondary p-1 cursor-pointer"
          aria-label="Clear search"
        >
          <X className="w-3 h-3" />
        </button>
      ) : (
        !isMobile && (
          <kbd className="absolute right-2 top-1/2 -translate-y-1/2 font-sans text-xs text-vault-subtle pointer-events-none">
            {SEARCH_HINT}
          </kbd>
        )
      )}
    </div>
  );

  return (
    <main className="flex-1 flex flex-col min-w-0 bg-vault-bg overflow-hidden">
      <header className="h-14 px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0 bg-vault-bg z-10 select-none">
        {/* Left: sidebar toggle and where you are */}
        <div className="flex items-center gap-2 min-w-0">
          {(!isSidebarOpen || isMobile) && (
            <button
              type="button"
              onClick={onToggleSidebar}
              title="Open sidebar (Ctrl+B)"
              aria-label="Open sidebar"
              className={cn(
                "flex items-center justify-center rounded-md text-vault-secondary hover:text-vault-primary hover:bg-vault-primary/[0.06] transition-colors shrink-0 cursor-pointer",
                isMobile ? "w-9 h-9 -ml-2" : "w-6.5 h-6.5",
              )}
            >
              {isMobile ? <Menu className="w-4 h-4" /> : <PanelLeft className="w-3.5 h-3.5" />}
            </button>
          )}
          <Breadcrumbs items={breadcrumbs} onNavigateHome={onNavigateHome} />
          <span className="text-sm text-vault-muted shrink-0">{itemCount}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isMobile ? (
            <button
              type="button"
              onClick={isSearchRowOpen ? closeSearch : openSearch}
              aria-label={isSearchRowOpen ? "Close search" : "Search"}
              aria-expanded={isSearchRowOpen}
              className="w-9 h-9 flex items-center justify-center rounded-lg text-vault-secondary hover:text-vault-primary transition-colors cursor-pointer"
            >
              {isSearchRowOpen ? <X className="w-3.5 h-3.5" /> : <Search className="w-3.5 h-3.5" />}
            </button>
          ) : (
            search
          )}
          {headerActions}
        </div>
      </header>

      {isMobile && isSearchRowOpen && <div className="px-4 pb-2.5 flex shrink-0">{search}</div>}

      {/* The bottom padding clears the capture bar, which a phone pins there. */}
      <div className="flex-1 overflow-y-auto px-2 pt-1 sm:px-4 sm:pb-6">
        <div className="w-full pb-32 sm:pb-0">{children}</div>
      </div>
    </main>
  );
};
