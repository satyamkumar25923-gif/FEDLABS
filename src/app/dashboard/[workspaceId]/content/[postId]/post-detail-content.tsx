"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AvatarComponent } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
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
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, MoreHorizontal, Edit, Trash2, Clock, CheckCircle, XCircle, AlertCircle, FileText, Copy, ExternalLink, Loader2, MessageSquare, ArrowRight, Check, X, Calendar, Image } from "lucide-react";
import { cn, formatRelativeTime, formatDateTime, getStatusColor, getPlatformIcon } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

interface Post {
  id: string;
  caption: string;
  mediaUrls: string;
  platforms: string;
  selectedAccounts: string;
  status: string;
  scheduledAt: string | null;
  publishedAt: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
  creatorId: string;
  reviewerId: string | null;
  creator: { id: string; name: string | null; email: string; image: string | null };
  reviewer: { id: string; name: string | null; email: string; image: string | null } | null;
  approvals: Array<{
    id: string;
    action: string;
    comment: string | null;
    createdAt: string;
    reviewer: { id: string; name: string | null; email: string; image: string | null };
  }>;
  comments: Array<{
    id: string;
    content: string;
    createdAt: string;
    user: { id: string; name: string | null; email: string; image: string | null };
  }>;
  scheduledJobs: Array<{
    id: string;
    platform: string;
    socialAccountId: string;
    status: string;
    scheduledAt: string;
    error: string | null;
    socialAccount: { id: string; platform: string; accountName: string; accountUsername: string | null };
  }>;
  publishedPosts: Array<{
    id: string;
    platform: string;
    platformPostId: string;
    platformUrl: string | null;
    socialAccount: { id: string; platform: string; accountName: string; accountUsername: string | null };
  }>;
}

interface SocialAccount {
  id: string;
  platform: string;
  accountName: string;
}

interface Member {
  id: string;
  user: { id: string; name: string | null; email: string; image: string | null };
}

interface PostDetailContentProps {
  post: Post;
  socialAccounts: SocialAccount[];
  members: Member[];
  userRole: string;
  currentUserId: string;
  workspaceId: string;
}

const STATUS_STEPS = [
  { key: "DRAFT", label: "Draft" },
  { key: "PENDING_APPROVAL", label: "Pending Review" },
  { key: "APPROVED", label: "Approved" },
  { key: "SCHEDULED", label: "Scheduled" },
  { key: "PUBLISHED", label: "Published" },
];

export function PostDetailContent({
  post,
  socialAccounts,
  userRole,
  currentUserId,
  workspaceId,
}: PostDetailContentProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") || "overview";
  const [activeTab, setActiveTab] = useState<string>(
    ["overview", "approvals", "comments", "schedule"].includes(initialTab) ? initialTab : "overview"
  );
  const [commentText, setCommentText] = useState("");
  const [commenting, setCommenting] = useState(false);
  const [approveComment, setApproveComment] = useState("");
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleForm, setScheduleForm] = useState({
    scheduledAt: post.scheduledAt ? new Date(post.scheduledAt).toISOString().slice(0, 16) : "",
    socialAccountIds: JSON.parse(post.selectedAccounts || "[]") as string[],
  });
  const [scheduling, setScheduling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const { toast } = useToast();

  const canEdit = post.creatorId === currentUserId || userRole === "ADMIN";
  const canDelete = post.creatorId === currentUserId || userRole === "ADMIN";
  const canApprove = userRole === "ADMIN" || userRole === "REVIEWER" || post.reviewerId === currentUserId;
  const canSchedule = ["APPROVED"].includes(post.status) && (userRole === "ADMIN" || userRole === "MARKETING_MANAGER");

  const mediaUrls = JSON.parse(post.mediaUrls || "[]");
  const platforms = JSON.parse(post.platforms || "[]");
  const selectedAccounts = JSON.parse(post.selectedAccounts || "[]");
  const currentStepIndex = STATUS_STEPS.findIndex((s) => s.key === post.status);

  const handleApprove = async () => {
    setApproving(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/posts/${post.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve", comment: approveComment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to approve");
      toast({ title: "Post approved", description: "The post has been approved." });
      router.refresh();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to approve post",
        variant: "destructive",
      });
    } finally {
      setApproving(false);
    }
  };

  const handleReject = async () => {
    if (!approveComment.trim()) {
      toast({ title: "Error", description: "Please provide a reason for rejection", variant: "destructive" });
      return;
    }
    setRejecting(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/posts/${post.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reject", comment: approveComment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to reject");
      toast({ title: "Post rejected", description: "The post has been rejected." });
      router.refresh();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to reject post",
        variant: "destructive",
      });
    } finally {
      setRejecting(false);
    }
  };

  const handleSchedule = async () => {
    if (!scheduleForm.scheduledAt || scheduleForm.socialAccountIds.length === 0) {
      toast({ title: "Error", description: "Please select date/time and at least one connected account", variant: "destructive" });
      return;
    }
    const parsedDate = new Date(scheduleForm.scheduledAt);
    if (Number.isNaN(parsedDate.getTime())) {
      toast({ title: "Error", description: "Please enter a valid schedule date & time", variant: "destructive" });
      return;
    }
    setScheduling(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/posts/${post.id}/schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheduledAt: parsedDate.toISOString(),
          socialAccountIds: scheduleForm.socialAccountIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to schedule");
      }
      toast({ title: "Post scheduled", description: "The post has been scheduled for publishing." });
      setScheduleOpen(false);
      router.refresh();
    } catch (err) {
      toast({ title: "Error", description: err instanceof Error ? err.message : "Failed to schedule post", variant: "destructive" });
    } finally {
      setScheduling(false);
    }
  };

  const handleDuplicate = async () => {
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/posts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caption: post.caption,
          mediaUrls,
          platforms,
          selectedAccounts,
          status: "DRAFT",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to duplicate post");
      toast({ title: "Post duplicated", description: "Created a draft copy." });
      router.push(`/dashboard/${workspaceId}/content/${data.id}`);
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to duplicate post",
        variant: "destructive",
      });
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/posts/${post.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete post");
      toast({ title: "Post deleted", description: "The post was removed." });
      router.push(`/dashboard/${workspaceId}/content`);
      router.refresh();
    } catch {
      toast({ title: "Error", description: "Failed to delete post", variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  };

  const handleAddComment = async () => {
    if (!commentText.trim()) return;
    setCommenting(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/posts/${post.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: commentText }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to add comment");
      }
      toast({ title: "Comment added", description: "Your comment has been posted." });
      setCommentText("");
      router.refresh();
    } catch (err) {
      toast({ title: "Error", description: err instanceof Error ? err.message : "Failed to add comment", variant: "destructive" });
    } finally {
      setCommenting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild>
            <a href={`/dashboard/${workspaceId}/content`}>
              <ArrowRight className="h-4 w-4 rotate-180" />
            </a>
          </Button>
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold">Post Details</h2>
            <p className="text-xs sm:text-sm text-white/50">{post.id.slice(0, 8)}...</p>
          </div>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <Badge variant="outline" className={cn(getStatusColor(post.status), "text-sm sm:text-base px-2.5 sm:px-3 py-1")}>
            {post.status.replace("_", " ")}
          </Badge>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <MoreHorizontal className="mr-2 h-4 w-4" />
                Actions
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canEdit && post.status !== "PUBLISHED" && post.status !== "PUBLISHING" && (
                <>
                  <DropdownMenuItem asChild>
                    <Link href={`/dashboard/${workspaceId}/content`}>
                      <Edit className="mr-2 h-4 w-4" />
                      Manage in Content
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleDuplicate}>
                    <Copy className="mr-2 h-4 w-4" />
                    Duplicate
                  </DropdownMenuItem>
                </>
              )}
              {canApprove && post.status === "PENDING_APPROVAL" && (
                <>
                  <DropdownMenuLabel>Review</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => setActiveTab("approvals")}>
                    <CheckCircle className="mr-2 h-4 w-4 text-green-400" />
                    Review / Approve
                  </DropdownMenuItem>
                </>
              )}
              {canSchedule && (
                <DropdownMenuItem onClick={() => setScheduleOpen(true)}>
                  <Clock className="mr-2 h-4 w-4" />
                  Schedule
                </DropdownMenuItem>
              )}
              {canDelete && post.status !== "PUBLISHED" && post.status !== "PUBLISHING" && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-red-400" onClick={() => setDeleteDialogOpen(true)}>
                    <Trash2 className="mr-2 h-4 w-4" />
                    Delete
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="w-full sm:w-auto overflow-x-auto flex justify-start">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="approvals">Approvals</TabsTrigger>
              <TabsTrigger value="comments">Comments</TabsTrigger>
              <TabsTrigger value="schedule">Schedule</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Post Content</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label>Caption</Label>
                    <p className="whitespace-pre-wrap text-white/80 mt-2">{post.caption}</p>
                  </div>
                  {mediaUrls.length > 0 && (
                    <div>
                      <Label>Media</Label>
                      <div className="flex flex-wrap gap-3 mt-2">
                        {mediaUrls.map((url: string, idx: number) => (
                          <div key={idx} className="relative w-32 h-32 rounded-lg overflow-hidden border border-white/10">
                            <img src={url} alt={`Media ${idx + 1}`} className="w-full h-full object-cover" />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-3">
                    <Label className="text-white/50">Platforms:</Label>
                    {platforms.map((p: string) => (
                      <Badge key={p} variant="outline" className="gap-1">
                        {getPlatformIcon(p)} {p}
                      </Badge>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <Label className="text-white/50">Selected Accounts:</Label>
                    {selectedAccounts.map((accountId: string) => {
                      const account = socialAccounts.find((a) => a.id === accountId);
                      return account ? (
                        <Badge key={accountId} variant="outline" className="gap-1">
                          {getPlatformIcon(account.platform)} {account.accountName}
                        </Badge>
                      ) : null;
                    })}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Workflow Progress</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between">
                    {STATUS_STEPS.map((step, index) => (
                      <React.Fragment key={step.key}>
                        <div className="flex flex-col items-center">
                           <div className={cn(
                             "w-10 h-10 rounded-full flex items-center justify-center text-sm font-medium transition-all",
                             index <= currentStepIndex
                               ? "bg-accent-orange text-white"
                               : "bg-white/10 text-white/50"
                           )}>
                            {index <= currentStepIndex ? <Check className="h-5 w-5" /> : index + 1}
                          </div>
                          <p className={cn("text-xs text-center mt-1", index <= currentStepIndex ? "text-white" : "text-white/50")}>
                            {step.label}
                          </p>
                        </div>
                        {index < STATUS_STEPS.length - 1 && (
                           <div className={cn(
                             "flex-1 h-1 mx-2",
                             index < currentStepIndex ? "bg-accent-orange" : "bg-white/20"
                           )} />
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Metadata</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-white/50">Created</span>
                    <span>{formatDateTime(post.createdAt)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/50">Last Updated</span>
                    <span>{formatDateTime(post.updatedAt)}</span>
                  </div>
                  {post.scheduledAt && (
                    <div className="flex justify-between">
                      <span className="text-white/50">Scheduled For</span>
                      <span>{formatDateTime(post.scheduledAt)}</span>
                    </div>
                  )}
                  {post.publishedAt && (
                    <div className="flex justify-between">
                      <span className="text-white/50">Published</span>
                      <span>{formatDateTime(post.publishedAt)}</span>
                    </div>
                  )}
                  {post.rejectedAt && (
                    <div className="flex justify-between">
                      <span className="text-white/50">Rejected</span>
                      <span>{formatDateTime(post.rejectedAt)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-white/50">Created By</span>
                    <span>{post.creator.name || post.creator.email}</span>
                  </div>
                  {post.reviewer && (
                    <div className="flex justify-between">
                      <span className="text-white/50">Assigned Reviewer</span>
                      <span>{post.reviewer.name || post.reviewer.email}</span>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="approvals" className="space-y-6">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle>Approval History</CardTitle>
                  {canApprove && post.status === "PENDING_APPROVAL" && (
                    <Button variant="outline" size="sm">
                      <MessageSquare className="mr-2 h-4 w-4" />
                      Add Review
                    </Button>
                  )}
                </CardHeader>
                <CardContent>
                  {post.approvals.length === 0 ? (
                    <p className="text-white/50 text-center py-8">No approval actions yet</p>
                  ) : (
                    <div className="space-y-4">
                      {post.approvals.map((approval) => (
                        <div
                          key={approval.id}
                          className="flex items-start gap-4 p-4 rounded-lg border border-white/10"
                        >
                          <AvatarComponent
                            src={approval.reviewer.image}
                            name={approval.reviewer.name}
                            className="h-10 w-10 flex-shrink-0"
                          />
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <Badge
                                variant="outline"
                                className={cn(
                                  approval.action === "approve"
                                    ? "bg-green-500/20 text-green-400"
                                    : "bg-red-500/20 text-red-400"
                                )}
                              >
                                {approval.action === "approve" ? "Approved" : "Rejected"}
                              </Badge>
                              <span className="text-sm text-white/50">
                                by {approval.reviewer.name || approval.reviewer.email}
                              </span>
                              <span className="text-xs text-white/40">
                                {formatRelativeTime(approval.createdAt)}
                              </span>
                            </div>
                            {approval.comment && (
                              <p className="text-white/70">{approval.comment}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {canApprove && post.status === "PENDING_APPROVAL" && (
                <Card className="border-yellow-500/30">
                  <CardHeader>
                    <CardTitle>Review Post</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label htmlFor="review-comment">Review Comment</Label>
                      <Textarea
                        id="review-comment"
                        placeholder="Add your feedback for the creator..."
                        value={approveComment}
                        onChange={(e) => setApproveComment(e.target.value)}
                        rows={3}
                      />
                    </div>
                    <div className="flex gap-3">
                      <Button onClick={handleApprove} disabled={approving}>
                        {approving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                        Approve
                      </Button>
                      <Button variant="destructive" onClick={handleReject} disabled={rejecting}>
                        {rejecting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <X className="mr-2 h-4 w-4" />}
                        Reject
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="comments" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Comments</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-start gap-3">
                    <AvatarComponent src={post.creator.image} name={post.creator.name} className="h-10 w-10" />
                    <div className="flex-1">
                      <Textarea
                        placeholder="Add a comment..."
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        rows={2}
                      />
                      <Button onClick={handleAddComment} disabled={commenting} className="mt-2" size="sm">
                        {commenting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Post Comment"}
                      </Button>
                    </div>
                  </div>
                  {post.comments.length === 0 ? (
                    <p className="text-white/50 text-center py-8">No comments yet</p>
                  ) : (
                    <div className="space-y-4">
                      {post.comments.map((comment) => (
                        <div
                          key={comment.id}
                          className="flex items-start gap-3 p-3 rounded-lg border border-white/10"
                        >
                          <AvatarComponent
                            src={comment.user.image}
                            name={comment.user.name}
                            className="h-8 w-8 flex-shrink-0"
                          />
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-medium text-sm">{comment.user.name || comment.user.email}</span>
                              <span className="text-xs text-white/40">{formatRelativeTime(comment.createdAt)}</span>
                            </div>
                            <p className="text-white/80">{comment.content}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="schedule" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Schedule Post</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {post.status !== "APPROVED" ? (
                    <div className="text-center py-8">
                      <Clock className="h-12 w-12 mx-auto text-white/20 mb-4" />
                      <h3 className="text-lg font-medium mb-2">Post must be approved first</h3>
                      <p className="text-white/50">Only approved posts can be scheduled for publishing.</p>
                    </div>
                  ) : (
                    <>
                      <div>
                        <Label htmlFor="schedule-date">Date & Time</Label>
                        <Input
                          id="schedule-date"
                          type="datetime-local"
                          value={scheduleForm.scheduledAt}
                          onChange={(e) => setScheduleForm({ ...scheduleForm, scheduledAt: e.target.value })}
                          min={new Date().toISOString().slice(0, 16)}
                        />
                      </div>
                      <div>
                        <Label>Select Accounts to Publish</Label>
                        <div className="space-y-2">
                          {socialAccounts.map((account) => (
                            <label key={account.id} className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={scheduleForm.socialAccountIds.includes(account.id)}
                                onChange={(e) => setScheduleForm({
                                  ...scheduleForm,
                                  socialAccountIds: e.target.checked
                                    ? [...scheduleForm.socialAccountIds, account.id]
                                    : scheduleForm.socialAccountIds.filter((a) => a !== account.id),
                                })}
                                className="rounded border-white/20"
                              />
                              <span className="flex items-center gap-2 text-sm">
                                {getPlatformIcon(account.platform)} {account.accountName}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                      <Button onClick={handleSchedule} disabled={scheduling} className="w-full">
                        {scheduling ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Schedule Post"}
                      </Button>
                    </>
                  )}
                </CardContent>
              </Card>

              {post.scheduledJobs.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Scheduled Jobs</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      {post.scheduledJobs.map((job) => (
                        <div
                          key={job.id}
                          className="flex items-center justify-between p-3 rounded-lg border border-white/10"
                        >
                          <div className="flex items-center gap-3">
                            <Badge variant="outline" className={getStatusColor(job.status)}>
                              {job.status}
                            </Badge>
                            <div>
                              <p className="font-medium">{job.socialAccount.accountName}</p>
                              <p className="text-sm text-white/50">
                                {job.platform} • {formatDateTime(job.scheduledAt)}
                              </p>
                            </div>
                          </div>
                          {job.error && (
                            <Badge variant="destructive" className="text-xs">
                              {job.error.slice(0, 50)}
                            </Badge>
                          )}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              {post.publishedPosts.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Published Posts</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      {post.publishedPosts.map((pub) => (
                        <div
                          key={pub.id}
                          className="flex items-center justify-between p-3 rounded-lg border border-white/10"
                        >
                          <div className="flex items-center gap-3">
                            <Badge variant="outline" className="bg-green-500/20 text-green-400">
                              Published
                            </Badge>
                            <div>
                              <p className="font-medium">{pub.socialAccount.accountName}</p>
                              <p className="text-sm text-white/50">
                                {pub.platform} • {pub.platformPostId}
                              </p>
                            </div>
                          </div>
                          {pub.platformUrl && (
                            <Button variant="ghost" size="icon" asChild>
                              <a href={pub.platformUrl} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="h-4 w-4" />
                              </a>
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          </Tabs>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Author</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-3">
                <AvatarComponent src={post.creator.image} name={post.creator.name} className="h-12 w-12" />
                <div>
                  <p className="font-medium">{post.creator.name || "Unknown"}</p>
                  <p className="text-sm text-white/50">{post.creator.email}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {post.reviewer && (
            <Card>
              <CardHeader>
                <CardTitle>Assigned Reviewer</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-3">
                  <AvatarComponent src={post.reviewer.image} name={post.reviewer.name} className="h-12 w-12" />
                  <div>
                    <p className="font-medium">{post.reviewer.name || "Unknown"}</p>
                    <p className="text-sm text-white/50">{post.reviewer.email}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Quick Actions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {canEdit && post.status !== "PUBLISHED" && post.status !== "PUBLISHING" && (
                <Button variant="outline" className="w-full justify-start" onClick={handleDuplicate}>
                  <Copy className="mr-2 h-4 w-4" />
                  Duplicate Post
                </Button>
              )}
              {canApprove && post.status === "PENDING_APPROVAL" && (
                <>
                  <Button variant="outline" className="w-full justify-start" onClick={() => setActiveTab("approvals")}>
                    <CheckCircle className="mr-2 h-4 w-4 text-green-400" />
                    Approve
                  </Button>
                  <Button variant="destructive" className="w-full justify-start" onClick={() => setActiveTab("approvals")}>
                    <XCircle className="mr-2 h-4 w-4" />
                    Reject
                  </Button>
                </>
              )}
              {canSchedule && (
                <Button variant="outline" className="w-full justify-start" onClick={() => setScheduleOpen(true)}>
                  <Clock className="mr-2 h-4 w-4" />
                  Schedule
                </Button>
              )}
              <Button variant="outline" className="w-full justify-start" onClick={() => setActiveTab("comments")}>
                <MessageSquare className="mr-2 h-4 w-4" />
                Add Comment
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={scheduleOpen} onOpenChange={setScheduleOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Schedule Post</DialogTitle>
            <DialogDescription>Select date/time and connected accounts for publishing</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label htmlFor="schedule-date-modal">Date &amp; Time</Label>
              <Input
                id="schedule-date-modal"
                type="datetime-local"
                value={scheduleForm.scheduledAt}
                onChange={(e) => setScheduleForm({ ...scheduleForm, scheduledAt: e.target.value })}
                min={new Date().toISOString().slice(0, 16)}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label>Select Connected Accounts</Label>
              {socialAccounts.length === 0 ? (
                <p className="text-sm text-white/50 mt-2">
                  No connected social accounts yet.{" "}
                  <Link href={`/dashboard/${workspaceId}/settings#accounts`} className="text-accent-orange hover:underline">
                    Connect one in Settings
                  </Link>
                  .
                </p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto mt-2">
                  {socialAccounts.map((account) => (
                    <label key={account.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={scheduleForm.socialAccountIds.includes(account.id)}
                        onChange={(e) => setScheduleForm({
                          ...scheduleForm,
                          socialAccountIds: e.target.checked
                            ? [...scheduleForm.socialAccountIds, account.id]
                            : scheduleForm.socialAccountIds.filter((a) => a !== account.id),
                        })}
                        className="rounded border-white/20"
                      />
                      <span className="flex items-center gap-2 text-sm">
                        {getPlatformIcon(account.platform)} {account.accountName}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setScheduleOpen(false)}>Cancel</Button>
            <Button onClick={handleSchedule} disabled={scheduling || socialAccounts.length === 0}>
              {scheduling ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Schedule"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Post</DialogTitle>
            <DialogDescription>
              Are you sure you want to permanently delete this post?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Delete Post"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}