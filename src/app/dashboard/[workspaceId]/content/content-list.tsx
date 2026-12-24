"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AvatarComponent } from "@/components/ui/avatar";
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
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Plus,
  Search,
  MoreHorizontal,
  Edit,
  Trash2,
  Clock,
  CheckCircle,
  XCircle,
  FileText,
  Copy,
  ExternalLink,
  Loader2,
  X,
} from "lucide-react";
import { cn, formatRelativeTime, getStatusColor, getPlatformIcon } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

interface Post {
  id: string;
  name?: string | null;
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
  scheduledJobs: Array<{ id: string; platform: string; socialAccountId: string; status: string }>;
  publishedPosts: Array<{
    id: string;
    platform: string;
    platformPostId: string;
    platformUrl: string | null;
  }>;
}

interface SocialAccount {
  id: string;
  platform: string;
  accountName: string;
}

interface Member {
  id: string;
  userId: string;
  role: string;
  user: { id: string; name: string | null; email: string; image: string | null };
}

interface ContentListProps {
  posts: Post[];
  total: number;
  page: number;
  limit: number;
  status: string | undefined;
  socialAccounts: SocialAccount[];
  members: Member[];
  userRole: string;
  currentUserId: string;
  workspaceId: string;
}

const STATUS_OPTIONS = [
  { value: "ALL", label: "All Statuses" },
  { value: "DRAFT", label: "Draft" },
  { value: "PENDING_APPROVAL", label: "Pending Approval" },
  { value: "APPROVED", label: "Approved" },
  { value: "SCHEDULED", label: "Scheduled" },
  { value: "PUBLISHED", label: "Published" },
  { value: "FAILED", label: "Failed" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CANCELLED", label: "Cancelled" },
];

export function ContentList({
  posts,
  total,
  page,
  limit,
  status,
  socialAccounts,
  members,
  userRole,
  currentUserId,
  workspaceId,
}: ContentListProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [searchQuery, setSearchQuery] = useState(searchParams.get("q") || "");
  const [filterStatus, setFilterStatus] = useState(status || "ALL");
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<Post | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Post | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState({
    name: "",
    caption: "",
    platforms: [] as string[],
    selectedAccounts: [] as string[],
    status: "DRAFT",
    reviewerId: "NONE",
    scheduledAt: "",
    mediaFiles: [] as File[],
    mediaPreviews: [] as string[],
  });
  const { toast } = useToast();

  const canCreate = ["ADMIN", "MARKETING_MANAGER", "CONTENT_CREATOR"].includes(userRole);
  const canEdit = (post: Post) => post.creatorId === currentUserId || userRole === "ADMIN";
  const canDelete = (post: Post) => post.creatorId === currentUserId || userRole === "ADMIN";
  const canApprove = (post: Post) =>
    userRole === "ADMIN" || userRole === "REVIEWER" || post.reviewerId === currentUserId;
  const canSchedule = (post: Post) =>
    post.status === "APPROVED" && (userRole === "ADMIN" || userRole === "MARKETING_MANAGER");

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams(searchParams.toString());
    if (searchQuery.trim()) params.set("q", searchQuery.trim());
    else params.delete("q");
    params.delete("page");
    router.push(`/dashboard/${workspaceId}/content?${params.toString()}`);
  };

  const handleStatusFilter = (newStatus: string) => {
    setFilterStatus(newStatus);
    const params = new URLSearchParams(searchParams.toString());
    if (newStatus && newStatus !== "ALL") params.set("status", newStatus);
    else params.delete("status");
    params.delete("page");
    router.push(`/dashboard/${workspaceId}/content?${params.toString()}`);
  };

  const resetForm = () => {
    setFormData({
      name: "",
      caption: "",
      platforms: [],
      selectedAccounts: [],
      status: "DRAFT",
      reviewerId: "NONE",
      scheduledAt: "",
      mediaFiles: [],
      mediaPreviews: [],
    });
  };

  const handleCreate = async () => {
    if (!formData.caption.trim() && formData.mediaFiles.length === 0) {
      toast({
        title: "Validation error",
        description: "Please add a caption or media attachment",
        variant: "destructive",
      });
      return;
    }
    if (formData.status === "PENDING_APPROVAL" && formData.platforms.length === 0) {
      toast({
        title: "Validation error",
        description: "Select at least one platform when submitting for review",
        variant: "destructive",
      });
      return;
    }

    setCreating(true);
    try {
      const formDataToSend = new FormData();
      if (formData.name.trim()) formDataToSend.append("name", formData.name.trim());
      formDataToSend.append("caption", formData.caption);
      formDataToSend.append("platforms", JSON.stringify(formData.platforms));
      formDataToSend.append("selectedAccounts", JSON.stringify(formData.selectedAccounts));
      formDataToSend.append("status", formData.status);
      if (formData.reviewerId && formData.reviewerId !== "NONE") {
        formDataToSend.append("reviewerId", formData.reviewerId);
      }
      if (formData.scheduledAt) {
        formDataToSend.append("scheduledAt", new Date(formData.scheduledAt).toISOString());
      }
      formData.mediaFiles.forEach((file) => formDataToSend.append("media", file));

      const res = await fetch(`/api/workspaces/${workspaceId}/posts`, {
        method: "POST",
        body: formDataToSend,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to create post");
      }
      toast({ title: "Post created", description: "Your post has been created successfully." });
      setCreateOpen(false);
      resetForm();
      router.refresh();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to create post",
        variant: "destructive",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleSave = async () => {
    if (!editingPost) return;
    if (!formData.caption.trim()) {
      toast({ title: "Error", description: "Caption cannot be empty", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const formDataToSend = new FormData();
      formDataToSend.append("caption", formData.caption);
      formDataToSend.append("platforms", JSON.stringify(formData.platforms));
      formDataToSend.append("selectedAccounts", JSON.stringify(formData.selectedAccounts));
      formDataToSend.append("status", formData.status);
      if (formData.reviewerId && formData.reviewerId !== "NONE") {
        formDataToSend.append("reviewerId", formData.reviewerId);
      }
      formData.mediaFiles.forEach((file) => formDataToSend.append("media", file));

      const res = await fetch(`/api/workspaces/${workspaceId}/posts/${editingPost.id}`, {
        method: "PUT",
        body: formDataToSend,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to update post");
      }
      toast({ title: "Post updated", description: "Your changes have been saved." });
      setEditOpen(false);
      setEditingPost(null);
      router.refresh();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to update post",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/posts/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete post");
      toast({ title: "Post deleted", description: "The post has been removed." });
      setDeleteTarget(null);
      router.refresh();
    } catch {
      toast({ title: "Error", description: "Failed to delete post", variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  };

  const handleQuickApprove = async (post: Post) => {
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/posts/${post.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "approve" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to approve post");
      toast({ title: "Post approved", description: "Now ready for smart scheduling." });
      router.refresh();
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to approve post",
        variant: "destructive",
      });
    }
  };

  const handleDuplicate = async (post: Post) => {
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/posts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caption: post.caption,
          mediaUrls: JSON.parse(post.mediaUrls || "[]"),
          platforms: JSON.parse(post.platforms || "[]"),
          selectedAccounts: JSON.parse(post.selectedAccounts || "[]"),
          status: "DRAFT",
        }),
      });
      if (!res.ok) throw new Error("Failed to duplicate post");
      toast({ title: "Post duplicated", description: "A copy of the post has been created." });
      router.refresh();
    } catch {
      toast({ title: "Error", description: "Failed to duplicate post", variant: "destructive" });
    }
  };

  const handleFileChange = (files: FileList | File[]) => {
    const newFiles = Array.from(files);
    const validFiles = newFiles.filter((file) => {
      const validTypes = [
        "image/jpeg",
        "image/png",
        "image/gif",
        "image/webp",
        "video/mp4",
        "video/webm",
      ];
      if (!validTypes.includes(file.type)) {
        toast({
          title: "Invalid file type",
          description: `${file.name} is not a supported format`,
          variant: "destructive",
        });
        return false;
      }
      if (file.size > 10 * 1024 * 1024) {
        toast({
          title: "File too large",
          description: `${file.name} exceeds 10MB limit`,
          variant: "destructive",
        });
        return false;
      }
      return true;
    });

    if (formData.mediaFiles.length + validFiles.length > 10) {
      toast({
        title: "Too many files",
        description: "Maximum 10 files allowed",
        variant: "destructive",
      });
      return;
    }

    setFormData((prev) => ({ ...prev, mediaFiles: [...prev.mediaFiles, ...validFiles] }));
    validFiles.forEach((file) => {
      const preview = URL.createObjectURL(file);
      setFormData((prev) => ({ ...prev, mediaPreviews: [...prev.mediaPreviews, preview] }));
    });
  };

  const removeMedia = (index: number) => {
    setFormData((prev) => {
      URL.revokeObjectURL(prev.mediaPreviews[index]);
      return {
        ...prev,
        mediaFiles: prev.mediaFiles.filter((_, i) => i !== index),
        mediaPreviews: prev.mediaPreviews.filter((_, i) => i !== index),
      };
    });
  };

  const openEdit = (post: Post) => {
    setEditingPost(post);
    setFormData({
      name: post.name || "",
      caption: post.caption,
      platforms: JSON.parse(post.platforms || "[]"),
      selectedAccounts: JSON.parse(post.selectedAccounts || "[]"),
      status: ["DRAFT", "PENDING_APPROVAL", "CANCELLED"].includes(post.status)
        ? post.status
        : "DRAFT",
      reviewerId: post.reviewerId || "NONE",
      scheduledAt: post.scheduledAt
        ? new Date(post.scheduledAt).toISOString().slice(0, 16)
        : "",
      mediaFiles: [],
      mediaPreviews: [],
    });
    setEditOpen(true);
  };

  const openCreate = () => {
    resetForm();
    setCreateOpen(true);
  };

  const totalPages = Math.ceil(total / limit);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">Content</h2>
          <p className="text-white/50">Manage your social media posts</p>
        </div>
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-3">
          <form onSubmit={handleSearch} className="flex items-center gap-2 w-full sm:w-auto">
            <Input
              placeholder="Search posts..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 sm:w-64"
            />
            <Button type="submit" variant="outline" size="icon" aria-label="Search">
              <Search className="h-4 w-4" />
            </Button>
          </form>
          <div className="flex items-center gap-2">
            <Select value={filterStatus} onValueChange={handleStatusFilter}>
              <SelectTrigger className="flex-1 sm:w-[180px]" aria-label="Filter by status">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {canCreate && (
              <Button onClick={openCreate} className="shrink-0">
                <Plus className="mr-2 h-4 w-4" />
                New Post
              </Button>
            )}
          </div>
        </div>
      </div>

      {posts.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <FileText className="h-12 w-12 mx-auto text-white/20 mb-4" />
            <h3 className="text-lg font-medium mb-2">No posts found</h3>
            <p className="text-white/50 mb-4">
              {searchQuery || (filterStatus && filterStatus !== "ALL")
                ? "Try adjusting your search or filters"
                : "Create your first post to get started"}
            </p>
            {canCreate && (
              <Button onClick={openCreate}>
                <Plus className="mr-2 h-4 w-4" />
                Create Post
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="space-y-3">
            {posts.map((post) => {
              const platforms = JSON.parse(post.platforms || "[]");
              const canEditPost = canEdit(post);
              const canDeletePost = canDelete(post);
              const canApprovePost = canApprove(post);
              const canSchedulePost = canSchedule(post);

              return (
                <Card key={post.id} className="overflow-hidden">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-3 mb-2">
                          <AvatarComponent
                            src={post.creator.image}
                            name={post.creator.name || post.creator.email}
                            className="h-8 w-8"
                          />
                          <div>
                            <p className="font-medium">
                              {post.name ? `${post.name} — ` : ""}
                              {post.creator.name || post.creator.email}
                            </p>
                            <p className="text-sm text-white/50">
                              {formatRelativeTime(post.createdAt)}
                            </p>
                          </div>
                          <Badge variant="outline" className={getStatusColor(post.status)}>
                            {post.status.replace(/_/g, " ")}
                          </Badge>
                          {post.scheduledAt && (
                            <Badge
                              variant="outline"
                              className="bg-orange-500/20 text-orange-400 flex items-center gap-1"
                            >
                              <Clock className="h-3 w-3" />
                              {new Date(post.scheduledAt).toLocaleString()}
                            </Badge>
                          )}
                        </div>
                        <p className="text-white/80 mb-3 line-clamp-2">{post.caption}</p>
                        <div className="flex flex-wrap items-center gap-3 text-sm">
                          <div className="flex items-center gap-1 text-white/50">
                            {platforms.map((p: string) => (
                              <span
                                key={p}
                                className="flex items-center gap-1 px-2 py-0.5 rounded bg-white/10"
                              >
                                {getPlatformIcon(p)} {p}
                              </span>
                            ))}
                          </div>
                          {post.reviewer && (
                            <span className="text-xs text-white/50">
                              Assignee: {post.reviewer.name || post.reviewer.email}
                            </span>
                          )}
                          {post.rejectionReason && (
                            <Badge variant="destructive" className="text-xs">
                              Rejected: {post.rejectionReason.slice(0, 50)}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem asChild>
                            <Link href={`/dashboard/${workspaceId}/content/${post.id}`}>
                              View Details
                            </Link>
                          </DropdownMenuItem>
                          {canEditPost &&
                            post.status !== "PUBLISHED" &&
                            post.status !== "PUBLISHING" && (
                              <>
                                <DropdownMenuItem onClick={() => openEdit(post)}>
                                  <Edit className="mr-2 h-4 w-4" />
                                  Edit
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleDuplicate(post)}>
                                  <Copy className="mr-2 h-4 w-4" />
                                  Duplicate
                                </DropdownMenuItem>
                              </>
                            )}
                          {canApprovePost && post.status === "PENDING_APPROVAL" && (
                            <>
                              <DropdownMenuLabel>Review</DropdownMenuLabel>
                              <DropdownMenuItem onClick={() => handleQuickApprove(post)}>
                                <CheckCircle className="mr-2 h-4 w-4 text-green-400" />
                                Approve
                              </DropdownMenuItem>
                              <DropdownMenuItem asChild className="text-red-400">
                                <Link
                                  href={`/dashboard/${workspaceId}/content/${post.id}?tab=approvals`}
                                >
                                  <XCircle className="mr-2 h-4 w-4" />
                                  Reject with Reason
                                </Link>
                              </DropdownMenuItem>
                            </>
                          )}
                          {canSchedulePost && (
                            <DropdownMenuItem asChild>
                              <Link
                                href={`/dashboard/${workspaceId}/content/${post.id}?tab=schedule`}
                              >
                                <Clock className="mr-2 h-4 w-4" />
                                Schedule
                              </Link>
                            </DropdownMenuItem>
                          )}
                          {post.publishedPosts.length > 0 && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuLabel>Published</DropdownMenuLabel>
                              {post.publishedPosts.map((pub) => (
                                <DropdownMenuItem key={pub.id} asChild>
                                  <a
                                    href={pub.platformUrl || "#"}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    <ExternalLink className="mr-2 h-4 w-4" />
                                    View on {pub.platform}
                                  </a>
                                </DropdownMenuItem>
                              ))}
                            </>
                          )}
                          {canDeletePost &&
                            post.status !== "PUBLISHED" &&
                            post.status !== "PUBLISHING" && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => setDeleteTarget(post)}
                                  className="text-red-400 focus:text-red-300"
                                >
                                  <Trash2 className="mr-2 h-4 w-4" />
                                  Delete
                                </DropdownMenuItem>
                              </>
                            )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  router.push(
                    `/dashboard/${workspaceId}/content?${new URLSearchParams({
                      ...Object.fromEntries(searchParams),
                      page: String(page - 1),
                    }).toString()}`
                  )
                }
                disabled={page === 1}
              >
                Previous
              </Button>
              <span className="text-white/50">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  router.push(
                    `/dashboard/${workspaceId}/content?${new URLSearchParams({
                      ...Object.fromEntries(searchParams),
                      page: String(page + 1),
                    }).toString()}`
                  )
                }
                disabled={page === totalPages}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}

      {/* Create Post Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create New Post</DialogTitle>
            <DialogDescription>Compose, assign, and plan your social media post</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label htmlFor="create-name">Post Title</Label>
              <Input
                id="create-name"
                placeholder="Optional campaign/post title"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="caption">Caption *</Label>
              <Textarea
                id="caption"
                placeholder="Write your post..."
                value={formData.caption}
                onChange={(e) => setFormData({ ...formData, caption: e.target.value })}
                className="min-h-[110px] mt-1.5"
              />
            </div>
            <div>
              <Label>Media</Label>
              <div className="border-2 border-dashed rounded-lg p-5 transition-colors border-white/10 hover:border-white/20 mt-1.5">
                <input
                  type="file"
                  id="create-media-upload"
                  multiple
                  accept="image/*,video/mp4,video/webm"
                  onChange={(e) => e.target.files && handleFileChange(e.target.files)}
                  className="hidden"
                />
                <label htmlFor="create-media-upload" className="cursor-pointer block text-center">
                  <p className="font-medium">Add media files</p>
                  <p className="text-sm text-white/50">Click to browse (max 10 files, 10MB each)</p>
                </label>
                {formData.mediaPreviews.length > 0 && (
                  <div className="flex flex-wrap gap-3 mt-4">
                    {formData.mediaPreviews.map((preview, index) => (
                      <div
                        key={index}
                        className="relative w-24 h-24 rounded-lg overflow-hidden border border-white/10"
                      >
                        {formData.mediaFiles[index]?.type.startsWith("video/") ? (
                          <video src={preview} className="w-full h-full object-cover" muted />
                        ) : (
                          <img
                            src={preview}
                            alt={`Media ${index + 1}`}
                            className="w-full h-full object-cover"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => removeMedia(index)}
                          className="absolute top-1 right-1 p-1 rounded-full bg-red-500/80 text-white hover:bg-red-500"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div>
              <Label>Platforms</Label>
              <div className="flex flex-wrap gap-2 mt-1.5">
                {["INSTAGRAM", "FACEBOOK", "LINKEDIN", "X"].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() =>
                      setFormData({
                        ...formData,
                        platforms: formData.platforms.includes(p)
                          ? formData.platforms.filter((pl) => pl !== p)
                          : [...formData.platforms, p],
                      })
                    }
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                      formData.platforms.includes(p)
                        ? "bg-accent-orange text-white"
                        : "bg-white/10 text-white/70 hover:bg-white/20"
                    )}
                  >
                    {getPlatformIcon(p)} {p}
                  </button>
                ))}
              </div>
            </div>
            {socialAccounts.length > 0 && (
              <div>
                <Label>Select Connected Accounts</Label>
                <div className="space-y-2 mt-1.5">
                  {socialAccounts.map((account) => (
                    <label key={account.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.selectedAccounts.includes(account.id)}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            selectedAccounts: e.target.checked
                              ? [...formData.selectedAccounts, account.id]
                              : formData.selectedAccounts.filter((a) => a !== account.id),
                          })
                        }
                        className="rounded border-white/20"
                      />
                      <span className="flex items-center gap-2 text-sm">
                        {getPlatformIcon(account.platform)} {account.accountName}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="create-status">Status</Label>
                <Select
                  value={formData.status}
                  onValueChange={(v) => setFormData({ ...formData, status: v })}
                >
                  <SelectTrigger id="create-status" className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DRAFT">Draft</SelectItem>
                    <SelectItem value="PENDING_APPROVAL">Pending Approval</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="create-assignee">Assign Reviewer / Teammate</Label>
                <Select
                  value={formData.reviewerId}
                  onValueChange={(v) => setFormData({ ...formData, reviewerId: v })}
                >
                  <SelectTrigger id="create-assignee" className="mt-1.5">
                    <SelectValue placeholder="Optional assignee" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Unassigned</SelectItem>
                    {members.map((m) => (
                      <SelectItem key={m.userId} value={m.userId}>
                        {m.user.name || m.user.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="create-scheduled-at">Target Schedule Date &amp; Time</Label>
              <Input
                id="create-scheduled-at"
                type="datetime-local"
                value={formData.scheduledAt}
                onChange={(e) => setFormData({ ...formData, scheduledAt: e.target.value })}
                className="mt-1.5"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={creating}>
              {creating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Create Post"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Post Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Post</DialogTitle>
            <DialogDescription>Update your social media post</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label htmlFor="edit-caption">Caption *</Label>
              <Textarea
                id="edit-caption"
                placeholder="Write your post..."
                value={formData.caption}
                onChange={(e) => setFormData({ ...formData, caption: e.target.value })}
                className="min-h-[120px] mt-1.5"
              />
            </div>
            <div>
              <Label>Platforms</Label>
              <div className="flex flex-wrap gap-2 mt-1.5">
                {["INSTAGRAM", "FACEBOOK", "LINKEDIN", "X"].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() =>
                      setFormData({
                        ...formData,
                        platforms: formData.platforms.includes(p)
                          ? formData.platforms.filter((pl) => pl !== p)
                          : [...formData.platforms, p],
                      })
                    }
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                      formData.platforms.includes(p)
                        ? "bg-accent-orange text-white"
                        : "bg-white/10 text-white/70 hover:bg-white/20"
                    )}
                  >
                    {getPlatformIcon(p)} {p}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label htmlFor="edit-assignee">Assigned Reviewer</Label>
              <Select
                value={formData.reviewerId}
                onValueChange={(v) => setFormData({ ...formData, reviewerId: v })}
              >
                <SelectTrigger id="edit-assignee" className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Unassigned</SelectItem>
                  {members.map((m) => (
                    <SelectItem key={m.userId} value={m.userId}>
                      {m.user.name || m.user.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Post</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this post? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete} disabled={deleting}>
              {deleting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete Post"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
