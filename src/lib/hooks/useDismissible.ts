"use client";

import { useEffect, RefObject } from "react";

interface UseDismissibleOptions {
  isOpen: boolean;
  onClose: () => void;
  containerRef?: RefObject<HTMLElement | null>;
  closeOnEscape?: boolean;
}

/**
 * Enterprise outside-click & Escape-key dismissal hook for popovers, dropdowns,
 * and floating panels.
 */
export function useDismissible({
  isOpen,
  onClose,
  containerRef,
  closeOnEscape = true,
}: UseDismissibleOptions): void {
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (!containerRef?.current) return;
      const target = event.target as Node | null;
      if (target && !containerRef.current.contains(target)) {
        onClose();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (closeOnEscape && event.key === "Escape") {
        onClose();
      }
    };

    if (containerRef) {
      document.addEventListener("mousedown", handlePointerDown);
      document.addEventListener("touchstart", handlePointerDown);
    }
    if (closeOnEscape) {
      document.addEventListener("keydown", handleKeyDown);
    }

    return () => {
      if (containerRef) {
        document.removeEventListener("mousedown", handlePointerDown);
        document.removeEventListener("touchstart", handlePointerDown);
      }
      if (closeOnEscape) {
        document.removeEventListener("keydown", handleKeyDown);
      }
    };
  }, [isOpen, onClose, containerRef, closeOnEscape]);
}
