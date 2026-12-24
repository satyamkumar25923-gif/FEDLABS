import type {
  ApprovalAuditAction,
  ApprovalPlatform,
  ApprovalRole,
  ApprovalStatus,
  BrandCheckpointKey,
} from "@/types";

export const approvalStatusMeta: Record<
  ApprovalStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  pending: {
    label: "Pending review",
    badgeClass:
      "border-[#ff8a00]/35 bg-[#ff8a00]/10 text-[#ffae43]",
    dotClass: "bg-[#ff8a00]",
  },
  changes_requested: {
    label: "Needs revision",
    badgeClass:
      "border-amber-400/30 bg-amber-400/10 text-amber-300",
    dotClass: "bg-amber-400",
  },
  approved: {
    label: "Approved & scheduled",
    badgeClass:
      "border-emerald-500/35 bg-emerald-500/10 text-emerald-400",
    dotClass: "bg-emerald-400",
  },
  rejected: {
    label: "Rejected",
    badgeClass:
      "border-rose-500/35 bg-rose-500/10 text-rose-400",
    dotClass: "bg-rose-400",
  },
};

export const approvalRoleMeta: Record<
  ApprovalRole,
  { label: string; className: string }
> = {
  admin: {
    label: "Admin",
    className: "border-[#ff8a00]/35 bg-[#ff8a00]/12 text-[#ffae43]",
  },
  reviewer: {
    label: "Reviewer",
    className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
  },
  contributor: {
    label: "Contributor",
    className: "border-white/15 bg-white/[0.05] text-white/65",
  },
};

export const platformMeta: Record<
  ApprovalPlatform,
  { label: string; maxChars: number }
> = {
  reddit: { label: "Reddit", maxChars: 1000 },
  x: { label: "X", maxChars: 280 },
  linkedin: { label: "LinkedIn", maxChars: 1200 },
};

export const brandCheckpointList: {
  key: BrandCheckpointKey;
  label: string;
  hint: string;
}[] = [
  {
    key: "brandIdentity",
    label: "Brand identity",
    hint: "Accurate product positioning & founder-first framing",
  },
  {
    key: "communicationStyle",
    label: "Communication style",
    hint: "Practical, human tone without off-brand hype",
  },
  {
    key: "marketingObjective",
    label: "Marketing objective",
    hint: "Clear CTA & goal alignment for the target channel",
  },
];

export const scheduleOptions = [
  "Publish immediately on approval",
  "Today · 4:30 PM",
  "Today · 6:15 PM",
  "Tomorrow · 9:00 AM",
  "Thu · 11:00 AM",
];

export const auditActionLabel: Record<ApprovalAuditAction, string> = {
  generated: "AI Draft Created",
  edited: "Copy Edited",
  approved: "Approved & Queued",
  changes_requested: "Changes Requested",
  rejected: "Rejected",
  reassigned: "Reviewer Assigned",
  permission_updated: "Permissions Updated",
  reopened: "Re-opened",
};

export function formatCurrentTime(): string {
  const now = new Date();
  return now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
