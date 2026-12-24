"use client";

import {
  Check,
  LinkedinLogo,
  Lock,
  RedditLogo,
  ShieldCheck,
  UserGear,
  XLogo,
} from "@phosphor-icons/react";
import type { ApprovalPlatform, ApprovalTeamMember } from "@/types";
import { approvalRoleMeta, platformMeta } from "./approvalHelpers";

type PermissionsPanelProps = {
  members: ApprovalTeamMember[];
  currentActor: ApprovalTeamMember;
  platformGuardrails: Record<ApprovalPlatform, boolean>;
  onToggleMemberPermission: (
    memberId: string,
    field: "canApprove" | "canPublish"
  ) => void;
  onTogglePlatformGuardrail: (platform: ApprovalPlatform) => void;
};

const platformIcons = {
  reddit: RedditLogo,
  x: XLogo,
  linkedin: LinkedinLogo,
} as const;

export function PermissionsPanel({
  members,
  currentActor,
  platformGuardrails,
  onToggleMemberPermission,
  onTogglePlatformGuardrail,
}: PermissionsPanelProps) {
  const isAdmin = currentActor.role === "admin";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <UserGear weight="fill" size={18} className="text-accent-orange" />
          <div>
            <p className="text-xs font-semibold text-text-primary">
              Role-based publishing governance
            </p>
            <p className="text-[11px] text-text-muted">
              {isAdmin
                ? "Acting as Admin — assign approval authority and platform checkpoints."
                : `Acting as ${currentActor.name} (${approvalRoleMeta[currentActor.role].label}) — read-only view. Switch to Admin to edit permissions.`}
            </p>
          </div>
        </div>
        {!isAdmin && (
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-text-muted">
            <Lock weight="fill" size={12} />
            Admin only
          </span>
        )}
      </div>

      <div>
        <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
          Pre-publish platform checkpoints
        </p>
        <div className="grid gap-2.5 sm:grid-cols-3">
          {(Object.keys(platformMeta) as ApprovalPlatform[]).map((platform) => {
            const Icon = platformIcons[platform];
            const required = platformGuardrails[platform];

            return (
              <button
                key={platform}
                type="button"
                disabled={!isAdmin}
                onClick={() => onTogglePlatformGuardrail(platform)}
                className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                  required
                    ? "border-[#ff8a00]/35 bg-[#ff8a00]/[0.07]"
                    : "border-white/[0.08] bg-white/[0.02]"
                } ${isAdmin ? "hover:border-[#ff8a00]/55" : "cursor-not-allowed opacity-70"}`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon weight="fill" size={16} className="text-text-primary" />
                  <div>
                    <p className="text-xs font-semibold text-text-primary">
                      {platformMeta[platform].label}
                    </p>
                    <p className="text-[11px] text-text-muted">
                      {required ? "Approval required" : "Auto-publish"}
                    </p>
                  </div>
                </div>
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded border transition-colors ${
                    required
                      ? "border-[#ff8a00] bg-[#ff8a00] text-black"
                      : "border-white/20 bg-transparent text-transparent"
                  }`}
                >
                  <Check weight="bold" size={12} />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
          Team roles &amp; publishing authority
        </p>
        <div className="space-y-2">
          {members.map((member) => {
            const roleBadge = approvalRoleMeta[member.role];
            const isMemberAdmin = member.role === "admin";

            return (
              <div
                key={member.id}
                className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#0a0c10]/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-text-primary">
                      {member.name}
                    </p>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${roleBadge.className}`}
                    >
                      {roleBadge.label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-text-muted">{member.title}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!isAdmin || isMemberAdmin}
                    onClick={() =>
                      onToggleMemberPermission(member.id, "canApprove")
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      member.canApprove
                        ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                        : "border-white/10 bg-white/[0.03] text-white/45"
                    } ${
                      isAdmin && !isMemberAdmin
                        ? "hover:border-white/25"
                        : "cursor-not-allowed opacity-80"
                    }`}
                  >
                    <ShieldCheck weight="fill" size={13} />
                    Can approve
                  </button>

                  <button
                    type="button"
                    disabled={!isAdmin || isMemberAdmin}
                    onClick={() =>
                      onToggleMemberPermission(member.id, "canPublish")
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      member.canPublish
                        ? "border-[#ff8a00]/35 bg-[#ff8a00]/10 text-[#ffae43]"
                        : "border-white/10 bg-white/[0.03] text-white/45"
                    } ${
                      isAdmin && !isMemberAdmin
                        ? "hover:border-white/25"
                        : "cursor-not-allowed opacity-80"
                    }`}
                  >
                    <Check weight="bold" size={12} />
                    Can publish
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
