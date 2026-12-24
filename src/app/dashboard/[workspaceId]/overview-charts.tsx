"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AvatarComponent } from "@/components/ui/avatar";
import { getPlatformIcon } from "@/lib/utils";
import { TrendingUp, PieChart as PieChartIcon, Share2, Users } from "lucide-react";

export interface OverviewStats {
  total: number;
  drafts: number;
  pending: number;
  approved: number;
  scheduled: number;
  published: number;
  failed: number;
  rejected?: number;
}

export interface TimelineDay {
  key: string;
  label: string;
  shortDay: string;
  isToday: boolean;
  postsCreated: number;
  scheduledOrPublished: number;
  teamActivity: number;
  calendarEvents: number;
}

export interface PlatformProgressItem {
  platform: string;
  totalPosts: number;
  published: number;
  scheduled: number;
  connectedAccounts: number;
}

export interface MemberProgressItem {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
  department: string | null;
  availability: string;
  postsCreated: number;
  assignedReviews: number;
  assignedEvents: number;
  totalItems: number;
}

interface OverviewChartsProps {
  workspaceId: string;
  stats: OverviewStats;
  timeline: TimelineDay[];
  platformProgress: PlatformProgressItem[];
  memberProgress: MemberProgressItem[];
}

const PIPELINE_SEGMENTS = [
  { key: "published", label: "Published", statusParam: "PUBLISHED", color: "#22C55E" },
  { key: "scheduled", label: "Scheduled", statusParam: "SCHEDULED", color: "#A855F7" },
  { key: "approved", label: "Approved", statusParam: "APPROVED", color: "#10B981" },
  { key: "pending", label: "Pending Review", statusParam: "PENDING_APPROVAL", color: "#F59E0B" },
  { key: "drafts", label: "Drafts", statusParam: "DRAFT", color: "#64748B" },
  { key: "failed", label: "Failed / Rejected", statusParam: "FAILED", color: "#EF4444" },
] as const;

export function OverviewCharts({
  workspaceId,
  stats,
  timeline,
  platformProgress,
  memberProgress,
}: OverviewChartsProps) {
  const [hoveredStage, setHoveredStage] = useState<string | null>(null);
  const [hoveredDayKey, setHoveredDayKey] = useState<string | null>(null);

  const stageValues: Record<string, number> = {
    published: stats.published,
    scheduled: stats.scheduled,
    approved: stats.approved,
    pending: stats.pending,
    drafts: stats.drafts,
    failed: stats.failed + (stats.rejected || 0),
  };

  const totalCount = Math.max(
    stats.total,
    Object.values(stageValues).reduce((a, b) => a + b, 0)
  );
  const completionPct =
    totalCount > 0 ? Math.round(((stats.published + stats.scheduled) / totalCount) * 100) : 0;

  // Build SVG donut arcs
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const segmentsWithGeometry = PIPELINE_SEGMENTS.reduce<
    Array<{
      key: string;
      label: string;
      statusParam: string;
      color: string;
      count: number;
      pct: number;
      dashLength: number;
      dashOffset: number;
    }>
  >((acc, seg) => {
    const count = stageValues[seg.key] || 0;
    const pct = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
    const prevSum = acc.reduce((sum, item) => sum + item.dashLength, 0);
    const dashLength = totalCount > 0 ? (count / totalCount) * circumference : 0;
    acc.push({
      ...seg,
      count,
      pct,
      dashLength,
      dashOffset: -prevSum,
    });
    return acc;
  }, []);

  // Build 14-day SVG bar + trend line data
  const maxDayTotal = Math.max(
    4,
    ...timeline.map((d) => d.postsCreated + d.scheduledOrPublished + d.calendarEvents),
    ...timeline.map((d) => d.teamActivity)
  );
  const hoveredDay = timeline.find((d) => d.key === hoveredDayKey) || timeline.find((d) => d.isToday) || timeline[0];

  const chartWidth = 560;
  const chartHeight = 160;
  const barStep = chartWidth / Math.max(timeline.length, 1);

  const activityPolyline = timeline
    .map((d, i) => {
      const x = i * barStep + barStep / 2;
      const y = chartHeight - 18 - (d.teamActivity / maxDayTotal) * (chartHeight - 36);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const maxPlatformPosts = Math.max(1, ...platformProgress.map((p) => p.totalPosts));
  const maxMemberItems = Math.max(1, ...memberProgress.map((m) => m.totalItems));

  return (
    <div className="space-y-4">
      {/* Row 1: Pipeline Donut + 14-Day Activity & Schedule Graph */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <PieChartIcon className="h-5 w-5 text-accent-orange" />
                Content Workflow Progress
              </CardTitle>
              <p className="text-xs text-white/50 mt-1">
                Breakdown across creation, review, scheduling, and publishing
              </p>
            </div>
            <Badge variant="outline" className="border-accent-orange/40 text-accent-orange">
              {completionPct}% Scheduled / Live
            </Badge>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="flex flex-col sm:flex-row items-center gap-6">
              {/* Donut Chart */}
              <div className="relative h-40 w-40 shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 144 144" className="h-full w-full -rotate-90" role="img" aria-label="Content pipeline donut chart">
                  <circle
                    cx="72"
                    cy="72"
                    r={radius}
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="16"
                  />
                  {totalCount > 0 &&
                    segmentsWithGeometry.map((seg) =>
                      seg.dashLength > 0 ? (
                        <circle
                          key={seg.key}
                          cx="72"
                          cy="72"
                          r={radius}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth={hoveredStage === seg.key ? "19" : "16"}
                          strokeDasharray={`${seg.dashLength} ${circumference}`}
                          strokeDashoffset={seg.dashOffset}
                          className="transition-all duration-200 cursor-pointer"
                          onMouseEnter={() => setHoveredStage(seg.key)}
                          onMouseLeave={() => setHoveredStage(null)}
                        />
                      ) : null
                    )}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  <span className="font-display text-2xl font-bold text-white">
                    {hoveredStage ? stageValues[hoveredStage] : totalCount}
                  </span>
                  <span className="text-[11px] text-white/50">
                    {hoveredStage
                      ? PIPELINE_SEGMENTS.find((s) => s.key === hoveredStage)?.label
                      : "Total Posts"}
                  </span>
                </div>
              </div>

              {/* Pipeline Stage Progress Bars */}
              <div className="flex-1 w-full space-y-2.5">
                {segmentsWithGeometry.map((seg) => (
                  <Link
                    key={seg.key}
                    href={`/dashboard/${workspaceId}/content?status=${seg.statusParam}`}
                    onMouseEnter={() => setHoveredStage(seg.key)}
                    onMouseLeave={() => setHoveredStage(null)}
                    className="block group"
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="flex items-center gap-2 text-white/80 group-hover:text-white">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: seg.color }}
                        />
                        {seg.label}
                      </span>
                      <span className="text-white/60 font-medium">
                        {seg.count} ({seg.pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-surface-elevated overflow-hidden border border-white/5">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${seg.pct}%`,
                          backgroundColor: seg.color,
                        }}
                      />
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 14-Day Activity & Schedule Momentum */}
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-accent-orange" />
                14-Day Output &amp; Activity Trend
              </CardTitle>
              <p className="text-xs text-white/50 mt-1">
                Past 7 days created &amp; activity through next 7 days scheduled work
              </p>
            </div>
            {hoveredDay && (
              <span className="text-[11px] sm:text-xs text-white/75 bg-surface-elevated border border-border-glass rounded-md px-2.5 py-1 self-start sm:self-auto">
                <strong className="text-accent-orange">{hoveredDay.label}:</strong>{" "}
                {hoveredDay.postsCreated} created • {hoveredDay.scheduledOrPublished} sched/live •{" "}
                {hoveredDay.calendarEvents} events • {hoveredDay.teamActivity} logs
              </span>
            )}
          </CardHeader>
          <CardContent className="pt-3">
            <div className="w-full">
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight + 24}`}
                className="w-full h-40 sm:h-48"
                role="img"
                aria-label="14 day progress bar and activity trend chart"
              >
                {/* Horizontal gridlines */}
                {[0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = chartHeight - 18 - ratio * (chartHeight - 36);
                  return (
                    <line
                      key={ratio}
                      x1="0"
                      y1={y}
                      x2={chartWidth}
                      y2={y}
                      stroke="rgba(255,255,255,0.06)"
                      strokeDasharray="3 3"
                    />
                  );
                })}

                {/* Bars per day */}
                {timeline.map((day, idx) => {
                  const groupX = idx * barStep + barStep * 0.18;
                  const colWidth = barStep * 0.64;
                  const createdH = (day.postsCreated / maxDayTotal) * (chartHeight - 36);
                  const schedH = (day.scheduledOrPublished / maxDayTotal) * (chartHeight - 36);
                  const evH = (day.calendarEvents / maxDayTotal) * (chartHeight - 36);
                  const baseLine = chartHeight - 18;
                  const isActive = hoveredDayKey === day.key || (!hoveredDayKey && day.isToday);

                  return (
                    <g
                      key={day.key}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredDayKey(day.key)}
                      onMouseLeave={() => setHoveredDayKey(null)}
                    >
                      <rect
                        x={idx * barStep}
                        y="0"
                        width={barStep}
                        height={chartHeight}
                        fill={isActive ? "rgba(255, 138, 0, 0.08)" : "transparent"}
                      />
                      {/* Created posts */}
                      {createdH > 0 && (
                        <rect
                          x={groupX}
                          y={baseLine - createdH}
                          width={colWidth / 3 - 1}
                          height={Math.max(createdH, 3)}
                          rx="2"
                          fill="#3B82F6"
                        />
                      )}
                      {/* Scheduled / Published */}
                      {schedH > 0 && (
                        <rect
                          x={groupX + colWidth / 3}
                          y={baseLine - schedH}
                          width={colWidth / 3 - 1}
                          height={Math.max(schedH, 3)}
                          rx="2"
                          fill="#FF6200"
                        />
                      )}
                      {/* Calendar work events */}
                      {evH > 0 && (
                        <rect
                          x={groupX + (colWidth / 3) * 2}
                          y={baseLine - evH}
                          width={colWidth / 3 - 1}
                          height={Math.max(evH, 3)}
                          rx="2"
                          fill="#22C55E"
                        />
                      )}
                      <text
                        x={idx * barStep + barStep / 2}
                        y={chartHeight + 6}
                        textAnchor="middle"
                        fontSize="10"
                        fill={day.isToday ? "#FF8A00" : "rgba(255,255,255,0.5)"}
                        fontWeight={day.isToday ? "700" : "400"}
                      >
                        {day.isToday ? "Today" : day.shortDay}
                      </text>
                    </g>
                  );
                })}

                {/* Team activity trend line */}
                {timeline.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#FFAE43"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={activityPolyline}
                    className="pointer-events-none"
                  />
                )}
              </svg>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-white/60 pt-2 border-t border-border-glass">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#3B82F6]" /> Posts Created
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#FF6200]" /> Scheduled / Published
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#22C55E]" /> Calendar Work Events
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-3.5 bg-[#FFAE43]" /> Activity Logs
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Row 2: Platform Distribution + Team Progress */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <Share2 className="h-5 w-5 text-accent-orange" />
                Platform Distribution
              </CardTitle>
              <p className="text-xs text-white/50 mt-1">
                Target channels, scheduled/published ratio, and connected accounts
              </p>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-3">
            {platformProgress.map((item) => {
              const totalWidth = Math.round((item.totalPosts / maxPlatformPosts) * 100);
              const donePct =
                item.totalPosts > 0
                  ? Math.round(((item.published + item.scheduled) / item.totalPosts) * 100)
                  : 0;
              return (
                <div key={item.platform} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 font-medium text-white">
                      <span>{getPlatformIcon(item.platform)}</span>
                      {item.platform}
                    </span>
                    <div className="flex items-center gap-2 text-xs text-white/60">
                      <span>{item.totalPosts} posts</span>
                      <span>•</span>
                      <span>{item.connectedAccounts} accounts</span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-surface-elevated border border-white/5 overflow-hidden flex">
                    <div
                      className="h-full bg-accent-orange transition-all duration-300"
                      style={{ width: `${totalWidth}%` }}
                      title={`${item.totalPosts} total posts (${donePct}% scheduled/published)`}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <Users className="h-5 w-5 text-accent-orange" />
                Team Contribution &amp; Workload
              </CardTitle>
              <p className="text-xs text-white/50 mt-1">
                Posts created, review assignments, and 14-day calendar tasks per member
              </p>
            </div>
            <Link
              href={`/dashboard/${workspaceId}/team`}
              className="text-xs text-accent-orange hover:underline"
            >
              Manage team
            </Link>
          </CardHeader>
          <CardContent className="space-y-3 pt-3">
            {memberProgress.length === 0 ? (
              <p className="text-sm text-white/45 py-6 text-center">No team members yet.</p>
            ) : (
              memberProgress.slice(0, 5).map((member) => {
                const widthPct = Math.round((member.totalItems / maxMemberItems) * 100);
                return (
                  <div key={member.userId} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <AvatarComponent
                          src={member.image}
                          name={member.name}
                          className="h-6 w-6 text-[10px]"
                        />
                        <span className="truncate font-medium text-white">{member.name}</span>
                        {member.department && (
                          <span className="hidden sm:inline text-xs text-white/45">
                            ({member.department})
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-white/60 shrink-0">
                        {member.postsCreated} posts • {member.assignedEvents} events
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-surface-elevated border border-white/5 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#ffae43] to-[#ff6200] transition-all duration-300"
                        style={{ width: `${member.totalItems > 0 ? Math.max(widthPct, 6) : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
