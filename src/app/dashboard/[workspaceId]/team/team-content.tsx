"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AvatarComponent } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  Mail,
  UserPlus,
  UserX,
  Edit2,
  MoreHorizontal,
  X,
  Loader2,
  Calendar,
  Users,
  Clock,
  Building2,
  RotateCw,
  CheckCircle2,
  AlertCircle,
  Unplug,
  Video,
  ExternalLink,
} from "lucide-react";
import { cn, formatRelativeTime, getStatusColor } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { format, isAfter } from "date-fns";

interface Member {
  id: string;
  workspaceId: string;
  userId: string;
  role: string;
  department: string | null;
  availability: string;
  permissions: Record<string, unknown>;
  joinedAt: string;
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
    createdAt: string;
  };
}

interface Invitation {
  id: string;
  workspaceId: string;
  email: string;
  recipientName?: string | null;
  message?: string | null;
  role: string;
  permissions: Record<string, unknown>;
  token: string;
  status: string;
  senderId: string;
  recipientId: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
  sender: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  };
  recipient?: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  } | null;
}

interface Role {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
}

interface CalendarEvent {
  id: string;
  title: string;
  description: string | null;
  startTime: string;
  endTime: string;
  category: string;
  color: string;
  isAllDay: boolean;
  meetingUrl?: string | null;
  creatorId: string;
  createdAt: string;
  updatedAt: string;
  creator: { id: string; name: string | null; email: string; image: string | null };
  attendees: Array<{
    id: string;
    userId: string;
    user: { id: string; name: string | null; email: string; image: string | null; createdAt?: string };
  }>;
}

interface GmailConnectionInfo {
  configured: boolean;
  redirectUri: string;
  connected: boolean;
  email: string | null;
  status: string;
  lastError: string | null;
}

interface TeamContentProps {
  members: Member[];
  invitations: Invitation[];
  roles: Role[];
  events: CalendarEvent[];
  userRole: string;
  canManageMembers: boolean;
  currentUserId: string;
  workspaceOwnerId: string;
  workspaceId: string;
  workspaceSlug: string;
  gmailConnection: GmailConnectionInfo;
}

const ROLE_OPTIONS = [
  {
    value: "CO_FOUNDER",
    label: "Co-founder",
    description: "Full workspace, member, role, and social account management",
  },
  {
    value: "ENTREPRENEUR",
    label: "Entrepreneur",
    description: "Full admin authority to manage team members, roles, and publishing",
  },
  {
    value: "MARKETING_COLLABORATOR",
    label: "Marketing Collaborator",
    description: "Manage campaigns, shared calendar, and scheduled content",
  },
  {
    value: "TEAM_MEMBER",
    label: "Team Member",
    description: "Create content, upload media, and submit posts for approval",
  },
  {
    value: "REVIEWER",
    label: "Reviewer",
    description: "Review submitted posts, approve, or request revisions",
  },
] as const;

const AVAILABILITY_OPTIONS = [
  { value: "AVAILABLE", label: "Available", badgeClass: "bg-green-500/20 text-green-300 border-green-500/30" },
  { value: "BUSY", label: "Busy", badgeClass: "bg-orange-500/20 text-orange-300 border-orange-500/30" },
  { value: "AWAY", label: "Away", badgeClass: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30" },
  { value: "ON_LEAVE", label: "On Leave", badgeClass: "bg-gray-500/20 text-gray-300 border-gray-500/30" },
] as const;

const CATEGORIES = [
  { value: "MEETING", label: "Meeting", color: "#FF6B35" },
  { value: "TASK", label: "Task", color: "#3B82F6" },
  { value: "REMINDER", label: "Reminder", color: "#F59E0B" },
  { value: "DEADLINE", label: "Deadline", color: "#EF4444" },
  { value: "CALL", label: "Call", color: "#8B5CF6" },
  { value: "OTHER", label: "Other", color: "#6B7280" },
];

const getCategoryInfo = (category: string) =>
  CATEGORIES.find((c) => c.value === category) || CATEGORIES[0];

const getAvailabilityMeta = (availability: string) =>
  AVAILABILITY_OPTIONS.find((a) => a.value === availability) || AVAILABILITY_OPTIONS[0];

export function TeamContent({
  members,
  invitations,
  events,
  canManageMembers,
  currentUserId,
  workspaceOwnerId,
  workspaceId,
  gmailConnection,
}: TeamContentProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<"members" | "invitations" | "schedule">("members");

  // Gmail OAuth connection state
  const [gmailState, setGmailState] = useState<GmailConnectionInfo>(gmailConnection);
  const [gmailLoading, setGmailLoading] = useState(false);

  // Invite dialog state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRecipientName, setInviteRecipientName] = useState("");
  const [inviteRole, setInviteRole] = useState("TEAM_MEMBER");
  const [inviteMessage, setInviteMessage] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);

  // Direct add-member dialog state
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState("");
  const [addEmail, setAddEmail] = useState("");
  const [addRole, setAddRole] = useState("CONTENT_CREATOR");
  const [addDepartment, setAddDepartment] = useState("");
  const [addAvailability, setAddAvailability] = useState("AVAILABLE");
  const [addLoading, setAddLoading] = useState(false);

  // Edit member dialog state
  const [editTarget, setEditTarget] = useState<Member | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("CONTENT_CREATOR");
  const [editDepartment, setEditDepartment] = useState("");
  const [editAvailability, setEditAvailability] = useState("AVAILABLE");
  const [editLoading, setEditLoading] = useState(false);

  // Confirmation dialogs
  const [removeTarget, setRemoveTarget] = useState<Member | null>(null);
  const [removeLoading, setRemoveLoading] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<Invitation | null>(null);
  const [revokeLoading, setRevokeLoading] = useState(false);

  const upcomingEvents = useMemo(
    () =>
      events
        .filter((e) => isAfter(new Date(e.endTime), new Date()))
        .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()),
    [events]
  );

  const eventsByMember = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    for (const event of upcomingEvents) {
      for (const attendee of event.attendees) {
        if (!map[attendee.userId]) map[attendee.userId] = [];
        map[attendee.userId].push(event);
      }
    }
    return map;
  }, [upcomingEvents]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const connected = params.get("gmailConnected");
    const gmailEmail = params.get("gmailEmail");
    const gmailErr = params.get("gmailError");
    if (!connected && !gmailErr) return;

    if (connected === "1") {
      toast({
        title: "Gmail connected",
        description: gmailEmail
          ? `Ready to send invitations from ${gmailEmail}.`
          : "Your Gmail account is ready to send team invitations.",
      });
    } else if (gmailErr) {
      toast({
        title: "Gmail authorization failed",
        description: gmailErr,
        variant: "destructive",
      });
    }

    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("gmailConnected");
    cleanUrl.searchParams.delete("gmailEmail");
    cleanUrl.searchParams.delete("gmailError");
    window.history.replaceState({}, "", cleanUrl.toString());
  }, [toast]);

  const handleConnectGmail = async () => {
    setGmailLoading(true);
    try {
      const res = await fetch("/api/google/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          redirectPath: `/dashboard/${workspaceId}/team`,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.authUrl) {
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to start Gmail OAuth");
      }
      window.location.href = data.authUrl;
    } catch (err) {
      toast({
        title: "Gmail connection unavailable",
        description: err instanceof Error ? err.message : "Could not connect Gmail",
        variant: "destructive",
      });
      setGmailLoading(false);
    }
  };

  const handleDisconnectGmail = async () => {
    setGmailLoading(true);
    try {
      const res = await fetch("/api/google/auth", { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to disconnect Gmail");
      }
      setGmailState((prev) => ({
        ...prev,
        connected: false,
        status: "REVOKED",
        lastError: "Disconnected by user",
      }));
      toast({
        title: "Gmail disconnected",
        description: "Google access token has been revoked.",
      });
      router.refresh();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to disconnect Gmail",
        variant: "destructive",
      });
    } finally {
      setGmailLoading(false);
    }
  };

  const handleInvite = async () => {
    const email = inviteEmail.trim().toLowerCase();
    if (!email) {
      setInviteError("Please enter a recipient email address.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setInviteError("Please enter a valid email address.");
      return;
    }

    setInviteError(null);
    setInviteLoading(true);
    try {
      const res = await fetch("/api/invitations/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          email,
          recipientName: inviteRecipientName.trim() || undefined,
          role: inviteRole,
          message: inviteMessage.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.emailSent) {
        if (data?.requiresGmailAuth) {
          setGmailState((prev) => ({
            ...prev,
            connected: false,
            status: "REVOKED",
            lastError: typeof data?.error === "string" ? data.error : prev.lastError,
          }));
        }
        const message =
          typeof data?.error === "string"
            ? data.error
            : typeof data?.emailReason === "string"
              ? data.emailReason
              : "Failed to deliver invitation email via Gmail";
        throw new Error(message);
      }

      toast({
        title: "Invitation sent via Gmail",
        description: `Invitation and 6-digit OTP sent to ${email} from ${data.sentFromGmail || gmailState.email || "your Gmail"}.`,
      });
      setInviteEmail("");
      setInviteRecipientName("");
      setInviteMessage("");
      setInviteRole("TEAM_MEMBER");
      setInviteError(null);
      setInviteOpen(false);
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to send invitation";
      setInviteError(message);
      toast({
        title: "Invitation failed",
        description: message,
        variant: "destructive",
      });
    } finally {
      setInviteLoading(false);
    }
  };

  const handleResendInvitation = async (invitation: Invitation) => {
    setResendingId(invitation.id);
    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/invitations/${invitation.id}`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok || !data?.emailSent) {
        throw new Error(
          typeof data?.error === "string" ? data.error : "Failed to resend invitation email"
        );
      }
      toast({
        title: "Invitation resent",
        description: `A fresh invitation link was emailed to ${invitation.email}.`,
      });
      router.refresh();
    } catch (err) {
      toast({
        title: "Resend failed",
        description: err instanceof Error ? err.message : "Failed to resend invitation",
        variant: "destructive",
      });
    } finally {
      setResendingId(null);
    }
  };

  const handleAddMember = async () => {
    if (!addEmail.trim()) {
      toast({ title: "Error", description: "Email is required", variant: "destructive" });
      return;
    }
    setAddLoading(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: addName.trim() || undefined,
          email: addEmail.trim(),
          role: addRole,
          department: addDepartment.trim() || null,
          availability: addAvailability,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to add team member");
      }
      toast({
        title: "Member added",
        description: data.accountCreated
          ? `${data.user?.email || addEmail} was added and sent a password setup email.`
          : `${data.user?.name || data.user?.email || addEmail} was added to the workspace.`,
      });
      setAddName("");
      setAddEmail("");
      setAddRole("CONTENT_CREATOR");
      setAddDepartment("");
      setAddAvailability("AVAILABLE");
      setAddOpen(false);
      router.refresh();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to add team member",
        variant: "destructive",
      });
    } finally {
      setAddLoading(false);
    }
  };

  const openEditModal = (member: Member) => {
    setEditTarget(member);
    setEditName(member.user.name || "");
    setEditRole(member.role);
    setEditDepartment(member.department || "");
    setEditAvailability(member.availability || "AVAILABLE");
  };

  const handleSaveMember = async () => {
    if (!editTarget) return;
    if (!editName.trim()) {
      toast({ title: "Error", description: "Member name is required", variant: "destructive" });
      return;
    }
    setEditLoading(true);
    try {
      const isSelf = editTarget.userId === currentUserId;
      const payload: Record<string, unknown> = {
        userId: editTarget.userId,
        name: editName.trim(),
        department: editDepartment.trim() || null,
        availability: editAvailability,
      };
      if (!isSelf) {
        payload.role = editRole;
      }

      const res = await fetch(`/api/workspaces/${workspaceId}/members`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to update member");
      }
      toast({ title: "Member updated", description: "Team member details saved." });
      setEditTarget(null);
      router.refresh();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to update member",
        variant: "destructive",
      });
    } finally {
      setEditLoading(false);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!removeTarget) return;
    setRemoveLoading(true);
    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/members?userId=${encodeURIComponent(removeTarget.userId)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to remove member");
      }
      toast({
        title: "Member removed",
        description: `${removeTarget.user.name || removeTarget.user.email} was removed from the workspace.`,
      });
      setRemoveTarget(null);
      router.refresh();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to remove member",
        variant: "destructive",
      });
    } finally {
      setRemoveLoading(false);
    }
  };

  const handleConfirmRevokeInvitation = async () => {
    if (!revokeTarget) return;
    setRevokeLoading(true);
    try {
      const res = await fetch("/api/invitations/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, invitationId: revokeTarget.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to revoke invitation");
      }
      toast({ title: "Invitation revoked", description: "Invitation has been revoked." });
      setRevokeTarget(null);
      router.refresh();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to revoke invitation",
        variant: "destructive",
      });
    } finally {
      setRevokeLoading(false);
    }
  };

  const pendingInvitations = invitations.filter((i) => i.status === "PENDING");
  const pastInvitations = invitations.filter((i) => i.status !== "PENDING");

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Team</h2>
          <p className="text-white/50">Manage workspace members, roles, availability, and upcoming schedules</p>
        </div>
        {canManageMembers && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="flex-1 sm:flex-initial" onClick={() => setAddOpen(true)}>
              <UserPlus className="mr-2 h-4 w-4" />
              Add Member
            </Button>
            <Button
              size="sm"
              className="flex-1 sm:flex-initial"
              onClick={() => {
                setInviteError(null);
                setInviteOpen(true);
              }}
            >
              <Mail className="mr-2 h-4 w-4" />
              Invite Member
            </Button>
          </div>
        )}
      </div>

      {canManageMembers && (
        <div className="rounded-xl border border-white/10 bg-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div
              className={cn(
                "p-2.5 rounded-lg shrink-0",
                gmailState.connected
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-accent-orange/15 text-accent-orange"
              )}
            >
              {gmailState.connected ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <AlertCircle className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium text-white">
                  {gmailState.connected ? "Gmail Connected" : "Connect Gmail to Send Invitations"}
                </p>
                {gmailState.connected && gmailState.email && (
                  <Badge
                    variant="outline"
                    className="border-emerald-500/30 bg-emerald-500/10 text-emerald-300 font-normal"
                  >
                    {gmailState.email}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-white/55 mt-0.5">
                {gmailState.connected
                  ? "Team invitations and 6-digit verification OTPs are dispatched directly from your Gmail via Google Gmail API."
                  : gmailState.lastError ||
                    (gmailState.configured
                      ? "Authorize Google gmail.send access so invitations are sent from your Gmail inbox."
                      : `Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET with redirect URI ${gmailState.redirectUri}.`)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            {gmailState.connected ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleConnectGmail}
                  disabled={gmailLoading}
                >
                  {gmailLoading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Switch Gmail
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleDisconnectGmail}
                  disabled={gmailLoading}
                  className="text-red-300 hover:text-red-200 hover:bg-red-500/10"
                >
                  <Unplug className="mr-1.5 h-3.5 w-3.5" />
                  Disconnect
                </Button>
              </>
            ) : (
              <Button size="sm" onClick={handleConnectGmail} disabled={gmailLoading}>
                {gmailLoading ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Mail className="mr-1.5 h-3.5 w-3.5" />
                )}
                Connect Gmail
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-white/10 overflow-x-auto">
        <nav className="flex gap-4 min-w-max" role="tablist">
          <button
            role="tab"
            aria-selected={activeTab === "members"}
            onClick={() => setActiveTab("members")}
            className={cn(
              "pb-3 px-1 text-sm font-medium border-b-2 transition-colors",
              activeTab === "members"
                ? "border-accent-orange text-white"
                : "border-transparent text-white/50 hover:text-white"
            )}
          >
            Members ({members.length})
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "schedule"}
            onClick={() => setActiveTab("schedule")}
            className={cn(
              "pb-3 px-1 text-sm font-medium border-b-2 transition-colors",
              activeTab === "schedule"
                ? "border-accent-orange text-white"
                : "border-transparent text-white/50 hover:text-white"
            )}
          >
            Upcoming Schedule ({upcomingEvents.length})
          </button>
          {canManageMembers && (
            <button
              role="tab"
              aria-selected={activeTab === "invitations"}
              onClick={() => setActiveTab("invitations")}
              className={cn(
                "pb-3 px-1 text-sm font-medium border-b-2 transition-colors",
                activeTab === "invitations"
                  ? "border-accent-orange text-white"
                  : "border-transparent text-white/50 hover:text-white"
              )}
            >
              Invitations ({pendingInvitations.length})
            </button>
          )}
        </nav>
      </div>

      {/* MEMBERS TAB */}
      {activeTab === "members" && (
        <Card>
          <CardContent className="p-0">
            {members.length === 0 ? (
              <div className="py-12 text-center">
                <Users className="h-12 w-12 mx-auto text-white/20 mb-4" />
                <p className="text-white/50">No team members yet.</p>
              </div>
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-border-glass">
                  {members.map((member) => {
                    const isSelf = member.userId === currentUserId;
                    const isOwner = member.userId === workspaceOwnerId;
                    const canEditThis = canManageMembers || isSelf;
                    const canRemoveThis = canManageMembers && !isSelf && !isOwner;
                    const avail = getAvailabilityMeta(member.availability);
                    const memberEvents = eventsByMember[member.userId] || [];
                    return (
                      <div key={`m-${member.id}`} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <AvatarComponent
                              src={member.user.image}
                              name={member.user.name || member.user.email}
                              className="h-10 w-10 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-medium truncate">{member.user.name || "Unnamed"}</p>
                                {isSelf && (
                                  <Badge variant="secondary" className="text-[10px]">You</Badge>
                                )}
                                {isOwner && (
                                  <Badge variant="outline" className="text-[10px] border-accent-orange/40 text-accent-orange">Owner</Badge>
                                )}
                              </div>
                              <p className="text-xs text-white/50 truncate">{member.user.email}</p>
                            </div>
                          </div>
                          {(canEditThis || canRemoveThis) && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                {canEditThis && (
                                  <DropdownMenuItem onClick={() => openEditModal(member)}>
                                    <Edit2 className="mr-2 h-4 w-4" />
                                    Edit Details
                                  </DropdownMenuItem>
                                )}
                                {canRemoveThis && (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onClick={() => setRemoveTarget(member)}
                                      className="text-red-400 focus:text-red-300"
                                    >
                                      <UserX className="mr-2 h-4 w-4" />
                                      Remove Member
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className={getStatusColor(member.role)}>
                            {member.role.replace(/_/g, " ")}
                          </Badge>
                          <Badge variant="outline" className={avail.badgeClass}>
                            {avail.label}
                          </Badge>
                          {member.department && (
                            <span className="text-xs text-white/60 inline-flex items-center gap-1">
                              <Building2 className="h-3 w-3" />
                              {member.department}
                            </span>
                          )}
                        </div>
                        {memberEvents.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {memberEvents.slice(0, 2).map((event) => (
                              <Link
                                key={event.id}
                                href={`/dashboard/${workspaceId}/calendar`}
                                className="px-2 py-1 bg-surface-elevated rounded text-xs"
                                style={{ borderLeft: `2px solid ${event.color}` }}
                              >
                                {event.title}
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full">
                  <thead>
                    <tr className="border-b border-border-glass bg-surface-elevated">
                      <th className="text-left p-4 font-medium text-white/50">Member</th>
                      <th className="text-left p-4 font-medium text-white/50">Role</th>
                      <th className="text-left p-4 font-medium text-white/50">Team / Dept</th>
                      <th className="text-left p-4 font-medium text-white/50">Availability</th>
                      <th className="text-left p-4 font-medium text-white/50">Upcoming Events</th>
                      <th className="text-left p-4 font-medium text-white/50">Joined</th>
                      <th className="text-right p-4 font-medium text-white/50">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((member) => {
                      const isSelf = member.userId === currentUserId;
                      const isOwner = member.userId === workspaceOwnerId;
                      const canEditThis = canManageMembers || isSelf;
                      const canRemoveThis = canManageMembers && !isSelf && !isOwner;
                      const avail = getAvailabilityMeta(member.availability);
                      const memberEvents = eventsByMember[member.userId] || [];

                      return (
                        <tr
                          key={member.id}
                          className="border-b border-white/10 hover:bg-white/[0.04] transition-colors"
                        >
                          <td className="p-4">
                            <div className="flex items-center gap-3">
                              <AvatarComponent
                                src={member.user.image}
                                name={member.user.name || member.user.email}
                                className="h-10 w-10"
                              />
                              <div>
                                <div className="flex items-center gap-2">
                                  <p className="font-medium">{member.user.name || "Unnamed"}</p>
                                  {isSelf && (
                                    <Badge variant="secondary" className="text-[11px]">
                                      You
                                    </Badge>
                                  )}
                                  {isOwner && (
                                    <Badge variant="outline" className="text-[11px] border-accent-orange/40 text-accent-orange">
                                      Owner
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-sm text-white/50">{member.user.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="p-4">
                            <Badge variant="outline" className={getStatusColor(member.role)}>
                              {member.role.replace(/_/g, " ")}
                            </Badge>
                          </td>
                          <td className="p-4 text-sm text-white/75">
                            {member.department ? (
                              <span className="inline-flex items-center gap-1.5">
                                <Building2 className="h-3.5 w-3.5 text-white/40" />
                                {member.department}
                              </span>
                            ) : (
                              <span className="text-white/30">Unassigned</span>
                            )}
                          </td>
                          <td className="p-4">
                            <Badge variant="outline" className={avail.badgeClass}>
                              {avail.label}
                            </Badge>
                          </td>
                          <td className="p-4">
                            {memberEvents.length === 0 ? (
                              <span className="text-white/30 text-sm">None scheduled</span>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {memberEvents.slice(0, 2).map((event) => (
                                  <Link
                                    key={event.id}
                                    href={`/dashboard/${workspaceId}/calendar`}
                                    className="px-2 py-1 bg-white/10 hover:bg-white/15 rounded text-xs transition-colors"
                                    style={{ borderLeft: `2px solid ${event.color}` }}
                                    title={`${event.title} — ${format(new Date(event.startTime), "MMM d, HH:mm")}`}
                                  >
                                    {event.title}
                                  </Link>
                                ))}
                                {memberEvents.length > 2 && (
                                  <span className="px-2 py-1 bg-white/10 rounded text-xs text-white/60">
                                    +{memberEvents.length - 2} more
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="p-4 text-sm text-white/50">
                            {formatRelativeTime(member.joinedAt)}
                          </td>
                          <td className="p-4 text-right">
                            {(canEditThis || canRemoveThis) && (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8"
                                    aria-label={`Actions for ${member.user.name || member.user.email}`}
                                  >
                                    <MoreHorizontal className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  {canEditThis && (
                                    <DropdownMenuItem onClick={() => openEditModal(member)}>
                                      <Edit2 className="mr-2 h-4 w-4" />
                                      Edit Details
                                    </DropdownMenuItem>
                                  )}
                                  {canRemoveThis && (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onClick={() => setRemoveTarget(member)}
                                        className="text-red-400 focus:text-red-300"
                                      >
                                        <UserX className="mr-2 h-4 w-4" />
                                        Remove Member
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  </table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* SCHEDULE TAB */}
      {activeTab === "schedule" && (
        <Card>
          <CardContent className="p-0">
            {upcomingEvents.length === 0 ? (
              <div className="py-12 text-center">
                <Calendar className="h-12 w-12 mx-auto text-white/20 mb-4" />
                <h3 className="text-lg font-medium mb-2">No upcoming events</h3>
                <p className="text-white/50 mb-4">Events assigned to team members will appear here</p>
                <Button asChild>
                  <Link href={`/dashboard/${workspaceId}/calendar`}>
                    <Plus className="mr-2 h-4 w-4" />
                    Open Calendar
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-white/10">
                {upcomingEvents.map((event) => (
                  <div key={event.id} className="p-4 hover:bg-white/[0.04] transition-colors">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        <div className="flex-shrink-0 w-10 h-10 rounded-full bg-white/10 flex items-center justify-center mt-0.5">
                          <span className="w-3 h-3 rounded-full" style={{ backgroundColor: event.color }} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <h4 className="font-medium truncate">{event.title}</h4>
                            <Badge
                              variant="outline"
                              className="text-xs"
                              style={{ borderColor: event.color, color: event.color }}
                            >
                              {getCategoryInfo(event.category).label}
                            </Badge>
                          </div>
                          <p className="text-sm text-white/55 flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-4 w-4" />
                              {format(new Date(event.startTime), "MMM d, yyyy 'at' HH:mm")}
                            </span>
                            <span className="text-white/30">–</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-4 w-4" />
                              {format(new Date(event.endTime), "MMM d, HH:mm")}
                            </span>
                            {event.meetingUrl && (
                              <a
                                href={event.meetingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-accent-orange/15 border border-accent-orange/30 text-xs font-medium text-accent-orange hover:bg-accent-orange/25 transition-colors"
                              >
                                <Video className="h-3.5 w-3.5" />
                                Join Google Meet
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </p>
                          {event.attendees.length > 0 && (
                            <div className="flex flex-wrap gap-2 mt-2">
                              {event.attendees.map((attendee) => (
                                <span
                                  key={attendee.userId}
                                  className="flex items-center gap-1 px-2 py-1 bg-white/10 rounded text-xs"
                                >
                                  <Users className="h-3 w-3" />
                                  {attendee.user.name || attendee.user.email}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="sm:text-right text-sm text-white/50">
                        <p>Created by</p>
                        <p className="font-medium text-white">
                          {event.creator.name || event.creator.email}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* INVITATIONS TAB */}
      {activeTab === "invitations" && canManageMembers && (
        <>
          {pendingInvitations.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Pending Invitations</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {pendingInvitations.map((invitation) => (
                    <div
                      key={invitation.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-lg border border-white/10"
                    >
                      <div className="flex items-start sm:items-center gap-4 min-w-0">
                        <div className="p-3 rounded-xl bg-blue-500/20 shrink-0">
                          <Mail className="h-5 w-5 text-blue-400" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium truncate">
                            {invitation.recipientName
                              ? `${invitation.recipientName} (${invitation.email})`
                              : invitation.email}
                          </p>
                          <p className="text-sm text-white/50">
                            Invited as {invitation.role.replace(/_/g, " ")} •{" "}
                            {formatRelativeTime(invitation.createdAt)}
                          </p>
                          {invitation.message && (
                            <p className="text-xs text-white/60 italic mt-1 line-clamp-2">
                              &ldquo;{invitation.message}&rdquo;
                            </p>
                          )}
                          <p className="text-xs text-white/40 mt-1">
                            Expires {new Date(invitation.expiresAt).toLocaleString()}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                        <Badge variant="outline" className={getStatusColor(invitation.status)}>
                          {invitation.status}
                        </Badge>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={resendingId === invitation.id}
                          onClick={() => handleResendInvitation(invitation)}
                        >
                          {resendingId === invitation.id ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RotateCw className="mr-1.5 h-3.5 w-3.5" />
                          )}
                          Resend
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Revoke invitation for ${invitation.email}`}
                          onClick={() => setRevokeTarget(invitation)}
                          className="text-red-400 hover:text-red-300"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {pastInvitations.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Past Invitations</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {pastInvitations.map((invitation) => (
                    <div
                      key={invitation.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-lg border border-white/10"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="p-3 rounded-xl bg-gray-500/20 shrink-0">
                          <Mail className="h-5 w-5 text-gray-400" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium truncate">
                            {invitation.recipientName
                              ? `${invitation.recipientName} (${invitation.email})`
                              : invitation.email}
                          </p>
                          <p className="text-sm text-white/50">
                            {invitation.role.replace(/_/g, " ")} •{" "}
                            {formatRelativeTime(invitation.createdAt)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                        <Badge variant="outline" className={getStatusColor(invitation.status)}>
                          {invitation.status}
                        </Badge>
                        {invitation.status === "EXPIRED" && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={resendingId === invitation.id}
                            onClick={() => handleResendInvitation(invitation)}
                          >
                            {resendingId === invitation.id ? (
                              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RotateCw className="mr-1.5 h-3.5 w-3.5" />
                            )}
                            Resend
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {pendingInvitations.length === 0 && pastInvitations.length === 0 && (
            <Card>
              <CardContent className="py-12 text-center">
                <Mail className="h-12 w-12 mx-auto text-white/20 mb-4" />
                <h3 className="text-lg font-medium mb-2">No invitations yet</h3>
                <p className="text-white/50 mb-4">
                  Invite team members to collaborate on your workspace
                </p>
                <Button
                  onClick={() => {
                    setInviteError(null);
                    setInviteOpen(true);
                  }}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Invite Member
                </Button>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Invite Member Dialog */}
      <Dialog
        open={inviteOpen}
        onOpenChange={(open) => {
          setInviteOpen(open);
          if (!open) setInviteError(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite Team Member</DialogTitle>
            <DialogDescription>
              Send an invitation email and 6-digit OTP through your connected Gmail account.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {gmailState.connected && gmailState.email ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Sending from Gmail: <strong>{gmailState.email}</strong>
                  </span>
                </span>
              </div>
            ) : (
              <div className="rounded-lg border border-accent-orange/30 bg-accent-orange/10 p-3 space-y-2 text-xs text-white/80">
                <p className="font-medium text-accent-orange">
                  {gmailState.status === "REVOKED" || gmailState.status === "EXPIRED"
                    ? "Your Gmail authorization expired or was revoked."
                    : "Connect your Gmail account before sending invitations."}
                </p>
                {!gmailState.configured && (
                  <p className="text-white/60">
                    Server missing <code>GOOGLE_CLIENT_ID</code> /{" "}
                    <code>GOOGLE_CLIENT_SECRET</code>.
                  </p>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleConnectGmail}
                  disabled={gmailLoading}
                >
                  {gmailLoading ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Mail className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Connect Gmail Account
                </Button>
              </div>
            )}
            <div>
              <Label htmlFor="invite-email">Recipient Email *</Label>
              <Input
                id="invite-email"
                type="email"
                placeholder="teammate@example.com"
                value={inviteEmail}
                onChange={(e) => {
                  setInviteEmail(e.target.value);
                  if (inviteError) setInviteError(null);
                }}
                disabled={inviteLoading}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="invite-name">Recipient Name (Optional)</Label>
              <Input
                id="invite-name"
                type="text"
                placeholder="Priya Sharma"
                value={inviteRecipientName}
                onChange={(e) => setInviteRecipientName(e.target.value)}
                disabled={inviteLoading}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="invite-role">Role</Label>
              <Select
                value={inviteRole}
                onValueChange={setInviteRole}
                disabled={inviteLoading}
              >
                <SelectTrigger id="invite-role" className="mt-1.5">
                  <SelectValue placeholder="Select role" />
                </SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((role) => (
                    <SelectItem key={role.value} value={role.value}>
                      {role.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-white/50 mt-1.5">
                {ROLE_OPTIONS.find((r) => r.value === inviteRole)?.description}
              </p>
            </div>
            <div>
              <Label htmlFor="invite-message">Personal Message (Optional)</Label>
              <Textarea
                id="invite-message"
                placeholder="Hey! Join our marketing workspace to collaborate on upcoming campaigns."
                value={inviteMessage}
                onChange={(e) => setInviteMessage(e.target.value)}
                disabled={inviteLoading}
                rows={3}
                maxLength={500}
                className="mt-1.5"
              />
            </div>
            {inviteError && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300"
              >
                {inviteError}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setInviteOpen(false)}
              disabled={inviteLoading}
            >
              Cancel
            </Button>
            <Button
              onClick={handleInvite}
              disabled={inviteLoading || !inviteEmail.trim() || !gmailState.connected}
            >
              {inviteLoading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Mail className="mr-2 h-4 w-4" />
              )}
              {inviteLoading ? "Sending..." : "Send Invitation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Member Directly Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Team Member</DialogTitle>
            <DialogDescription>
              Add a collaborator directly to the workspace. New users receive a password setup
              email.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="add-member-name">Name</Label>
              <Input
                id="add-member-name"
                placeholder="Alex Rivera"
                value={addName}
                onChange={(e) => setAddName(e.target.value)}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="add-member-email">Email *</Label>
              <Input
                id="add-member-email"
                type="email"
                placeholder="alex@example.com"
                value={addEmail}
                onChange={(e) => setAddEmail(e.target.value)}
                className="mt-1.5"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="add-member-role">Role</Label>
                <Select value={addRole} onValueChange={setAddRole}>
                  <SelectTrigger id="add-member-role" className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLE_OPTIONS.map((role) => (
                      <SelectItem key={role.value} value={role.value}>
                        {role.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="add-member-availability">Availability</Label>
                <Select value={addAvailability} onValueChange={setAddAvailability}>
                  <SelectTrigger id="add-member-availability" className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AVAILABILITY_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="add-member-department">Team / Department</Label>
              <Input
                id="add-member-department"
                placeholder="e.g. Growth Marketing, Design"
                value={addDepartment}
                onChange={(e) => setAddDepartment(e.target.value)}
                className="mt-1.5"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddMember} disabled={addLoading || !addEmail.trim()}>
              {addLoading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="mr-2 h-4 w-4" />
              )}
              Add Member
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Member Dialog */}
      <Dialog
        open={Boolean(editTarget)}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Team Member</DialogTitle>
            <DialogDescription>{editTarget?.user.email}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="edit-member-name">Name *</Label>
              <Input
                id="edit-member-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1.5"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="edit-member-role">Role</Label>
                <Select
                  value={editRole}
                  onValueChange={setEditRole}
                  disabled={
                    editTarget?.userId === currentUserId ||
                    editTarget?.userId === workspaceOwnerId
                  }
                >
                  <SelectTrigger id="edit-member-role" className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLE_OPTIONS.map((role) => (
                      <SelectItem key={role.value} value={role.value}>
                        {role.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="edit-member-availability">Availability</Label>
                <Select value={editAvailability} onValueChange={setEditAvailability}>
                  <SelectTrigger id="edit-member-availability" className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AVAILABILITY_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="edit-member-department">Team / Department</Label>
              <Input
                id="edit-member-department"
                placeholder="e.g. Content Studio, Social Ops"
                value={editDepartment}
                onChange={(e) => setEditDepartment(e.target.value)}
                className="mt-1.5"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)} disabled={editLoading}>
              Cancel
            </Button>
            <Button onClick={handleSaveMember} disabled={editLoading}>
              {editLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Remove Member Confirmation Dialog */}
      <Dialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Remove Team Member</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove{" "}
              <strong>{removeTarget?.user.name || removeTarget?.user.email}</strong> from this
              workspace? Their event assignments in this workspace will be cleared without deleting
              existing events.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRemoveTarget(null)}
              disabled={removeLoading}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmRemoveMember}
              disabled={removeLoading}
            >
              {removeLoading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <UserX className="mr-2 h-4 w-4" />
              )}
              Remove Member
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revoke Invitation Confirmation Dialog */}
      <Dialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Revoke Invitation</DialogTitle>
            <DialogDescription>
              Revoke the pending invitation for <strong>{revokeTarget?.email}</strong>?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRevokeTarget(null)}
              disabled={revokeLoading}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmRevokeInvitation}
              disabled={revokeLoading}
            >
              {revokeLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Revoke Invitation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
