"use client";

import Lenis from "lenis";
import { useEffect } from "react";

const HEADER_OFFSET = 72;

export function SmoothScroll({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (prefersReducedMotion) return;

    const lenis = new Lenis({
      autoRaf: true,
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - 2 ** (-10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.9,
      touchMultiplier: 1.1,
      anchors: {
        offset: -HEADER_OFFSET,
      },
      // Lenis hijacks wheel/touchpad events on the whole page. Without these,
      // any inner scroll area (a modal body, a long panel) cannot be scrolled
      // with a mouse or touchpad - only by dragging its scrollbar - because
      // Lenis consumes the event and scrolls the page behind it instead.
      // allowNestedScroll hands the event to any scrollable descendant;
      // prevent covers dialogs whose content is not (yet) overflowing.
      allowNestedScroll: true,
      prevent: (node) =>
        node.getAttribute("role") === "dialog" ||
        node.getAttribute("aria-modal") === "true",
    });

    document.documentElement.classList.add("lenis", "lenis-smooth");

    return () => {
      lenis.destroy();
      document.documentElement.classList.remove("lenis", "lenis-smooth");
    };
  }, []);

  return children;
}
