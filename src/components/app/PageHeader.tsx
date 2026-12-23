"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { Icon } from "@phosphor-icons/react";

/** Consistent, lightly animated page heading for every dashboard surface. */
export function PageHeader({
  eyebrow,
  title,
  description,
  icon: HeaderIcon,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  icon?: Icon;
  action?: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      className="mb-6 flex items-start gap-4"
      initial={reduceMotion ? false : { opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      {HeaderIcon ? (
        <span className="dash-icon-chip mt-0.5 shrink-0" aria-hidden="true">
          <HeaderIcon size={18} weight="fill" />
        </span>
      ) : null}

      <div className="min-w-0 flex-1">
        {eyebrow ? <p className="dash-label mb-1">{eyebrow}</p> : null}
        <h1 className="font-display text-xl font-semibold tracking-tight text-white sm:text-2xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--dash-body)]">
            {description}
          </p>
        ) : null}
      </div>

      {action ? <div className="shrink-0">{action}</div> : null}
    </motion.div>
  );
}
