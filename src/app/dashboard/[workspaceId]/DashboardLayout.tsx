"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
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
  LayoutDashboard,
  Users,
  Calendar,
  FileText,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Bell,
  Plus,
  Menu,
  X,
} from "lucide-react";
import { signOut } from "next-auth/react";
import { UnifyLogo } from "@/components/brand/UnifyLogo";
import { Toaster } from "@/components/ui/toaster";

const navigation = [
  { name: "Overview", href: "/dashboard/[workspaceId]", icon: LayoutDashboard },
  { name: "Team", href: "/dashboard/[workspaceId]/team", icon: Users },
  { name: "Calendar", href: "/dashboard/[workspaceId]/calendar", icon: Calendar },
  { name: "Content", href: "/dashboard/[workspaceId]/content", icon: FileText },
  { name: "Settings", href: "/dashboard/[workspaceId]/settings", icon: Settings },
];

interface DashboardLayoutProps {
  children: React.ReactNode;
  workspace: {
    id: string;
    name: string;
    slug: string;
    userRole: string;
  };
  user: {
    id: string;
    name: string | null | undefined;
    email: string;
    image: string | null | undefined;
  };
}

export default function DashboardLayout({ children, workspace, user }: DashboardLayoutProps) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-dvh lg:h-screen prototype-canvas text-white font-sans overflow-x-hidden">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/70 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          "fixed left-0 top-0 z-40 h-dvh border-r border-border-glass bg-surface transition-all duration-300",
          // Mobile: hidden off-canvas unless opened via menu button
          mobileMenuOpen ? "translate-x-0 w-64" : "-translate-x-full w-64",
          // Desktop: always visible and collapsible
          "lg:translate-x-0",
          sidebarOpen ? "lg:w-64" : "lg:w-20"
        )}
      >
        <div className="flex h-full flex-col">
          <div className="flex h-16 items-center justify-between border-b border-border-glass px-4">
            <Link
              href={`/dashboard/${workspace.id}`}
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2"
            >
              <UnifyLogo size={32} />
              {(sidebarOpen || mobileMenuOpen) && (
                <span className="font-display font-bold text-xl tracking-tight">Unify</span>
              )}
            </Link>
            {/* Mobile close button */}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMobileMenuOpen(false)}
              className="text-white/60 hover:text-white lg:hidden"
              aria-label="Close navigation menu"
            >
              <X size={20} />
            </Button>
            {/* Desktop collapse toggle */}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="hidden lg:inline-flex text-white/50 hover:text-white"
              aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            >
              {sidebarOpen ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
            </Button>
          </div>

          <nav
            className="flex-1 space-y-1 p-3 overflow-y-auto"
            role="navigation"
            aria-label="Main navigation"
          >
            {navigation.map((item) => {
              const targetHref = item.href.replace("[workspaceId]", workspace.id);
              const isActive =
                pathname === targetHref ||
                (item.name !== "Overview" && pathname.startsWith(targetHref));
              const showLabel = sidebarOpen || mobileMenuOpen;
              return (
                <Link
                  key={item.name}
                  href={targetHref}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-accent-orange/15 text-white border border-accent-orange/30"
                      : "text-white/60 hover:bg-surface-elevated hover:text-white",
                    !showLabel && "justify-center"
                  )}
                  title={showLabel ? undefined : item.name}
                >
                  <item.icon size={20} aria-hidden="true" />
                  {showLabel && <span>{item.name}</span>}
                </Link>
              );
            })}
          </nav>

          <div className="border-t border-white/10 p-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  className={cn(
                    "w-full justify-start gap-3",
                    !(sidebarOpen || mobileMenuOpen) && "justify-center"
                  )}
                  title={sidebarOpen || mobileMenuOpen ? undefined : "User menu"}
                >
                  <AvatarComponent src={user.image} name={user.name} className="h-8 w-8 shrink-0" />
                  {(sidebarOpen || mobileMenuOpen) && (
                    <div className="flex-1 text-left min-w-0">
                      <p className="truncate font-medium text-sm">{user.name || "User"}</p>
                      <p className="truncate text-xs text-white/40">{user.email}</p>
                    </div>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 bg-surface border-border-glass">
                <DropdownMenuLabel className="font-medium">Workspace</DropdownMenuLabel>
                <DropdownMenuItem asChild>
                  <Link
                    href={`/dashboard/${workspace.id}/settings`}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Settings className="mr-2 h-4 w-4" />
                    Settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => signOut({ callbackUrl: "/auth/signin" })}
                  className="text-red-400 focus:text-red-300"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </aside>

      <main
        className={cn(
          "flex-1 min-w-0 flex flex-col lg:overflow-hidden transition-all duration-300",
          sidebarOpen ? "lg:pl-64" : "lg:pl-20"
        )}
      >
        <Toaster />
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 sm:gap-4 border-b border-border-glass px-3 sm:px-6 bg-surface">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden shrink-0 text-white/80 hover:text-white"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </Button>
          <div className="flex-1 min-w-0">
            <h1 className="font-display text-base sm:text-xl font-bold tracking-tight truncate">
              {workspace.name}
            </h1>
            <p className="hidden sm:block text-sm text-white/45 truncate">Your workspace dashboard</p>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
              <Bell className="h-5 w-5" />
              <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-red-500 text-[10px] font-bold flex items-center justify-center">
                3
              </span>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/dashboard/${workspace.id}/content/new`}>
                <Plus className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">New Post</span>
              </Link>
            </Button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-3 sm:p-6">{children}</div>
      </main>
    </div>
  );
}
