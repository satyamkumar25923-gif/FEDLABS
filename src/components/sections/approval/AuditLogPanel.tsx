"use client";

import { ClockCounterClockwise } from "@phosphor-icons/react";
import type { ApprovalAuditAction, ApprovalAuditEntry } from "@/types";
import { auditActionLabel } from "./approvalHelpers";

const actionBadgeStyle: Record<ApprovalAuditAction, string> = {
  generated: "border-white/15 bg-white/[0.05] text-white/75",
  edited: "border-sky-400/30 bg-sky-400/10 text-sky-300",
  approved: "border-emerald-500/35 bg-emerald-500/10 text-emerald-400",
  changes_requested: "border-amber-400/35 bg-amber-400/10 text-amber-300",
  rejected: "border-rose-500/35 bg-rose-500/10 text-rose-400",
  reassigned: "border-[#ff8a00]/35 bg-[#ff8a00]/10 text-[#ffae43]",
  permission_updated: "border-[#ff8a00]/35 bg-[#ff8a00]/10 text-[#ffae43]",
  reopened: "border-white/15 bg-white/[0.05] text-white/75",
};

export function AuditLogPanel({ entries }: { entries: ApprovalAuditEntry[] }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <ClockCounterClockwise
            weight="fill"
            size={18}
            className="text-accent-orange"
          />
          <div>
            <p className="text-xs font-semibold text-text-primary">
              Checkpoint &amp; publishing audit trail
            </p>
            <p className="text-[11px] text-text-muted">
              Every draft generation, copy edit, approval, rejection, and permission change is recorded.
            </p>
          </div>
        </div>
        <span className="text-xs font-medium text-text-muted">
          {entries.length} events
        </span>
      </div>

      <ul
        className="max-h-[380px] space-y-2 overflow-y-auto pr-1"
        data-lenis-prevent
      >
        {entries.map((entry) => (
          <li
            key={entry.id}
            className="rounded-xl border border-white/[0.08] bg-[#0a0c10]/85 px-4 py-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${actionBadgeStyle[entry.action]}`}
                >
                  {auditActionLabel[entry.action]}
                </span>
                <span className="text-xs font-semibold text-text-primary">
                  {entry.draftTitle}
                </span>
              </div>
              <span className="font-mono text-[11px] text-white/45">
                {entry.timestamp}
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-text-muted">
              {entry.detail}
            </p>
            <p className="mt-1 text-[11px] text-white/45">
              By <span className="text-white/75">{entry.actor}</span> ·{" "}
              {entry.actorRole}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
