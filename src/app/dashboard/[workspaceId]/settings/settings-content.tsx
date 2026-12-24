"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AvatarComponent } from "@/components/ui/avatar";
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
import { Plus, X, Trash2, Edit, MoreHorizontal, Loader2, Shield, Key, MoreHorizontal as MoreHoriz } from "lucide-react";
import { InstagramLogo as Instagram, FacebookLogo as Facebook, LinkedinLogo as Linkedin } from "@phosphor-icons/react";
import { cn, getStatusColor, getPlatformIcon } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

const ROLE_OPTIONS = [
  { value: "CEO", label: "CEO" },
  { value: "COO", label: "COO" },
  { value: "CMO", label: "CMO" },
  { value: "CTO", label: "CTO" },
  { value: "CFO", label: "CFO" },
  { value: "VP_MARKETING", label: "VP Marketing" },
  { value: "VP_OPERATIONS", label: "VP Operations" },
  { value: "SENIOR_EXECUTIVE", label: "Senior Executive" },
  { value: "EXECUTIVE", label: "Executive" },
  { value: "DIRECTOR_MARKETING", label: "Director of Marketing" },
  { value: "DIRECTOR_OPERATIONS", label: "Director of Operations" },
  { value: "ADMIN", label: "Admin" },
  { value: "MARKETING_MANAGER", label: "Marketing Manager" },
  { value: "CONTENT_CREATOR", label: "Content Creator" },
  { value: "REVIEWER", label: "Reviewer" },
  { value: "SOCIAL_MEDIA_MANAGER", label: "Social Media Manager" },
  { value: "COMMUNITY_MANAGER", label: "Community Manager" },
  { value: "INTERN", label: "Intern" },
];

interface SocialAccount {
  id: string;
  platform: string;
  platformAccountId: string;
  accountName: string;
  accountUsername: string | null;
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: string | null;
  scope: string | null;
  status: string;
  ownerId: string;
  owner: { id: string; name: string | null; email: string; image: string | null };
  permissions: Array<{
    id: string;
    userId: string;
    canRead: boolean;
    canWrite: boolean;
    canPublish: boolean;
    canManage: boolean;
    user: { id: string; name: string | null; email: string; image: string | null };
  }>;
}

interface Member {
  id: string;
  userId: string;
  role: string;
  permissions: Record<string, unknown>;
  joinedAt: string;
  user: { id: string; name: string | null; email: string; image: string | null };
}

interface Workspace {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  ownerId: string;
}

interface SettingsContentProps {
  socialAccounts: SocialAccount[];
  members: Member[];
  workspace: Workspace;
  userRole: string;
  currentUserId: string;
  workspaceId: string;
}

const PLATFORM_ICONS = {
  INSTAGRAM: Instagram,
  FACEBOOK: Facebook,
  LINKEDIN: Linkedin,
  X: X,
};

function renderAccountCard(account: SocialAccount, handleUpdatePermissions: (accountId: string, userId: string, permissions: any) => Promise<void>, handleDisconnectAccount: (accountId: string) => Promise<void>) {
  const PlatformIcon = PLATFORM_ICONS[account.platform as keyof typeof PLATFORM_ICONS] || Key;
  return (
    <Card key={account.id}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className={cn("p-3 rounded-xl", `bg-${account.platform.toLowerCase()}-500/20`)}>
              <PlatformIcon className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="font-medium">{account.accountName}</p>
                <Badge variant="outline" className={getStatusColor(account.status)}>
                  {account.status}
                </Badge>
              </div>
              {account.accountUsername && (
                <p className="text-sm text-white/50">@{account.accountUsername}</p>
              )}
              <p className="text-xs text-white/40">
                Owned by {account.owner.name || account.owner.email}
              </p>
            </div>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon">
                <MoreHoriz className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Account Permissions</DropdownMenuLabel>
              {account.permissions.map((perm) => (
                <DropdownMenuItem key={perm.id} className="flex items-center gap-2 px-2 py-1.5">
                  <AvatarComponent src={perm.user.image} name={perm.user.name} className="h-6 w-6" />
                  <span className="text-sm">{perm.user.name || perm.user.email}</span>
                  <div className="flex items-center gap-1 ml-auto">
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={perm.canRead}
                        disabled
                      /> Read
                    </label>
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={perm.canWrite}
                        onChange={(e) => handleUpdatePermissions(account.id, perm.userId, { ...perm, canWrite: e.target.checked })}
                      /> Write
                    </label>
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={perm.canPublish}
                        onChange={(e) => handleUpdatePermissions(account.id, perm.userId, { ...perm, canPublish: e.target.checked })}
                      /> Publish
                    </label>
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={perm.canManage}
                        onChange={(e) => handleUpdatePermissions(account.id, perm.userId, { ...perm, canManage: e.target.checked })}
                      /> Manage
                    </label>
                  </div>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => handleDisconnectAccount(account.id)} className="text-red-400 focus:text-red-300">
                <Trash2 className="mr-2 h-4 w-4" />
                Disconnect Account
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardContent>
    </Card>
  );
}

export function SettingsContent({
  socialAccounts,
  members,
  workspace,
  userRole,
  currentUserId,
  workspaceId,
}: SettingsContentProps) {
  const [activeTab, setActiveTab] = useState<string>("general");
  const [isAdmin] = useState(userRole === "ADMIN");
  const [connectingAccount, setConnectingAccount] = useState<string | null>(null);
  const [connectForm, setConnectForm] = useState({
    platform: "INSTAGRAM",
    platformAccountId: "",
    accountName: "",
    accountUsername: "",
    accessToken: "",
    refreshToken: "",
  });
  const { toast } = useToast();

  const handleConnectAccount = async () => {
    if (!connectForm.platformAccountId || !connectForm.accountName || !connectForm.accessToken) {
      toast({ title: "Error", description: "Please fill in all required fields", variant: "destructive" });
      return;
    }
    setConnectingAccount(connectForm.platform);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/social-accounts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(connectForm),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to connect account");
      }
      toast({ title: "Account connected", description: `${connectForm.accountName} has been connected.` });
      setConnectForm({ platform: "INSTAGRAM", platformAccountId: "", accountName: "", accountUsername: "", accessToken: "", refreshToken: "" });
      window.location.reload();
    } catch (err) {
      toast({ title: "Error", description: err instanceof Error ? err.message : "Failed to connect account", variant: "destructive" });
    } finally {
      setConnectingAccount(null);
    }
  };

  const handleDisconnectAccount = async (accountId: string) => {
    if (!confirm("Are you sure you want to disconnect this account?")) return;
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/social-accounts/${accountId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to disconnect account");
      toast({ title: "Account disconnected", description: "The account has been removed from the workspace." });
      window.location.reload();
    } catch (err) {
      toast({ title: "Error", description: "Failed to disconnect account", variant: "destructive" });
    }
  };

  const handleUpdatePermissions = async (accountId: string, userId: string, permissions: any) => {
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/social-accounts/${accountId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, ...permissions }),
      });
      if (!res.ok) throw new Error("Failed to update permissions");
      toast({ title: "Permissions updated", description: "Account permissions have been updated." });
    } catch (err) {
      toast({ title: "Error", description: "Failed to update permissions", variant: "destructive" });
    }
  };

  const isOwner = workspace.ownerId === currentUserId;

  // Render accounts list
  const getPlatformIconComponent = (platform: string) => {
    switch (platform) {
      case "INSTAGRAM": return <Instagram className="h-6 w-6" />;
      case "FACEBOOK": return <Facebook className="h-6 w-6" />;
      case "LINKEDIN": return <Linkedin className="h-6 w-6" />;
      case "X": return <X className="h-6 w-6" />;
      default: return <Key className="h-6 w-6" />;
    }
  };

  const accountsList = socialAccounts.map((account) => (
    <Card key={account.id}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className={cn("p-3 rounded-xl", `bg-${account.platform.toLowerCase()}-500/20`)}>
              {getPlatformIconComponent(account.platform)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="font-medium">{account.accountName}</p>
                <Badge variant="outline" className={getStatusColor(account.status)}>
                  {account.status}
                </Badge>
              </div>
              {account.accountUsername && (
                <p className="text-sm text-white/50">@{account.accountUsername}</p>
              )}
              <p className="text-xs text-white/40">
                Owned by {account.owner.name || account.owner.email}
              </p>
            </div>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon">
                <MoreHoriz className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Account Permissions</DropdownMenuLabel>
              {account.permissions.map((perm) => (
                <DropdownMenuItem key={perm.id} className="flex items-center gap-2 px-2 py-1.5">
                  <AvatarComponent src={perm.user.image} name={perm.user.name} className="h-6 w-6" />
                  <span className="text-sm">{perm.user.name || perm.user.email}</span>
                  <div className="flex items-center gap-1 ml-auto">
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={perm.canRead}
                        disabled
                      /> Read
                    </label>
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={perm.canWrite}
                        onChange={(e) => handleUpdatePermissions(account.id, perm.userId, { ...perm, canWrite: e.target.checked })}
                      /> Write
                    </label>
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={perm.canPublish}
                        onChange={(e) => handleUpdatePermissions(account.id, perm.userId, { ...perm, canPublish: e.target.checked })}
                      /> Publish
                    </label>
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={perm.canManage}
                        onChange={(e) => handleUpdatePermissions(account.id, perm.userId, { ...perm, canManage: e.target.checked })}
                      /> Manage
                    </label>
                  </div>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => handleDisconnectAccount(account.id)} className="text-red-400 focus:text-red-300">
                <Trash2 className="mr-2 h-4 w-4" />
                Disconnect Account
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardContent>
    </Card>
  ));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Settings</h2>
          <p className="text-white/50">Manage workspace settings and connected accounts</p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="accounts">Social Accounts</TabsTrigger>
          <TabsTrigger value="members">Team Members</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Workspace Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="workspace-name">Workspace Name</Label>
                <Input id="workspace-name" defaultValue={workspace.name} disabled />
              </div>
              <div>
                <Label htmlFor="workspace-slug">Slug</Label>
                <Input id="workspace-slug" defaultValue={workspace.slug} disabled />
                <p className="text-sm text-white/50 mt-1">This cannot be changed</p>
              </div>
              <div>
                <Label htmlFor="workspace-description">Description</Label>
                <Input
                  id="workspace-description"
                  defaultValue={workspace.description || ""}
                  placeholder="Optional description"
                  disabled
                />
              </div>
              <div>
                <Label>Owner</Label>
                <div className="flex items-center gap-3">
                  <Badge variant="outline" className={cn(getStatusColor("ADMIN"), "text-xs")}>
                    Owner
                  </Badge>
                  <span className="text-white/70">Workspace owner has full administrative access</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {isOwner && (
            <Card className="border-red-500/30">
              <CardHeader>
                <CardTitle className="text-red-400">Danger Zone</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-white/50 mb-4">Once you delete the workspace, there is no going back. Please be certain.</p>
                <Button variant="destructive">Delete Workspace</Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="accounts" className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-medium">Connected Social Accounts</h3>
            <Dialog>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="mr-2 h-4 w-4" />
                  Connect Account
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>Connect Social Account</DialogTitle>
                  <DialogDescription>
                    Enter the account details and access token to connect a social media account.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div>
                    <Label htmlFor="platform">Platform</Label>
                    <Select value={connectForm.platform} onValueChange={(v) => setConnectForm({ ...connectForm, platform: v })}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="INSTAGRAM">Instagram</SelectItem>
                        <SelectItem value="FACEBOOK">Facebook</SelectItem>
                        <SelectItem value="LINKEDIN">LinkedIn</SelectItem>
                        <SelectItem value="X">X (Twitter)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="platformAccountId">Platform Account ID</Label>
                    <Input
                      id="platformAccountId"
                      placeholder="e.g., 123456789"
                      value={connectForm.platformAccountId}
                      onChange={(e) => setConnectForm({ ...connectForm, platformAccountId: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="accountName">Account Name</Label>
                    <Input
                      id="accountName"
                      placeholder="e.g., My Brand"
                      value={connectForm.accountName}
                      onChange={(e) => setConnectForm({ ...connectForm, accountName: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="accountUsername">Username (optional)</Label>
                    <Input
                      id="accountUsername"
                      placeholder="e.g., @mybrand"
                      value={connectForm.accountUsername}
                      onChange={(e) => setConnectForm({ ...connectForm, accountUsername: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="accessToken">Access Token</Label>
                    <Input
                      id="accessToken"
                      type="password"
                      placeholder="Paste your access token"
                      value={connectForm.accessToken}
                      onChange={(e) => setConnectForm({ ...connectForm, accessToken: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="refreshToken">Refresh Token (optional)</Label>
                    <Input
                      id="refreshToken"
                      type="password"
                      placeholder="Paste your refresh token"
                      value={connectForm.refreshToken}
                      onChange={(e) => setConnectForm({ ...connectForm, refreshToken: e.target.value })}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setConnectForm({ platform: "INSTAGRAM", platformAccountId: "", accountName: "", accountUsername: "", accessToken: "", refreshToken: "" })}>Cancel</Button>
                  <Button onClick={handleConnectAccount} disabled={connectingAccount !== null}>
                    {connectingAccount ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Key className="mr-2 h-4 w-4" />}
                    Connect Account
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          {socialAccounts.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <Key className="h-12 w-12 mx-auto text-white/20 mb-4" />
                <h3 className="text-lg font-medium mb-2">No accounts connected</h3>
                <p className="text-white/50 mb-4">Connect your social media accounts to start publishing content</p>
                <Dialog>
                  <DialogTrigger asChild>
                    <Button>
                      <Plus className="mr-2 h-4 w-4" />
                      Connect Account
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-md">
                    <DialogHeader>
                      <DialogTitle>Connect Social Account</DialogTitle>
                      <DialogDescription>
                        Enter the account details and access token to connect a social media account.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                      <div>
                        <Label htmlFor="platform">Platform</Label>
                        <Select value={connectForm.platform} onValueChange={(v) => setConnectForm({ ...connectForm, platform: v })}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="INSTAGRAM">Instagram</SelectItem>
                            <SelectItem value="FACEBOOK">Facebook</SelectItem>
                            <SelectItem value="LINKEDIN">LinkedIn</SelectItem>
                            <SelectItem value="X">X (Twitter)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label htmlFor="platformAccountId">Platform Account ID</Label>
                        <Input
                          id="platformAccountId"
                          placeholder="e.g., 123456789"
                          value={connectForm.platformAccountId}
                          onChange={(e) => setConnectForm({ ...connectForm, platformAccountId: e.target.value })}
                        />
                      </div>
                      <div>
                        <Label htmlFor="accountName">Account Name</Label>
                        <Input
                          id="accountName"
                          placeholder="e.g., My Brand"
                          value={connectForm.accountName}
                          onChange={(e) => setConnectForm({ ...connectForm, accountName: e.target.value })}
                        />
                      </div>
                      <div>
                        <Label htmlFor="accountUsername">Username (optional)</Label>
                        <Input
                          id="accountUsername"
                          placeholder="e.g., @mybrand"
                          value={connectForm.accountUsername}
                          onChange={(e) => setConnectForm({ ...connectForm, accountUsername: e.target.value })}
                        />
                      </div>
                      <div>
                        <Label htmlFor="accessToken">Access Token</Label>
                        <Input
                          id="accessToken"
                          type="password"
                          placeholder="Paste your access token"
                          value={connectForm.accessToken}
                          onChange={(e) => setConnectForm({ ...connectForm, accessToken: e.target.value })}
                        />
                      </div>
                      <div>
                        <Label htmlFor="refreshToken">Refresh Token (optional)</Label>
                        <Input
                          id="refreshToken"
                          type="password"
                          placeholder="Paste your refresh token"
                          value={connectForm.refreshToken}
                          onChange={(e) => setConnectForm({ ...connectForm, refreshToken: e.target.value })}
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setConnectForm({ platform: "INSTAGRAM", platformAccountId: "", accountName: "", accountUsername: "", accessToken: "", refreshToken: "" })}>Cancel</Button>
                      <Button onClick={handleConnectAccount} disabled={connectingAccount !== null}>
                        {connectingAccount ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Key className="mr-2 h-4 w-4" />}
                        Connect Account
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </CardContent>
            </Card>
          ) : (
            <>
              {accountsList}
            </>
          )}
        </TabsContent>

        <TabsContent value="members" className="space-y-6">
          <h3 className="text-lg font-medium">Team Members</h3>
          <p className="text-white/50">Manage team members and their roles in the workspace</p>
          <div className="space-y-3">
            {members.map((member) => (
              <Card key={member.id}>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <AvatarComponent src={member.user.image} name={member.user.name} className="h-10 w-10" />
                      <div>
                        <p className="font-medium">{member.user.name || member.user.email}</p>
                        <p className="text-sm text-white/50">{member.user.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge variant="outline" className={getStatusColor(member.role)}>
                        {member.role.replace("_", " ")}
                      </Badge>
                      {member.userId === workspace.ownerId && (
                        <Badge variant="secondary" className="text-xs">Owner</Badge>
                      )}
                      {member.userId === currentUserId && (
                        <Badge variant="secondary" className="text-xs">You</Badge>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreHoriz className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Change Role</DropdownMenuLabel>
                          {ROLE_OPTIONS.map((role) => (
                            <DropdownMenuItem key={role.value} onClick={() => {}}>
                              {role.label}
                            </DropdownMenuItem>
                          ))}
                          {member.userId !== workspace.ownerId && member.userId !== currentUserId && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-red-400">
                                <Shield className="mr-2 h-4 w-4" />
                                Remove Member
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}