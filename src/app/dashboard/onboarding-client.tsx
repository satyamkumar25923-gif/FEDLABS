"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { UnifyLogo } from "@/components/brand/UnifyLogo";
import { Loader2, Mail, Plus, Check, X } from "lucide-react";

interface PendingInvite {
  id: string;
  token: string;
  role: string;
  workspaceName: string;
  senderName: string;
  expiresAt: string;
}

interface OnboardingClientProps {
  userEmail: string;
  userName: string | null;
  pendingInvites: PendingInvite[];
}

export function OnboardingClient({
  userEmail,
  userName,
  pendingInvites: initialInvites,
}: OnboardingClientProps) {
  const router = useRouter();
  const [invites, setInvites] = useState(initialInvites);
  const [processingToken, setProcessingToken] = useState<string | null>(null);
  const [workspaceName, setWorkspaceName] = useState(
    userName ? `${userName}'s Workspace` : "My Workspace"
  );
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleInviteAction = async (token: string, action: "accept" | "reject") => {
    setError(null);
    setProcessingToken(token);
    try {
      const res = await fetch(`/api/invitations/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to process invitation");
      }
      if (action === "accept" && data.workspace?.id) {
        router.push(`/dashboard/${data.workspace.id}`);
        router.refresh();
      } else {
        setInvites((prev) => prev.filter((inv) => inv.token !== token));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process invitation");
    } finally {
      setProcessingToken(null);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = workspaceName.trim();
    if (!trimmed) {
      setError("Workspace name is required");
      return;
    }
    setError(null);
    setCreating(true);
    try {
      const baseSlug = trimmed
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 36);
      const suffix = Math.random().toString(36).slice(2, 7);
      const slug = `${baseSlug || "workspace"}-${suffix}`;

      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, slug }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to create workspace");
      }
      router.push(`/dashboard/${data.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create workspace");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center prototype-canvas px-4 py-12">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center">
          <UnifyLogo size={48} className="mx-auto mb-3" />
          <h1 className="font-display text-2xl font-bold text-white">Welcome to Unify</h1>
          <p className="text-sm text-white/50 mt-1">
            Signed in as <span className="text-white/80">{userEmail}</span>
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-500/20 border border-red-500/30 text-red-300 text-sm">
            {error}
          </div>
        )}

        {invites.length > 0 && (
          <Card className="bg-[#181818] border-white/10">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Mail className="h-5 w-5 text-accent-orange" />
                Pending Team Invitations
              </CardTitle>
              <CardDescription>
                Accept an invitation below to join your team&apos;s workspace.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {invites.map((invite) => (
                <div
                  key={invite.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg border border-white/10 bg-white/[0.03]"
                >
                  <div>
                    <p className="font-medium text-white">{invite.workspaceName}</p>
                    <p className="text-xs text-white/50 mt-0.5">
                      Invited by {invite.senderName} as{" "}
                      <Badge variant="outline" className="text-[11px] ml-1">
                        {invite.role.replace(/_/g, " ")}
                      </Badge>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={processingToken === invite.token}
                      onClick={() => handleInviteAction(invite.token, "reject")}
                    >
                      <X className="h-4 w-4 mr-1" />
                      Decline
                    </Button>
                    <Button
                      size="sm"
                      disabled={processingToken === invite.token}
                      onClick={() => handleInviteAction(invite.token, "accept")}
                    >
                      {processingToken === invite.token ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <Check className="h-4 w-4 mr-1" />
                          Accept
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        <Card className="bg-[#181818] border-white/10">
          <CardHeader>
            <CardTitle className="text-lg">Create a New Workspace</CardTitle>
            <CardDescription>
              Start your own workspace to manage team members, calendars, and campaigns.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateWorkspace} className="space-y-4">
              <div>
                <Label htmlFor="ws-name">Workspace Name</Label>
                <Input
                  id="ws-name"
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="Acme Marketing"
                  required
                  className="mt-1.5"
                />
              </div>
              <Button type="submit" className="w-full" disabled={creating}>
                {creating ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating workspace...
                  </>
                ) : (
                  <>
                    <Plus className="mr-2 h-4 w-4" />
                    Launch Workspace
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
