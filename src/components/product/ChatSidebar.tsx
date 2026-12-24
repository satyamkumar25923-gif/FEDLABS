"use client";

import {
  CaretDown,
  ChartBar,
  MagnifyingGlass,
  NotePencil,
} from "@phosphor-icons/react";
import Link from "next/link";
import { UnifyLogo } from "@/components/brand/UnifyLogo";
import type { ChatThread } from "@/types";
import { useMemo, useState } from "react";

type SidebarView = "chat" | "channels" | "accounts" | "team" | "runs";

type ChatSidebarProps = {
  sidebarOpen: boolean;
  mobileOpen?: boolean;
  activeThreadId: string;
  threads: ChatThread[];
  view: SidebarView;
  onNewChat: () => void;
  onSelectThread: (threadId: string) => void;
};

export function ChatSidebar({
  sidebarOpen,
  mobileOpen = false,
  activeThreadId,
  threads,
  view,
  onNewChat,
  onSelectThread,
}: ChatSidebarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredThreads = useMemo(() => {
    if (!normalizedQuery) return threads;

    return threads.filter((thread) =>
      `${thread.title} ${thread.preview}`.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery, threads]);

  return (
    <aside
      className={`unify-sidebar fixed inset-y-0 left-0 z-40 flex h-full w-[260px] shrink-0 flex-col border-r transition-all duration-200 md:static md:z-auto ${
        mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
      } ${
        sidebarOpen
          ? "md:w-[260px] md:border-r"
          : "md:w-0 md:overflow-hidden md:border-r-0"
      }`}
    >
      <div className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-3">
        <UnifyLogo size={26} showWordmark className="min-w-0 flex-1" />
      </div>

      <div className="space-y-0.5 px-2 py-2">
         <button
           type="button"
           onClick={onNewChat}
           className="flex w-full items-center gap-2.5 rounded-lg border border-white/10 bg-white/10 px-3 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/20"
         >
          <NotePencil weight="fill" size={17} className="text-white/70" />
          New chat
        </button>
        <Link
          href="/analytics"
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-white/75 transition-colors hover:bg-white/[0.06] hover:text-white"
        >
          <ChartBar weight="fill" size={17} className="text-[#ffae43]" />
          Analytics
        </Link>
        <label className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-white/50 transition-colors focus-within:bg-white/10 focus-within:text-white/75">
          <MagnifyingGlass weight="fill" size={17} className="text-white/40" />
          <span className="sr-only">Search chats</span>
          <input
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search chats"
            className="min-w-0 flex-1 bg-transparent text-sm text-white/75 placeholder:text-white/45 focus:outline-none"
          />
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" data-lenis-prevent>
        <p className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-white/30">
          Recent
        </p>
        {filteredThreads.length > 0 ? (
          <ul className="space-y-0.5">
            {filteredThreads.map((thread) => (
              <li key={thread.id}>
                <button
                  type="button"
                  onClick={() => onSelectThread(thread.id)}
                 className={`w-full rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                     view === "chat" && activeThreadId === thread.id
                       ? "unify-nav-active text-white"
                       : "text-white/55 hover:bg-white/10"
                   }`}
                >
                  <span className="block truncate font-medium">{thread.title}</span>
                  <span className="mt-0.5 block truncate text-[11px] text-white/35">
                    {thread.preview}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-lg px-3 py-3 text-sm text-white/35">
            No chats found.
          </p>
        )}

        <div className="my-3 border-t border-white/[0.06]" />

        <p className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-white/30">
          Preview scope
        </p>
        <p className="px-3 text-xs leading-relaxed text-white/35">
          Chat UI only. Platform connectors and account flows will plug in from
          separate task branches.
        </p>
      </div>

      <div className="border-t border-white/[0.06] p-3">
         <button
           type="button"
           className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm text-white/65 transition-colors hover:bg-white/10"
         >
          <span className="truncate font-medium">Acme Startup</span>
          <CaretDown weight="fill" size={14} className="shrink-0 text-white/35" />
        </button>
      </div>
    </aside>
  );
}
