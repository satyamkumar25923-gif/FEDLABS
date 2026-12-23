"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { X, Image as ImageIcon, Loader2, ArrowLeft } from "lucide-react";
import { cn, getPlatformIcon } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

interface SocialAccount {
  id: string;
  platform: string;
  accountName: string;
  accountUsername: string | null;
}

interface Member {
  id: string;
  userId: string;
  role: string;
  user: { id: string; name: string | null; email: string; image: string | null };
}

interface CreatePostContentProps {
  socialAccounts: SocialAccount[];
  members: Member[];
  userRole: string;
  currentUserId: string;
  workspaceId: string;
}

export function CreatePostContent({
  socialAccounts,
  members,
  currentUserId,
  workspaceId,
}: CreatePostContentProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [caption, setCaption] = useState("");
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([]);
  const [status, setStatus] = useState<"DRAFT" | "PENDING_APPROVAL">("DRAFT");
  const [reviewerId, setReviewerId] = useState<string>("NONE");
  const [scheduledAt, setScheduledAt] = useState("");
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [mediaPreviews, setMediaPreviews] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const { toast } = useToast();

  const eligibleReviewers = members.filter(
    (m) => m.userId !== currentUserId && ["ADMIN", "REVIEWER", "MARKETING_MANAGER"].includes(m.role)
  );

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

    if (mediaFiles.length + validFiles.length > 10) {
      toast({
        title: "Too many files",
        description: "Maximum 10 files allowed",
        variant: "destructive",
      });
      return;
    }

    setMediaFiles((prev) => [...prev, ...validFiles]);
    validFiles.forEach((file) => {
      const preview = URL.createObjectURL(file);
      setMediaPreviews((prev) => [...prev, preview]);
    });
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files.length > 0) {
      handleFileChange(e.dataTransfer.files);
    }
  };

  const removeMedia = (index: number) => {
    setMediaFiles((prev) => prev.filter((_, i) => i !== index));
    setMediaPreviews((prev) => {
      URL.revokeObjectURL(prev[index]);
      return prev.filter((_, i) => i !== index);
    });
  };

  const togglePlatform = (platform: string) => {
    setPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform]
    );
  };

  const toggleAccount = (accountId: string) => {
    setSelectedAccounts((prev) =>
      prev.includes(accountId) ? prev.filter((a) => a !== accountId) : [...prev, accountId]
    );
  };

  const submitPost = async (targetStatus: "DRAFT" | "PENDING_APPROVAL") => {
    if (!caption.trim() && mediaFiles.length === 0) {
      toast({
        title: "Error",
        description: "Please add a caption or media attachment",
        variant: "destructive",
      });
      return;
    }
    if (targetStatus === "PENDING_APPROVAL" && platforms.length === 0) {
      toast({
        title: "Error",
        description: "Please select at least one platform",
        variant: "destructive",
      });
      return;
    }
    if (scheduledAt && Number.isNaN(new Date(scheduledAt).getTime())) {
      toast({
        title: "Error",
        description: "Please enter a valid target schedule date & time",
        variant: "destructive",
      });
      return;
    }

    setCreating(true);
    try {
      const formData = new FormData();
      if (name.trim()) formData.append("name", name.trim());
      formData.append("caption", caption);
      formData.append("platforms", JSON.stringify(platforms));
      formData.append("selectedAccounts", JSON.stringify(selectedAccounts));
      formData.append("status", targetStatus);
      if (reviewerId && reviewerId !== "NONE") {
        formData.append("reviewerId", reviewerId);
      }
      if (scheduledAt) {
        formData.append("scheduledAt", new Date(scheduledAt).toISOString());
      }
      mediaFiles.forEach((file) => formData.append("media", file));

      const res = await fetch(`/api/workspaces/${workspaceId}/posts`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Failed to create post");
      }

      toast({
        title: targetStatus === "DRAFT" ? "Draft saved" : "Post created",
        description:
          targetStatus === "PENDING_APPROVAL"
            ? "Post submitted for review."
            : "Your post has been saved.",
      });
      router.push(`/dashboard/${workspaceId}/content`);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => router.back()} aria-label="Back">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h2 className="text-2xl font-bold">Create New Post</h2>
            <p className="text-white/50">Compose, assign, and schedule your social media content</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => submitPost("DRAFT")} disabled={creating}>
            Save Draft
          </Button>
          <Button onClick={() => submitPost(status)} disabled={creating}>
            {creating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Create Post"}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Post Content</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="post-name">Post / Campaign Title</Label>
                <Input
                  id="post-name"
                  placeholder="Optional title shown on the calendar (e.g. Launch Announcement)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={255}
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="caption">Caption *</Label>
                <Textarea
                  id="caption"
                  placeholder="Write your post..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="min-h-[150px] mt-1.5"
                  maxLength={10000}
                />
                <p className="text-sm text-white/50 mt-1">{caption.length}/10000 characters</p>
              </div>

              <div>
                <Label>Media</Label>
                <div
                  className={cn(
                    "border-2 border-dashed rounded-lg p-6 transition-colors mt-1.5",
                    dragActive
                      ? "border-accent-orange bg-accent-orange/10"
                      : "border-white/10 hover:border-white/20"
                  )}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                >
                  <input
                    type="file"
                    id="media-upload"
                    multiple
                    accept="image/*,video/mp4,video/webm"
                    onChange={(e) => e.target.files && handleFileChange(e.target.files)}
                    className="hidden"
                  />
                  <label htmlFor="media-upload" className="cursor-pointer">
                    <div className="flex flex-col items-center gap-3">
                      <ImageIcon className="h-12 w-12 text-white/30" />
                      <div className="text-center">
                        <p className="font-medium">Drag &amp; drop media files here</p>
                        <p className="text-sm text-white/50">or click to browse</p>
                        <p className="text-xs text-white/40 mt-1">
                          Images (JPG, PNG, GIF, WebP) &amp; Videos (MP4, WebM) • Max 10MB each • Up
                          to 10 files
                        </p>
                      </div>
                    </div>
                  </label>
                  {mediaPreviews.length > 0 && (
                    <div className="flex flex-wrap gap-3 mt-4">
                      {mediaPreviews.map((preview, index) => (
                        <div
                          key={index}
                          className="relative w-24 h-24 rounded-lg overflow-hidden border border-white/10"
                        >
                          {mediaFiles[index]?.type.startsWith("video/") ? (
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
                            aria-label={`Remove media ${index + 1}`}
                            className="absolute top-1 right-1 p-1 rounded-full bg-red-500/80 text-white hover:bg-red-500 transition-colors"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Platforms &amp; Accounts</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <Label>Select Platforms</Label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {["INSTAGRAM", "FACEBOOK", "LINKEDIN", "X"].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => togglePlatform(p)}
                      className={cn(
                        "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors",
                        platforms.includes(p)
                          ? "bg-accent-orange text-white"
                          : "bg-white/10 text-white/70 hover:bg-white/20 border border-white/10"
                      )}
                    >
                      {getPlatformIcon(p)} {p}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <Label>Select Connected Accounts</Label>
                <p className="text-sm text-white/50 mt-1">
                  Optional for drafts &amp; planning; required when scheduling auto-publishing
                </p>
                {socialAccounts.length === 0 ? (
                  <div className="mt-3 p-3.5 rounded-lg border border-white/10 bg-white/[0.03] text-sm text-white/60">
                    No social accounts connected yet. You can save and plan this post now, or{" "}
                    <Link
                      href={`/dashboard/${workspaceId}/settings#accounts`}
                      className="text-accent-orange hover:underline"
                    >
                      connect an account in Settings
                    </Link>
                    .
                  </div>
                ) : (
                  <div className="space-y-2 mt-3">
                    {socialAccounts.map((account) => (
                      <label
                        key={account.id}
                        className={cn(
                          "flex items-center gap-3 p-3 rounded-lg border transition-colors cursor-pointer",
                          selectedAccounts.includes(account.id)
                            ? "border-accent-orange/50 bg-accent-orange/10"
                            : "border-white/10 hover:border-white/20"
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={selectedAccounts.includes(account.id)}
                          onChange={() => toggleAccount(account.id)}
                          className="rounded border-white/20"
                        />
                        <span className="flex items-center gap-3 flex-1">
                          <span className="text-2xl">{getPlatformIcon(account.platform)}</span>
                          <span>
                            <span className="block font-medium">{account.accountName}</span>
                            {account.accountUsername && (
                              <span className="block text-sm text-white/50">
                                @{account.accountUsername}
                              </span>
                            )}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Post Settings</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="status">Status</Label>
                <Select
                  value={status}
                  onValueChange={(v) => setStatus(v as "DRAFT" | "PENDING_APPROVAL")}
                >
                  <SelectTrigger id="status" className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DRAFT">Draft</SelectItem>
                    <SelectItem value="PENDING_APPROVAL">Submit for Review</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-white/50 mt-1">
                  {status === "DRAFT"
                    ? "Save as draft to continue editing later"
                    : "Submit for team review before scheduling"}
                </p>
              </div>

              <div>
                <Label htmlFor="target-schedule">Target Schedule Date &amp; Time</Label>
                <Input
                  id="target-schedule"
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="mt-1.5"
                />
                <p className="text-xs text-white/50 mt-1">
                  Shows this post on the Smart Calendar at the chosen slot
                </p>
              </div>

              <div>
                <Label htmlFor="reviewer">Assign Reviewer / Teammate</Label>
                <Select value={reviewerId} onValueChange={setReviewerId}>
                  <SelectTrigger id="reviewer" className="mt-1.5">
                    <SelectValue placeholder="Optional assignee" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Unassigned</SelectItem>
                    {eligibleReviewers.map((m) => (
                      <SelectItem key={m.userId} value={m.userId}>
                        {m.user.name || m.user.email} ({m.role.replace(/_/g, " ")})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="pt-4 border-t border-white/10">
                <h4 className="font-medium mb-3">Post Preview</h4>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {platforms.map((p) => (
                      <Badge key={p} variant="outline" className="gap-1">
                        {getPlatformIcon(p)} {p}
                      </Badge>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedAccounts.map((accountId) => {
                      const account = socialAccounts.find((a) => a.id === accountId);
                      return account ? (
                        <Badge key={accountId} variant="outline" className="gap-1">
                          {getPlatformIcon(account.platform)} {account.accountName}
                        </Badge>
                      ) : null;
                    })}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
