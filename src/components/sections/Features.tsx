"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ArrowRight } from "@phosphor-icons/react";
import { features, flagshipProduct } from "@/lib/content";
import { featureIconMap } from "@/lib/feature-icons";
import { IconBadge } from "@/components/ui/IconBadge";
import { TechCard, TechChip } from "@/components/ui/TechCard";

const FEATURE_ROUTES: Record<string, string> = {
  team: "/dashboard/[workspaceId]/team",
  schedule: "/dashboard/[workspaceId]/calendar",
};

export function Features() {
  const { data: session } = useSession();
  const [defaultWorkspaceId, setDefaultWorkspaceId] = useState<string | null>(null);
  const [loadedForUser, setLoadedForUser] = useState<string | null>(null);
  const userId = session?.user?.id ?? null;
  const loadingWorkspace = Boolean(userId && loadedForUser !== userId);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetch("/api/user/workspaces")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data.workspaces && data.workspaces.length > 0) {
          setDefaultWorkspaceId(data.workspaces[0].id);
        }
      })
      .catch(() => {
        // Ignore errors, will use signin fallback
      })
      .finally(() => {
        if (!cancelled) {
          setLoadedForUser(userId);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return (
    <section
      id="capabilities"
      className="border-t border-border-glass bg-surface px-4 py-20 sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-7xl">
        <div className="mb-12 max-w-2xl">
          <p className="eyebrow text-text-muted">
            {flagshipProduct.name} features
          </p>
          <h2 className="mt-2 text-3xl font-bold sm:text-4xl">
            Everything you need for{" "}
            <span className="text-gradient">automated marketing</span>
          </h2>
          <div className="section-heading-line mt-4" />
          <p className="mt-4 text-lg leading-relaxed text-text-muted">
            Connect platforms, link your team, and let AI agents handle Reddit,
            X, and more - with approvals when you want control.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((feature) => {
            const Icon = featureIconMap[feature.icon];
            const isApproval = feature.id === "approval";
            const route = FEATURE_ROUTES[feature.id];
            const isAuthFeature = Boolean(route);

            const card = (
              <TechCard
                key={feature.id}
                as="article"
                size="sm"
                variant={isApproval ? "featured" : "default"}
                className={
                  isApproval
                    ? "h-full cursor-pointer transition-all duration-300 group-hover:-translate-y-0.5 group-hover:shadow-[0_0_44px_-8px_rgba(255,138,0,0.4)]"
                    : isAuthFeature || feature.id === "connect"
                      ? "h-full cursor-pointer transition-colors hover:border-accent-orange/50"
                      : "h-full"
                }
                innerClassName="flex h-full flex-col p-5"
              >
                <div className="mb-4 flex items-start justify-between gap-2">
                  <IconBadge icon={Icon} size="sm" />
                  {isApproval && <TechChip accent>Open workflow</TechChip>}
                </div>
                <h3 className="text-sm font-bold text-text-primary">
                  {feature.title}
                </h3>
                <p className="mt-2 flex-1 text-xs leading-relaxed text-text-muted">
                  {feature.teaser}
                </p>
                {isApproval && (
                  <div className="mt-4 flex items-center gap-1.5 border-t border-white/[0.08] pt-3 text-xs font-semibold text-[#ffae43]">
                    <span>Launch approval studio</span>
                    <ArrowRight
                      weight="bold"
                      size={13}
                      className="transition-transform duration-200 group-hover:translate-x-1"
                    />
                  </div>
                )}
              </TechCard>
            );

            if (isApproval) {
              return (
                <Link
                  key={feature.id}
                  href="/approvals"
                  className="group block h-full rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff8a00]"
                >
                  {card}
                </Link>
              );
            }

            // Multi-platform connect opens the live Connections dashboard.
            if (feature.id === "connect") {
              return (
                <Link
                  key={feature.id}
                  href="/dashboard/connections"
                  className="block h-full rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff8a00]"
                >
                  {card}
                </Link>
              );
            }

            if (isAuthFeature) {
              if (session?.user && loadingWorkspace) {
                return card;
              }
              const href =
                session?.user && defaultWorkspaceId
                  ? route.replace("[workspaceId]", defaultWorkspaceId)
                  : "/auth/signin";
              return (
                <Link
                  key={feature.id}
                  href={href}
                  className="block h-full rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff8a00]"
                >
                  {card}
                </Link>
              );
            }

            return card;
          })}
        </div>
      </div>
    </section>
  );
}
