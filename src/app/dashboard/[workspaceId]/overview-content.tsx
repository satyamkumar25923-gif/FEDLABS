"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AvatarComponent } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  FileText,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  Users,
  Calendar,
  Link2,
  Plus,
  ExternalLink,
  MoreHorizontal,
} from "lucide-react";
import { formatRelativeTime, getStatusColor, getPlatformIcon } from "@/lib/utils";
import { cn } from "@/lib/utils";
import {
  OverviewCharts,
  type TimelineDay,
  type PlatformProgressItem,
  type MemberProgressItem,
} from "./overview-charts";

interface StatCardProps {
  title: string;
  value: number;
  icon: React.ReactNode;
  color: string;
  href?: string;
}

function StatCard({ title, value, icon, color, href }: StatCardProps) {
  return (
    <Card>
      <CardContent className="p-4 sm:p-6">
        {href ? (
          <Link href={href} className="block hover:opacity-80 transition-opacity">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs sm:text-sm text-white/50 truncate">{title}</p>
                <p className="text-2xl sm:text-3xl font-bold mt-1">{value}</p>
              </div>
              <div className={cn("p-2.5 sm:p-3 rounded-xl shrink-0", color)}>
                {icon}
              </div>
            </div>
          </Link>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs sm:text-sm text-white/50 truncate">{title}</p>
              <p className="text-2xl sm:text-3xl font-bold mt-1">{value}</p>
            </div>
            <div className={cn("p-2.5 sm:p-3 rounded-xl shrink-0", color)}>
              {icon}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface OverviewContentProps {
  stats: {
    total: number;
    drafts: number;
    pending: number;
    approved: number;
    scheduled: number;
    published: number;
    failed: number;
    rejected?: number;
  };
  timeline: TimelineDay[];
  platformProgress: PlatformProgressItem[];
  memberProgress: MemberProgressItem[];
  recentPosts: Array<{
    id: string;
    caption: string;
    status: string;
    platforms: string;
    createdAt: string;
    creator: { id: string; name: string | null; email: string; image: string | null };
  }>;
  upcomingPosts: Array<{
    id: string;
    caption: string;
    status: string;
    platforms: string;
    scheduledAt: string | null;
    creator: { id: string; name: string | null; email: string; image: string | null };
  }>;
  connectedAccounts: Array<{
    id: string;
    platform: string;
    accountName: string;
    accountUsername: string | null;
    owner: { id: string; name: string | null; email: string; image: string | null };
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    resourceType: string;
    resourceId: string;
    createdAt: string;
    user: { id: string; name: string | null; email: string; image: string | null };
  }>;
  userRole: string;
  workspaceId: string;
}

export function OverviewContent({
  stats,
  timeline,
  platformProgress,
  memberProgress,
  recentPosts,
  upcomingPosts,
  connectedAccounts,
  recentActivity,
  userRole,
  workspaceId,
}: OverviewContentProps) {
  const canCreate = ["ADMIN", "MARKETING_MANAGER", "CONTENT_CREATOR"].includes(userRole);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold">Overview</h2>
          <p className="text-sm sm:text-base text-white/50">Workspace summary, progress charts, and recent activity</p>
        </div>
        {canCreate && (
          <Button asChild className="w-full sm:w-auto">
            <Link href={`/dashboard/${workspaceId}/content/new`}>
              <Plus className="mr-2 h-4 w-4" />
              Create Post
            </Link>
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          title="Total Posts"
          value={stats.total}
          icon={<FileText className="h-5 w-5 sm:h-6 sm:w-6" />}
          color="bg-blue-500/20 text-blue-400"
          href={`/dashboard/${workspaceId}/content`}
        />
        <StatCard
          title="Drafts"
          value={stats.drafts}
          icon={<FileText className="h-5 w-5 sm:h-6 sm:w-6" />}
          color="bg-gray-500/20 text-gray-400"
          href={`/dashboard/${workspaceId}/content?status=DRAFT`}
        />
        <StatCard
          title="Pending Review"
          value={stats.pending}
          icon={<Clock className="h-5 w-5 sm:h-6 sm:w-6" />}
          color="bg-yellow-500/20 text-yellow-400"
          href={`/dashboard/${workspaceId}/content?status=PENDING_APPROVAL`}
        />
        <StatCard
          title="Published"
          value={stats.published}
          icon={<CheckCircle className="h-5 w-5 sm:h-6 sm:w-6" />}
          color="bg-green-500/20 text-green-400"
          href={`/dashboard/${workspaceId}/content?status=PUBLISHED`}
        />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          title="Approved"
          value={stats.approved}
          icon={<CheckCircle className="h-6 w-6" />}
          color="bg-emerald-500/20 text-emerald-400"
          href={`/dashboard/${workspaceId}/content?status=APPROVED`}
        />
        <StatCard
          title="Scheduled"
          value={stats.scheduled}
          icon={<Calendar className="h-6 w-6" />}
          color="bg-purple-500/20 text-purple-400"
          href={`/dashboard/${workspaceId}/calendar`}
        />
        <StatCard
          title="Failed"
          value={stats.failed}
          icon={<AlertCircle className="h-6 w-6" />}
          color="bg-red-500/20 text-red-400"
          href={`/dashboard/${workspaceId}/content?status=FAILED`}
        />
        <StatCard
          title="Connected Accounts"
          value={connectedAccounts.length}
          icon={<Link2 className="h-6 w-6" />}
          color="bg-orange-500/20 text-orange-400"
          href={`/dashboard/${workspaceId}/settings#accounts`}
        />
      </div>

      <OverviewCharts
        workspaceId={workspaceId}
        stats={stats}
        timeline={timeline}
        platformProgress={platformProgress}
        memberProgress={memberProgress}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Posts</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/dashboard/${workspaceId}/content`}>View all</Link>
            </Button>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-[350px]">
              <div className="space-y-3">
                {recentPosts.length === 0 ? (
                  <p className="text-white/40 text-center py-8">No posts yet. Create your first post!</p>
                ) : (
                  recentPosts.map((post) => {
                    const platforms = JSON.parse(post.platforms || "[]");
                    return (
                      <Link
                        key={post.id}
                        href={`/dashboard/${workspaceId}/content/${post.id}`}
                        className="block p-3 rounded-lg border border-white/10 hover:bg-white/10 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <AvatarComponent
                                src={post.creator.image}
                                name={post.creator.name}
                                className="h-6 w-6"
                              />
                              <span className="text-sm font-medium truncate">
                                {post.creator.name || post.creator.email}
                              </span>
                              <Badge variant="outline" className={getStatusColor(post.status)}>
                                {post.status.replace("_", " ")}
                              </Badge>
                            </div>
                            <p className="text-sm text-white/70 line-clamp-2">{post.caption}</p>
                            <div className="flex items-center gap-2 mt-2">
                              {platforms.slice(0, 3).map((p: string) => (
                                <span key={p} className="text-xs text-white/50">
                                  {getPlatformIcon(p)} {p}
                                </span>
                              ))}
                              {platforms.length > 3 && (
                                <span className="text-xs text-white/50">+{platforms.length - 3} more</span>
                              )}
                            </div>
                          </div>
                          <span className="text-xs text-white/40">{formatRelativeTime(post.createdAt)}</span>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Upcoming Scheduled Posts</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/dashboard/${workspaceId}/calendar`}>View calendar</Link>
            </Button>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-[350px]">
              <div className="space-y-3">
                {upcomingPosts.length === 0 ? (
                  <p className="text-white/40 text-center py-8">No upcoming posts scheduled.</p>
                ) : (
                  upcomingPosts.map((post) => {
                    const platforms = JSON.parse(post.platforms || "[]");
                    return (
                      <Link
                        key={post.id}
                        href={`/dashboard/${workspaceId}/content/${post.id}`}
                        className="block p-3 rounded-lg border border-white/10 hover:bg-white/10 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <AvatarComponent
                                src={post.creator.image}
                                name={post.creator.name}
                                className="h-6 w-6"
                              />
                              <span className="text-sm font-medium truncate">
                                {post.creator.name || post.creator.email}
                              </span>
                              <Badge variant="outline" className={getStatusColor(post.status)}>
                                {post.status.replace("_", " ")}
                              </Badge>
                            </div>
                            <p className="text-sm text-white/70 line-clamp-2">{post.caption}</p>
                            <div className="flex items-center gap-2 mt-2">
                              {platforms.slice(0, 3).map((p: string) => (
                                <span key={p} className="text-xs text-white/50">
                                  {getPlatformIcon(p)} {p}
                                </span>
                              ))}
                              {post.scheduledAt && (
                                <span className="text-xs text-orange-400 flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  {new Date(post.scheduledAt).toLocaleString()}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Connected Accounts</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/dashboard/${workspaceId}/settings#accounts`}>Manage</Link>
            </Button>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {connectedAccounts.length === 0 ? (
                <p className="text-white/40 text-center py-8">No accounts connected yet.</p>
              ) : (
                connectedAccounts.map((account) => (
                  <div
                    key={account.id}
                    className="flex items-center justify-between p-3 rounded-lg border border-white/5"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">{getPlatformIcon(account.platform)}</span>
                      <div>
                        <p className="font-medium">{account.accountName}</p>
                        {account.accountUsername && (
                          <p className="text-sm text-white/50">@{account.accountUsername}</p>
                        )}
                        <p className="text-xs text-white/40">
                          Owned by {account.owner.name || account.owner.email}
                        </p>
                      </div>
                    </div>
                    <Badge variant="outline" className="bg-green-500/20 text-green-400">
                      Connected
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Activity</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/dashboard/${workspaceId}/activity`}>View all</Link>
            </Button>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-[350px]">
              <div className="space-y-3">
                {recentActivity.length === 0 ? (
                  <p className="text-white/40 text-center py-8">No recent activity.</p>
                ) : (
                  recentActivity.map((activity) => (
                    <div
                      key={activity.id}
                      className="flex items-start gap-3 p-3 rounded-lg border border-white/5"
                    >
                      <AvatarComponent
                        src={activity.user.image}
                        name={activity.user.name}
                        className="h-8 w-8 flex-shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm">
                          <span className="font-medium">{activity.user.name || activity.user.email}</span>
                          <span className="text-white/50 mx-1">•</span>
                          <span>{activity.action}</span>
                        </p>
                        <p className="text-xs text-white/40 mt-1">
                          {activity.resourceType}: {activity.resourceId.slice(0, 8)}...
                        </p>
                      </div>
                      <span className="text-xs text-white/40 whitespace-nowrap">
                        {formatRelativeTime(activity.createdAt)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}