import React, { useEffect, useState } from "react";
import { isTauriEnvironment } from "../../services/storageService";
import { cn } from "../../utils/cn";

export interface AppLayoutProps {
  sidebar: (props: {
    isOpen: boolean;
    isMobile: boolean;
    onClose: () => void;
    onToggleCollapse: () => void;
  }) => React.ReactNode;
  children: (props: {
    isSidebarOpen: boolean;
    isMobile: boolean;
    onToggleSidebar: () => void;
  }) => React.ReactNode;
}

export const AppLayout: React.FC<AppLayoutProps> = ({ sidebar, children }) => {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth < 768;
    }
    return false;
  });

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth >= 768;
    }
    return true;
  });

  // Only crossing the breakpoint changes the sidebar. A resize within one side
  // of it, such as a phone's keyboard opening, leaves it as the person set it.
  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 767.98px)");
    const handleChange = () => {
      setIsMobile(narrow.matches);
      setSidebarOpen(!narrow.matches);
    };
    narrow.addEventListener("change", handleChange);
    return () => narrow.removeEventListener("change", handleChange);
  }, []);

  // Keyboard shortcut Ctrl+B / Cmd+B to toggle sidebar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setSidebarOpen((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Touch gesture listeners for mobile drawer swipe
  useEffect(() => {
    if (!isMobile) return;

    let touchStartX = 0;
    let touchStartY = 0;

    const handleTouchStart = (e: TouchEvent) => {
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      const touchEndX = e.changedTouches[0].clientX;
      const touchEndY = e.changedTouches[0].clientY;
      const deltaX = touchEndX - touchStartX;
      const deltaY = touchEndY - touchStartY;

      // Only trigger if horizontal swipe is dominant
      if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 60) {
        if (deltaX > 0 && touchStartX < 50 && !sidebarOpen) {
          // Swipe right from left edge: Open sidebar
          setSidebarOpen(true);
        } else if (deltaX < 0 && sidebarOpen) {
          // Swipe left anywhere while open: Close sidebar
          setSidebarOpen(false);
        }
      }
    };

    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchend", handleTouchEnd);
    };
  }, [isMobile, sidebarOpen]);

  const handleCloseSidebar = () => setSidebarOpen(false);
  const handleToggleSidebar = () => setSidebarOpen((prev) => !prev);
  // The Android app draws under the status bar; a browser on Android does not.
  const isAndroidApp = isTauriEnvironment() && /android/i.test(navigator.userAgent);

  return (
    <div
      className={cn(
        "app-viewport flex w-screen bg-vault-bg text-vault-primary overflow-hidden font-sans",
        isAndroidApp && "pt-6",
      )}
    >
      {/* Mobile Backdrop Overlay */}
      {isMobile && sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 md:hidden transition-opacity"
          onClick={handleCloseSidebar}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Pane (Desktop toggleable or Mobile drawer) */}
      <div
        className={cn(
          "h-full transition-all duration-200 ease-in-out",
          // On mobile the sidebar itself is `fixed`, so this wrapper has zero
          // width and translating it would be a no-op. The drawer slide is
          // owned by Sidebar via its `isOpen` prop instead.
          isMobile ? "w-0" : sidebarOpen ? "w-60" : "w-0 overflow-hidden",
        )}
      >
        {sidebar({
          isOpen: sidebarOpen,
          isMobile,
          onClose: handleCloseSidebar,
          onToggleCollapse: handleToggleSidebar,
        })}
      </div>

      {/* Main Content Pane */}
      <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden">
        {children({
          isSidebarOpen: sidebarOpen,
          isMobile,
          onToggleSidebar: handleToggleSidebar,
        })}
      </div>
    </div>
  );
};
