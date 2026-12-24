"use client";

import { AvatarComponent } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatRelativeTime, getPlatformIcon, getStatusColor } from "@/lib/utils";

interface Activity {
  id: string;
  type: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: string | null;
  createdAt: string;
  user: { id: string; name: string | null; email: string; image: string | null | undefined };
}

interface ActivityItemProps {
  activity: Activity;
}

const TYPE_ICONS: Record<string, string> = {
  MEMBER_INVITED: "📧",
  MEMBER_JOINED: "👋",
  ROLE_CHANGED: "🛡️",
  PERMISSIONS_UPDATED: "🔐",
  SOCIAL_ACCOUNT_CONNECTED: "🔗",
  SOCIAL_ACCOUNT_DISCONNECTED: "🔌",
  POST_CREATED: "📝",
  POST_EDITED: "✏️",
  POST_APPROVED: "✅",
  POST_REJECTED: "❌",
  POST_SCHEDULED: "📅",
  POST_PUBLISHED: "🚀",
  POST_FAILED: "💥",
  WORKSPACE_CREATED: "🏢",
  WORKSPACE_UPDATED: "🏗️",
};

export function ActivityItem({ activity }: ActivityItemProps) {
  const image = activity.user.image;
  const avatar = image !== null ? (
    <AvatarComponent src={image as string | undefined} name={activity.user.name} className="h-8 w-8" />
  ) : (
    <AvatarComponent name={activity.user.name} className="h-8 w-8" />
  );

  return (
    <Card key={activity.id}>
      <CardContent className="p-4">
        <div className="flex items-start gap-4">
           <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center text-2xl">
            {TYPE_ICONS[activity.type] || "📋"}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 mb-1">
              {avatar}
              <div>
                <p className="font-medium">{activity.user.name || activity.user.email}</p>
                <p className="text-sm text-white/50">{activity.action}</p>
              </div>
              <Badge variant="outline" className={getStatusColor(activity.type)}>
                {activity.type.replace(/_/g, " ")}
              </Badge>
            </div>
            <div className="flex items-center gap-3 text-sm text-white/50">
              <span>{activity.resourceType}: {activity.resourceId.slice(0, 8)}...</span>
              <span>{formatRelativeTime(activity.createdAt)}</span>
            </div>
            {activity.metadata && (
              <details className="mt-2">
                <summary className="text-xs text-white/40 cursor-pointer">View metadata</summary>
                 <pre className="mt-1 text-xs text-white/50 bg-white/10 p-2 rounded overflow-x-auto">
                  {activity.metadata}
                </pre>
              </details>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}