"use client";

import {
  ArrowCounterClockwise,
  CalendarBlank,
  Check,
  CheckCircle,
  Clock,
  ClockCounterClockwise,
  LinkedinLogo,
  Lock,
  NotePencil,
  PencilSimple,
  RedditLogo,
  Robot,
  ShieldCheck,
  SlidersHorizontal,
  Sparkle,
  UserCheck,
  UsersThree,
  WarningCircle,
  XCircle,
  XLogo,
} from "@phosphor-icons/react";
import { useMemo, useRef, useState } from "react";
import { IconBadge } from "@/components/ui/IconBadge";
import { TechCard, TechChip } from "@/components/ui/TechCard";
import {
  approvalAuditSeed,
  approvalDrafts,
  approvalSampleDrafts,
  approvalTeamMembers,
} from "@/lib/content";
import type {
  ApprovalAuditEntry,
  ApprovalDraftItem,
  ApprovalPlatform,
  ApprovalStatus,
  ApprovalTeamMember,
  BrandCheckpointKey,
  WorkflowMode,
} from "@/types";
import {
  approvalRoleMeta,
  approvalStatusMeta,
  brandCheckpointList,
  formatCurrentTime,
  platformMeta,
  scheduleOptions,
} from "./approval/approvalHelpers";
import { AuditLogPanel } from "./approval/AuditLogPanel";
import { PermissionsPanel } from "./approval/PermissionsPanel";

type QueueFilter = "all" | ApprovalStatus;
type StudioTab = "review" | "permissions" | "audit";

const platformIcons = {
  reddit: RedditLogo,
  x: XLogo,
  linkedin: LinkedinLogo,
} as const;

const filterTabs: { id: QueueFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "changes_requested", label: "Revisions" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
];

type ApprovalWorkflowStudioProps = {
  highlighted?: boolean;
  className?: string;
};

export function ApprovalWorkflowStudio({
  highlighted = false,
  className = "mt-10",
}: ApprovalWorkflowStudioProps) {
  const [mode, setMode] = useState<WorkflowMode>("team");
  const [activeTab, setActiveTab] = useState<StudioTab>("review");
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [drafts, setDrafts] = useState<ApprovalDraftItem[]>(approvalDrafts);
  const [members, setMembers] =
    useState<ApprovalTeamMember[]>(approvalTeamMembers);
  const [activeActorId, setActiveActorId] = useState<string>("alex");
  const [selectedId, setSelectedId] = useState<string>(approvalDrafts[0].id);
  const [auditEntries, setAuditEntries] =
    useState<ApprovalAuditEntry[]>(approvalAuditSeed);
  const [platformGuardrails, setPlatformGuardrails] = useState<
    Record<ApprovalPlatform, boolean>
  >({
    reddit: true,
    x: true,
    linkedin: true,
  });

  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const sampleIndexRef = useRef(0);

  const currentActor = useMemo(
    () => members.find((m) => m.id === activeActorId) ?? members[0],
    [activeActorId, members]
  );

  const canApproveCurrent = mode === "solo" || currentActor.canApprove;
  const canPublishCurrent = mode === "solo" || currentActor.canPublish;
  const isAdminCurrent = mode === "solo" || currentActor.role === "admin";

  const counts = useMemo(() => {
    return drafts.reduce(
      (acc, item) => {
        acc[item.status] += 1;
        return acc;
      },
      {
        pending: 0,
        changes_requested: 0,
        approved: 0,
        rejected: 0,
      } satisfies Record<ApprovalStatus, number>
    );
  }, [drafts]);

  const filteredDrafts = useMemo(() => {
    if (filter === "all") return drafts;
    return drafts.filter((d) => d.status === filter);
  }, [drafts, filter]);

  const selectedDraft = useMemo(
    () =>
      drafts.find((d) => d.id === selectedId) ??
      filteredDrafts[0] ??
      drafts[0],
    [drafts, filteredDrafts, selectedId]
  );

  const appendAudit = (
    entry: Omit<ApprovalAuditEntry, "id" | "timestamp">
  ) => {
    setAuditEntries((prev) => [
      {
        ...entry,
        id: `audit-${crypto.randomUUID()}`,
        timestamp: formatCurrentTime(),
      },
      ...prev,
    ]);
  };

  const actorLabel = mode === "solo" ? "Solo Founder" : currentActor.name;
  const actorRoleLabel =
    mode === "solo" ? "Owner" : approvalRoleMeta[currentActor.role].label;

  const selectDraft = (draft: ApprovalDraftItem) => {
    setSelectedId(draft.id);
    setIsEditing(false);
    setEditValue(draft.content);
    setReviewNote(draft.reviewerNote ?? "");
    setActiveTab("review");
  };

  const handleModeChange = (nextMode: WorkflowMode) => {
    setMode(nextMode);
    if (nextMode === "solo" && activeTab === "permissions") {
      setActiveTab("review");
    }
  };

  const handleStartEdit = () => {
    if (!selectedDraft) return;
    setEditValue(selectedDraft.content);
    setIsEditing(true);
  };

  const handleSaveEdit = () => {
    if (!selectedDraft) return;
    const trimmed = editValue.trim();
    if (!trimmed) return;

    setDrafts((prev) =>
      prev.map((d) =>
        d.id === selectedDraft.id
          ? { ...d, content: trimmed, updatedAt: "Just now" }
          : d
      )
    );
    setIsEditing(false);
    appendAudit({
      draftId: selectedDraft.id,
      draftTitle: selectedDraft.title,
      actor: actorLabel,
      actorRole: actorRoleLabel,
      action: "edited",
      detail: "Updated AI-generated post copy during pre-publish review.",
    });
  };

  const handleToggleCheckpoint = (key: BrandCheckpointKey) => {
    if (!selectedDraft) return;
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === selectedDraft.id
          ? {
              ...d,
              checkpoints: {
                ...d.checkpoints,
                [key]: !d.checkpoints[key],
              },
              updatedAt: "Just now",
            }
          : d
      )
    );
  };

  const handleScheduleChange = (scheduledFor: string) => {
    if (!selectedDraft) return;
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === selectedDraft.id
          ? { ...d, scheduledFor, updatedAt: "Just now" }
          : d
      )
    );
  };

  const handleAssignReviewer = (reviewerId: string) => {
    if (!selectedDraft || !isAdminCurrent) return;
    const assignee = members.find((m) => m.id === reviewerId);
    if (!assignee) return;

    setDrafts((prev) =>
      prev.map((d) =>
        d.id === selectedDraft.id
          ? { ...d, assignedReviewerId: reviewerId, updatedAt: "Just now" }
          : d
      )
    );
    appendAudit({
      draftId: selectedDraft.id,
      draftTitle: selectedDraft.title,
      actor: actorLabel,
      actorRole: actorRoleLabel,
      action: "reassigned",
      detail: `Assigned approval responsibility to ${assignee.name} (${approvalRoleMeta[assignee.role].label}).`,
    });
  };

  const handleDecision = (nextStatus: ApprovalStatus) => {
    if (!selectedDraft) return;
    if (nextStatus !== "pending" && !canApproveCurrent) return;

    const noteText = reviewNote.trim();
    const resolvedNote =
      nextStatus === "changes_requested"
        ? noteText || "Please refine tone and alignment before publishing."
        : nextStatus === "rejected"
          ? noteText || "Blocked from publishing — does not meet brand guidelines."
          : noteText || undefined;

    const nextSchedule =
      nextStatus === "rejected"
        ? "Blocked"
        : selectedDraft.scheduledFor === "Blocked"
          ? "Tomorrow · 9:00 AM"
          : selectedDraft.scheduledFor;

    setDrafts((prev) =>
      prev.map((d) =>
        d.id === selectedDraft.id
          ? {
              ...d,
              status: nextStatus,
              scheduledFor: nextSchedule,
              reviewerNote: resolvedNote,
              updatedAt: "Just now",
            }
          : d
      )
    );
    setReviewNote(resolvedNote ?? "");

    const actionMap: Record<ApprovalStatus, ApprovalAuditEntry["action"]> = {
      approved: "approved",
      changes_requested: "changes_requested",
      rejected: "rejected",
      pending: "reopened",
    };

    const detailMap: Record<ApprovalStatus, string> = {
      approved: canPublishCurrent
        ? `Approved and scheduled for ${nextSchedule}.`
        : "Content approved at checkpoint (awaiting Admin publish sign-off).",
      changes_requested: `Requested revisions: "${resolvedNote}"`,
      rejected: `Rejected and blocked from publishing: "${resolvedNote}"`,
      pending: "Re-opened draft for another review pass.",
    };

    appendAudit({
      draftId: selectedDraft.id,
      draftTitle: selectedDraft.title,
      actor: actorLabel,
      actorRole: actorRoleLabel,
      action: actionMap[nextStatus],
      detail: detailMap[nextStatus],
    });
  };

  const handleToggleMemberPermission = (
    memberId: string,
    field: "canApprove" | "canPublish"
  ) => {
    if (!isAdminCurrent) return;
    const target = members.find((m) => m.id === memberId);
    if (!target || target.role === "admin") return;

    const nextValue = !target[field];
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, [field]: nextValue } : m))
    );

    appendAudit({
      draftId: "permissions",
      draftTitle: `${target.name} · Permissions`,
      actor: actorLabel,
      actorRole: actorRoleLabel,
      action: "permission_updated",
      detail: `${nextValue ? "Granted" : "Revoked"} ${
        field === "canApprove" ? "approval authority" : "publishing permission"
      } for ${target.name}.`,
    });
  };

  const handleTogglePlatformGuardrail = (platform: ApprovalPlatform) => {
    if (!isAdminCurrent) return;
    const nextValue = !platformGuardrails[platform];
    setPlatformGuardrails((prev) => ({
      ...prev,
      [platform]: nextValue,
    }));
    appendAudit({
      draftId: "guardrails",
      draftTitle: `${platformMeta[platform].label} channel guardrail`,
      actor: actorLabel,
      actorRole: actorRoleLabel,
      action: "permission_updated",
      detail: `${
        nextValue ? "Enabled" : "Disabled"
      } mandatory pre-publish approval checkpoint for ${platformMeta[platform].label}.`,
    });
  };

  const handleSimulateDraft = () => {
    const template =
      approvalSampleDrafts[
        sampleIndexRef.current % approvalSampleDrafts.length
      ];
    sampleIndexRef.current += 1;

    const newDraft: ApprovalDraftItem = {
      ...template,
      id: `draft-sim-${crypto.randomUUID()}`,
      status: "pending",
      updatedAt: "Just now",
    };

    setDrafts((prev) => [newDraft, ...prev]);
    setFilter("all");
    setSelectedId(newDraft.id);
    setIsEditing(false);
    setEditValue(newDraft.content);
    setReviewNote("");
    setActiveTab("review");

    appendAudit({
      draftId: newDraft.id,
      draftTitle: newDraft.title,
      actor: newDraft.agentName,
      actorRole: "AI Agent",
      action: "generated",
      detail: `Generated new ${platformMeta[newDraft.platform].label} draft and held at pre-publish checkpoint.`,
    });
  };

  const handleResetDemo = () => {
    setDrafts(approvalDrafts);
    setMembers(approvalTeamMembers);
    setAuditEntries(approvalAuditSeed);
    setPlatformGuardrails({ reddit: true, x: true, linkedin: true });
    setActiveActorId("alex");
    setFilter("all");
    setSelectedId(approvalDrafts[0].id);
    setIsEditing(false);
    setEditValue(approvalDrafts[0].content);
    setReviewNote("");
    setActiveTab("review");
  };

  const verifiedCount = selectedDraft
    ? brandCheckpointList.filter((c) => selectedDraft.checkpoints[c.key]).length
    : 0;
  const SelectedPlatformIcon = selectedDraft
    ? platformIcons[selectedDraft.platform]
    : RedditLogo;
  const selectedStatus = selectedDraft
    ? approvalStatusMeta[selectedDraft.status]
    : approvalStatusMeta.pending;
  const assignedMember = selectedDraft
    ? members.find((m) => m.id === selectedDraft.assignedReviewerId)
    : undefined;
  const approvers = members.filter((m) => m.canApprove);

  return (
    <div id="approval-workflow-studio" className={`scroll-mt-24 ${className}`}>
      <TechCard
        size="lg"
        variant="featured"
        className={`transition-all duration-300 ${
          highlighted ? "ring-1 ring-[#ff8a00]/60" : ""
        }`}
        innerClassName="p-5 sm:p-7"
      >
        {/* Studio Header */}
        <div className="flex flex-col gap-5 border-b border-white/[0.08] pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <IconBadge icon={ShieldCheck} size="md" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="eyebrow text-accent-orange">
                  Interactive feature · Approval workflows
                </p>
                <TechChip accent>Pre-publish guardrails</TechChip>
              </div>
              <h3 className="mt-1.5 text-xl font-bold text-text-primary sm:text-2xl">
                Review, edit, and govern AI content before it goes live
              </h3>
              <p className="mt-1 max-w-2xl text-sm text-text-muted">
                Inspect AI-generated drafts and scheduled posts against your
                brand identity, enforce role-based publishing permissions for
                teams, or run personal checkpoints as a solo founder.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Solo vs Team Mode Switcher */}
            <div
              className="inline-flex rounded-xl border border-white/[0.1] bg-[#0a0c10] p-1"
              role="group"
              aria-label="Workflow mode"
            >
              <button
                type="button"
                onClick={() => handleModeChange("solo")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === "solo"
                    ? "bg-gradient-to-r from-[#ffb347] via-[#ff7a00] to-[#ff3c00] text-white"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <UserCheck weight="fill" size={14} />
                Solo founder
              </button>
              <button
                type="button"
                onClick={() => handleModeChange("team")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === "team"
                    ? "bg-gradient-to-r from-[#ffb347] via-[#ff7a00] to-[#ff3c00] text-white"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <UsersThree weight="fill" size={14} />
                Team workflow
              </button>
            </div>

            <button
              type="button"
              onClick={handleSimulateDraft}
              className="inline-flex items-center gap-1.5 border border-[#ff8a00]/40 bg-[#ff8a00]/10 px-3.5 py-2 text-xs font-semibold text-[#ffae43] transition-colors hover:bg-[#ff8a00]/20"
              style={{
                clipPath:
                  "polygon(0 7px, 7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%)",
              }}
            >
              <Sparkle weight="fill" size={14} />
              Simulate AI draft
            </button>

            <button
              type="button"
              onClick={handleResetDemo}
              title="Reset workflow demo"
              aria-label="Reset workflow demo"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.03] text-white/60 transition-colors hover:border-white/25 hover:text-white"
            >
              <ArrowCounterClockwise weight="bold" size={15} />
            </button>
          </div>
        </div>

        {/* Summary KPI + Role Switcher Bar */}
        <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#0a0c10]/90 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#ff8a00]/30 bg-[#ff8a00]/10 px-2.5 py-1 text-xs font-medium text-[#ffae43]">
              <Clock weight="fill" size={13} />
              {counts.pending} pending
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-400/10 px-2.5 py-1 text-xs font-medium text-amber-300">
              <NotePencil weight="fill" size={13} />
              {counts.changes_requested} revisions
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400">
              <CheckCircle weight="fill" size={13} />
              {counts.approved} approved
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-400">
              <XCircle weight="fill" size={13} />
              {counts.rejected} rejected
            </span>
          </div>

          {mode === "team" ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-white/45">
                Acting as:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {members.map((member) => {
                  const selected = member.id === currentActor.id;
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => setActiveActorId(member.id)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        selected
                          ? "border-[#ff8a00]/60 bg-[#ff8a00]/15 text-white"
                          : "border-white/[0.08] bg-white/[0.02] text-white/55 hover:border-white/20 hover:text-white"
                      }`}
                    >
                      {member.name.split(" ")[0]} ·{" "}
                      <span className="text-white/60">
                        {approvalRoleMeta[member.role].label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="text-xs text-text-muted">
              Personal checkpoint active ·{" "}
              <span className="text-white">
                Only you can approve &amp; publish AI drafts
              </span>
            </p>
          )}
        </div>

        {/* Main Workspace Grid */}
        <div className="mt-6 grid gap-6 lg:grid-cols-[340px_1fr]">
          {/* Left Column: Approval Queue */}
          <div className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#0a0c10]/85 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                Content review queue
              </p>
              <span className="text-xs text-white/45">
                {filteredDrafts.length} items
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {filterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    filter === tab.id
                      ? "bg-white text-black"
                      : "bg-white/[0.06] text-white/55 hover:bg-white/[0.12] hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <ul
              className="mt-3 max-h-[440px] space-y-2 overflow-y-auto pr-1"
              data-lenis-prevent
            >
              {filteredDrafts.length > 0 ? (
                filteredDrafts.map((item) => {
                  const Icon = platformIcons[item.platform];
                  const status = approvalStatusMeta[item.status];
                  const isSelected = selectedDraft?.id === item.id;
                  const assignee = members.find(
                    (m) => m.id === item.assignedReviewerId
                  );

                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => selectDraft(item)}
                        className={`w-full rounded-xl border p-3 text-left transition-all ${
                          isSelected
                            ? "border-[#ff8a00]/55 bg-[#ff8a00]/[0.08]"
                            : "border-white/[0.07] bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.04]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/75">
                            <Icon weight="fill" size={14} />
                            {item.channelLabel}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${status.badgeClass}`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${status.dotClass}`}
                            />
                            {status.label}
                          </span>
                        </div>

                        <p className="mt-2 truncate text-sm font-semibold text-text-primary">
                          {item.title}
                        </p>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-text-muted">
                          {item.content}
                        </p>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/45">
                          <span>
                            {item.agentName} · {item.scheduledFor}
                          </span>
                          {mode === "team" && assignee && (
                            <span className="text-white/65">
                              Reviewer: {assignee.name.split(" ")[0]}
                            </span>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })
              ) : (
                <li className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-xs text-text-muted">
                  No drafts in this status filter.
                </li>
              )}
            </ul>
          </div>

          {/* Right Column: Review Inspector / Permissions / Audit */}
          <div className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#0a0c10]/85 p-4 sm:p-5">
            {/* Workspace Sub-tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab("review")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeTab === "review"
                      ? "bg-white/12 text-white"
                      : "text-white/55 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <ShieldCheck weight="fill" size={14} />
                  Review &amp; publish
                </button>

                {mode === "team" && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("permissions")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      activeTab === "permissions"
                        ? "bg-white/12 text-white"
                        : "text-white/55 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    <SlidersHorizontal weight="fill" size={14} />
                    Roles &amp; permissions
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveTab("audit")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeTab === "audit"
                      ? "bg-white/12 text-white"
                      : "text-white/55 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <ClockCounterClockwise weight="fill" size={14} />
                  Audit log ({auditEntries.length})
                </button>
              </div>

              {selectedDraft && activeTab === "review" && (
                <span className="text-[11px] text-white/45">
                  Updated {selectedDraft.updatedAt}
                </span>
              )}
            </div>

            {activeTab === "permissions" && mode === "team" && (
              <div className="mt-5">
                <PermissionsPanel
                  members={members}
                  currentActor={currentActor}
                  platformGuardrails={platformGuardrails}
                  onToggleMemberPermission={handleToggleMemberPermission}
                  onTogglePlatformGuardrail={handleTogglePlatformGuardrail}
                />
              </div>
            )}

            {activeTab === "audit" && (
              <div className="mt-5">
                <AuditLogPanel entries={auditEntries} />
              </div>
            )}

            {activeTab === "review" && selectedDraft && (
              <div className="mt-5 space-y-5">
                {/* Draft Metadata Header */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-xs font-medium text-white">
                        <SelectedPlatformIcon weight="fill" size={14} />
                        {platformMeta[selectedDraft.platform].label} ·{" "}
                        {selectedDraft.targetHandle}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[11px] text-white/65">
                        <Robot weight="fill" size={13} className="text-accent-orange" />
                        {selectedDraft.agentName}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${selectedStatus.badgeClass}`}
                      >
                        {selectedStatus.label}
                      </span>
                      <span className="text-[11px] text-white/45">
                        {platformGuardrails[selectedDraft.platform]
                          ? "Checkpoint enforced"
                          : "Auto-publish channel"}
                      </span>
                    </div>
                    <h4 className="mt-2.5 text-lg font-bold text-text-primary">
                      {selectedDraft.title}
                    </h4>
                    <p className="mt-0.5 text-xs text-text-muted">
                      Objective:{" "}
                      <span className="text-white/85">
                        {selectedDraft.objective}
                      </span>{" "}
                      · Destination:{" "}
                      <span className="text-white/85">
                        {selectedDraft.channelLabel}
                      </span>
                    </p>
                  </div>

                  {/* Schedule & Reviewer Controls */}
                  <div className="flex flex-wrap gap-2">
                    <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wider text-white/45">
                      Schedule slot
                      <span className="relative flex items-center">
                        <CalendarBlank
                          weight="fill"
                          size={13}
                          className="pointer-events-none absolute left-2.5 text-accent-orange"
                        />
                        <select
                          value={
                            scheduleOptions.includes(selectedDraft.scheduledFor)
                              ? selectedDraft.scheduledFor
                              : scheduleOptions[0]
                          }
                          disabled={selectedDraft.status === "rejected"}
                          onChange={(e) => handleScheduleChange(e.target.value)}
                          className="rounded-lg border border-white/12 bg-[#12141a] py-1.5 pl-7 pr-3 text-xs font-medium text-white focus:border-[#ff8a00]/60 focus:outline-none disabled:opacity-50"
                        >
                          {scheduleOptions.map((slot) => (
                            <option key={slot} value={slot}>
                              {slot}
                            </option>
                          ))}
                        </select>
                      </span>
                    </label>

                    {mode === "team" && (
                      <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wider text-white/45">
                        Assigned reviewer
                        <select
                          value={selectedDraft.assignedReviewerId}
                          disabled={!isAdminCurrent}
                          onChange={(e) =>
                            handleAssignReviewer(e.target.value)
                          }
                          className="rounded-lg border border-white/12 bg-[#12141a] px-2.5 py-1.5 text-xs font-medium text-white focus:border-[#ff8a00]/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-65"
                        >
                          {approvers.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.name} (
                              {approvalRoleMeta[member.role].label})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                </div>

                {/* Editable AI Content Box */}
                <div className="rounded-xl border border-white/[0.09] bg-[#101319] p-4">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                      AI-generated content preview
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] text-white/45">
                        {(isEditing ? editValue : selectedDraft.content).length}{" "}
                        / {platformMeta[selectedDraft.platform].maxChars} chars
                      </span>
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={handleStartEdit}
                          className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-white/80 transition-colors hover:border-[#ff8a00]/50 hover:text-white"
                        >
                          <PencilSimple weight="fill" size={12} />
                          Edit draft
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="space-y-2.5">
                      <textarea
                        rows={5}
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        aria-label="Edit AI-generated draft content"
                        className="w-full rounded-xl border border-[#ff8a00]/40 bg-[#090b0f] p-3 text-sm leading-relaxed text-white focus:border-[#ff8a00] focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setIsEditing(false)}
                          className="rounded-lg border border-white/12 px-3 py-1.5 text-xs font-medium text-white/65 hover:text-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveEdit}
                          className="rounded-lg bg-gradient-to-r from-[#ffb347] via-[#ff7a00] to-[#ff3c00] px-3.5 py-1.5 text-xs font-semibold text-white"
                        >
                          Save changes
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="whitespace-pre-line text-sm leading-relaxed text-white/90">
                      {selectedDraft.content}
                    </p>
                  )}
                </div>

                {/* Brand Identity & Objectives Checkpoints */}
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                      Brand alignment checkpoints
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        verifiedCount === brandCheckpointList.length
                          ? "text-emerald-400"
                          : "text-[#ffae43]"
                      }`}
                    >
                      {verifiedCount}/{brandCheckpointList.length} verified
                    </span>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-3">
                    {brandCheckpointList.map((checkpoint) => {
                      const checked = selectedDraft.checkpoints[checkpoint.key];
                      return (
                        <button
                          key={checkpoint.key}
                          type="button"
                          onClick={() =>
                            handleToggleCheckpoint(checkpoint.key)
                          }
                          className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                            checked
                              ? "border-emerald-500/35 bg-emerald-500/[0.07]"
                              : "border-white/[0.08] bg-white/[0.02] hover:border-white/20"
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? "border-emerald-400 bg-emerald-400 text-black"
                                : "border-white/25 bg-transparent text-transparent"
                            }`}
                          >
                            <Check weight="bold" size={11} />
                          </span>
                          <div>
                            <p className="text-xs font-semibold text-text-primary">
                              {checkpoint.label}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-text-muted">
                              {checkpoint.hint}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Review Feedback Note */}
                <div>
                  <label
                    htmlFor="approval-review-note"
                    className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-white/50"
                  >
                    Reviewer note / feedback (logged for accountability)
                  </label>
                  <input
                    id="approval-review-note"
                    type="text"
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder="Add brand tone notes, edit requests, or rejection reason..."
                    className="w-full rounded-xl border border-white/10 bg-[#0d1016] px-3.5 py-2.5 text-xs text-white placeholder:text-white/35 focus:border-[#ff8a00]/60 focus:outline-none"
                  />
                </div>

                {/* Role-Based Publishing Controls */}
                {!canApproveCurrent ? (
                  <div className="flex flex-col gap-3 rounded-xl border border-[#ff8a00]/30 bg-[#ff8a00]/[0.07] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-2.5">
                      <Lock
                        weight="fill"
                        size={17}
                        className="mt-0.5 shrink-0 text-accent-orange"
                      />
                      <div>
                        <p className="text-xs font-semibold text-text-primary">
                          Publishing restricted by role permissions
                        </p>
                        <p className="mt-0.5 text-[11px] text-text-muted">
                          {currentActor.name} (
                          {approvalRoleMeta[currentActor.role].label}) can edit
                          drafts and leave feedback, but only{" "}
                          {assignedMember
                            ? assignedMember.name
                            : "an authorised Reviewer"}{" "}
                          or an Admin can approve &amp; publish.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveActorId("alex")}
                      className="shrink-0 rounded-lg border border-[#ff8a00]/40 bg-[#ff8a00]/15 px-3 py-1.5 text-xs font-semibold text-[#ffae43] transition-colors hover:bg-[#ff8a00]/25"
                    >
                      Switch to Admin
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 border-t border-white/[0.08] pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2 text-xs text-text-muted">
                      {!canPublishCurrent ? (
                        <>
                          <WarningCircle
                            weight="fill"
                            size={15}
                            className="text-amber-300"
                          />
                          <span>
                            Reviewer access: can approve copy; Admin needed for
                            live publish.
                          </span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck
                            weight="fill"
                            size={15}
                            className="text-accent-orange"
                          />
                          <span>
                            {mode === "solo"
                              ? "Solo founder checkpoint ready"
                              : `Authorised as ${currentActor.name} (${approvalRoleMeta[currentActor.role].label})`}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(selectedDraft.status === "approved" ||
                        selectedDraft.status === "rejected") && (
                        <button
                          type="button"
                          onClick={() => handleDecision("pending")}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-white/75 transition-colors hover:border-white/30 hover:text-white"
                        >
                          <ArrowCounterClockwise weight="bold" size={13} />
                          Re-open
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDecision("rejected")}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/20"
                      >
                        <XCircle weight="fill" size={14} />
                        Reject
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDecision("changes_requested")}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-400/20"
                      >
                        <NotePencil weight="fill" size={14} />
                        Request changes
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDecision("approved")}
                        className="inline-flex items-center gap-1.5 bg-gradient-to-r from-[#ffb347] via-[#ff7a00] to-[#ff3c00] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                        style={{
                          clipPath:
                            "polygon(0 7px, 7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%)",
                        }}
                      >
                        <CheckCircle weight="fill" size={14} />
                        {canPublishCurrent
                          ? "Approve & schedule"
                          : "Approve copy"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </TechCard>
    </div>
  );
}
