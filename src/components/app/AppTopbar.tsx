"use client";

import Link from "next/link";
import Image from "next/image";
import { motion, useMotionValueEvent, useScroll, useReducedMotion } from "framer-motion";
import { useState } from "react";
import { UNIFY_LOGO_PATH } from "@/lib/assets";

/**
 * Floating pill top bar, matching the FED KIIT dashboard shell.
 *
 * It condenses on scroll: the pill tightens, the blur and border strengthen,
 * and the workspace chip drops away. The point is to give back vertical space
 * once the user is reading content, not to decorate - so the transition is
 * driven by actual scroll position and is skipped entirely when the user has
 * asked for reduced motion.
 *
 * Workspace switcher stays a static control until there is real auth - it is
 * rendered disabled rather than faked, so nothing promises more than it does.
 */
export function AppTopbar() {
  const reduceMotion = useReducedMotion();
  const { scrollY } = useScroll();
  const [condensed, setCondensed] = useState(false);

  useMotionValueEvent(scrollY, "change", (latest) => {
    // Hysteresis: separate thresholds for condensing and expanding, so a
    // scroll that hovers near the boundary cannot flicker the header.
    setCondensed((prev) => (prev ? latest > 40 : latest > 72));
  });

  const active = condensed && !reduceMotion;

  return (
    <header className="sticky top-4 z-30 px-4">
      <motion.div
        className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 rounded-full border bg-[#111111]/90 backdrop-blur-xl"
        animate={{
          paddingTop: active ? 6 : 10,
          paddingBottom: active ? 6 : 10,
          paddingLeft: active ? 14 : 18,
          paddingRight: active ? 14 : 18,
          borderColor: active
            ? "rgba(255,255,255,0.14)"
            : "rgba(255,255,255,0.08)",
          boxShadow: active
            ? "0 10px 40px -12px rgba(0,0,0,0.9)"
            : "0 0px 0px 0px rgba(0,0,0,0)",
        }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      >
        <Link href="/" className="flex items-center gap-2.5">
          <motion.span
            animate={{ scale: active ? 0.88 : 1 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-center"
          >
            <Image
              src={UNIFY_LOGO_PATH}
              alt=""
              width={28}
              height={28}
              className="rounded-md"
            />
          </motion.span>
          <span className="font-display text-base font-semibold tracking-tight text-white">
            Unify
          </span>
        </Link>

        <div className="flex items-center gap-2.5">
          <motion.span
            className="hidden items-center gap-2 overflow-hidden rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs whitespace-nowrap text-white/60 sm:inline-flex"
            animate={{
              opacity: active ? 0 : 1,
              width: active ? 0 : "auto",
              paddingLeft: active ? 0 : 12,
              paddingRight: active ? 0 : 12,
              borderWidth: active ? 0 : 1,
            }}
            transition={{ duration: 0.24, ease: "easeOut" }}
          >
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-[var(--status-ok)]"
            />
            FED Labs workspace
          </motion.span>
          <div
            aria-label="Signed in as You"
            title="Signed in as You"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#ff8a2b_0%,#f4320a_100%)] text-xs font-bold text-white"
          >
            Y
          </div>
        </div>
      </motion.div>
    </header>
  );
}
