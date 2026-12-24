"use client";

import { UnifyLogo } from "@/components/brand/UnifyLogo";
import { ChatComposer } from "./ChatComposer";
import { ChatConversation } from "./ChatConversation";
import { ChatSidebar } from "./ChatSidebar";
import {
  Circle,
  LinkedinLogo,
  Plus,
  RedditLogo,
  SidebarSimple,
  XLogo,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import {
  agentRuns,
  chatMockReply,
  chatSeedMessages,
  chatSuggestedPrompts,
  chatThreads,
  connectedAccounts,
  teamMembers,
} from "@/lib/content";
import type { ChatMessage } from "@/types";

type Channel = "reddit" | "x" | "linkedin";
type Agent = "growth" | "launch" | "engage";
type SidebarView = "chat" | "channels" | "accounts" | "team" | "runs";

const platformIcon = {
  reddit: RedditLogo,
  x: XLogo,
  linkedin: LinkedinLogo,
} as const;

const channels: { id: Channel; label: string; connected: boolean }[] = [
  { id: "reddit", label: "Reddit", connected: true },
  { id: "x", label: "X", connected: true },
  { id: "linkedin", label: "LinkedIn", connected: false },
];

const agents: { id: Agent; label: string }[] = [
  { id: "growth", label: "Growth agent" },
  { id: "launch", label: "Launch agent" },
  { id: "engage", label: "Engage agent" },
];

const runStatusStyle: Record<string, string> = {
  Running: "bg-emerald-500/15 text-emerald-400",
  Scheduled: "bg-white/10 text-white/55",
  Draft: "bg-white/10 text-white/50",
};

function memberInitials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function PlatformIcon({ platform }: { platform: Channel }) {
  const Icon = platformIcon[platform];
  return <Icon weight="fill" size={16} className="shrink-0 text-white/70" />;
}

function createMessageId(prefix: string) {
  return `${prefix}-${crypto.randomUUID()}`;
}

function createThreadMessages() {
  return Object.fromEntries(
    chatThreads.map((thread) => [thread.id, thread.messages])
  );
}

type UnifyAppProps = {
  className?: string;
  heightClassName?: string;
};

export function UnifyApp({
  className = "",
  heightClassName = "h-[min(680px,78vh)]",
}: UnifyAppProps) {
  const [view, setView] = useState<SidebarView>("chat");
  const [threads, setThreads] = useState(chatThreads);
  const [activeThread, setActiveThread] = useState(chatThreads[0].id);
  const [messagesByThread, setMessagesByThread] =
    useState<Record<string, ChatMessage[]>>(createThreadMessages);
  const [input, setInput] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [channel, setChannel] = useState<Channel>("reddit");
  const [agent, setAgent] = useState<Agent>("growth");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messages = messagesByThread[activeThread] ?? chatSeedMessages;

  const hasUserMessages = messages.some((m) => m.role === "user");
  const showEmptyHero = view === "chat" && !hasUserMessages && !isThinking;

  const displayAccounts =
    channel === "linkedin"
      ? connectedAccounts
      : connectedAccounts.filter((a) => a.platform === channel);

  useEffect(() => {
    if (view !== "chat") return;
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, isThinking, view]);

  const sendMessage = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isThinking) return;
    const threadId = activeThread;
    setView("chat");

    setMessagesByThread((prev) => ({
      ...prev,
      [threadId]: [
        ...(prev[threadId] ?? chatSeedMessages),
        { id: createMessageId("user"), role: "user", content: trimmed },
      ],
    }));
    setInput("");
    setIsThinking(true);

    window.setTimeout(() => {
      setMessagesByThread((prev) => ({
        ...prev,
        [threadId]: [
          ...(prev[threadId] ?? chatSeedMessages),
          {
            id: createMessageId("assistant"),
            role: "assistant",
            content: chatMockReply,
          },
        ],
      }));
      setIsThinking(false);
    }, 1200);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const openChat = (threadId?: string) => {
    if (threadId) setActiveThread(threadId);
    setView("chat");
  };

  const newChat = () => {
    const threadId = createMessageId("thread");
    setThreads((prev) => [
      {
        id: threadId,
        title: "New chat",
        preview: "Start a fresh campaign conversation.",
        messages: chatSeedMessages,
      },
      ...prev,
    ]);
    setMessagesByThread((prev) => ({
      ...prev,
      [threadId]: chatSeedMessages,
    }));
    setActiveThread(threadId);
    setView("chat");
    setInput("");
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const activeThreadTitle =
    threads.find((t) => t.id === activeThread)?.title ?? "New chat";

  return (
    <div
      className={`unify-app-shell flex overflow-hidden rounded-2xl border bg-black ${heightClassName} ${className}`}
    >
      {/* Sidebar - solid, no hero bg */}
      <ChatSidebar
        sidebarOpen={sidebarOpen}
        activeThreadId={activeThread}
        threads={threads}
        view={view}
        onNewChat={newChat}
        onSelectThread={openChat}
      />

      {/* Main - hero bg image layer only here */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="unify-main-bg" aria-hidden />

        <header className="relative z-10 flex shrink-0 items-center gap-2 border-b border-white/[0.08] bg-black px-3 py-2.5 sm:px-4 sm:py-3">
          <button
            type="button"
            onClick={() => setSidebarOpen((o) => !o)}
             className="rounded-lg p-2 text-white/50 transition-colors hover:bg-white/10 hover:text-white"
            aria-label={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
          >
            <SidebarSimple weight="fill" size={18} />
          </button>

          <div className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold text-white sm:text-[15px]">
            <UnifyLogo size={20} />
            <span className="truncate">Unify Chat</span>
          </div>

          {view === "chat" && !showEmptyHero && (
            <span className="hidden truncate text-xs text-white/40 sm:block">
              {activeThreadTitle}
            </span>
          )}

          <span className="ml-auto shrink-0 rounded-full border border-white/10 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white/45">
            Preview
          </span>
        </header>

        {/* Chat */}
        {view === "chat" && (
          <div className="relative z-10 flex min-h-0 flex-1 flex-col">
            <ChatConversation
              messages={messages}
              isThinking={isThinking}
              scrollRef={scrollRef}
              suggestedPrompts={chatSuggestedPrompts}
              onSelectPrompt={sendMessage}
            />

            <div className="relative z-10 shrink-0 border-t border-white/[0.08] bg-black px-4 pb-4 pt-3 sm:px-8">
              <ChatComposer
                input={input}
                setInput={setInput}
                onSubmit={handleSubmit}
                onKeyDown={handleKeyDown}
                disabled={!input.trim() || isThinking}
                inputRef={inputRef}
              />
            </div>
          </div>
        )}

        {/* Workspace panels */}
        {view !== "chat" && (
          <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
            <div
              className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8"
              data-lenis-prevent
            >
              {view === "channels" && (
                <>
                  <h2 className="text-xl font-semibold text-white">Channels</h2>
                  <p className="mt-1 text-sm text-white/45">
                    Connect platforms for your marketing agents
                  </p>
                  <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {channels.map((ch) => (
                      <li key={ch.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setChannel(ch.id);
                            setView("accounts");
                          }}
                          className={`unify-panel-card flex w-full flex-col items-start gap-3 rounded-2xl p-5 text-left transition-colors hover:border-white/18 ${
                            channel === ch.id ? "unify-panel-card--active" : ""
                          }`}
                        >
                          <PlatformIcon platform={ch.id} />
                          <div>
                            <p className="font-semibold text-white">{ch.label}</p>
                            <p className="mt-1 text-xs text-white/40">
                              {ch.connected ? "Connected" : "Not connected"}
                            </p>
                          </div>
                          {ch.connected && (
                            <span className="flex items-center gap-1 text-xs text-emerald-400/90">
                              <Circle weight="fill" size={7} />
                              Live
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {view === "accounts" && (
                <>
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h2 className="text-xl font-semibold text-white">
                        Connected accounts
                      </h2>
                      <p className="mt-1 text-sm text-white/45">
                        You + team ·{" "}
                        {channel === "x"
                          ? "X"
                          : channel.charAt(0).toUpperCase() + channel.slice(1)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {channels.map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => setChannel(ch.id)}
                           className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                             channel === ch.id
                               ? "bg-white text-black"
                               : "bg-white/20 text-white/70 hover:bg-white/30 hover:text-white"
                           }`}
                        >
                          {ch.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <ul className="mt-6 space-y-2">
                    {displayAccounts.map((acc) => (
                      <li
                        key={`${acc.platform}-${acc.handle}`}
                        className="unify-panel-card flex items-center gap-4 rounded-xl px-4 py-3.5"
                      >
                         <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10">
                          <PlatformIcon platform={acc.platform} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-white">{acc.handle}</p>
                          <p className="text-xs text-white/40">{acc.owner}</p>
                        </div>
                        <span
                           className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                             acc.status === "connected"
                               ? "bg-emerald-500/15 text-emerald-400"
                               : "bg-white/10 text-white/40"
                           }`}
                        >
                          {acc.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className="mt-4 flex items-center gap-2 rounded-lg border border-dashed border-white/20 px-4 py-2.5 text-sm text-white/50 transition-colors hover:border-white/35 hover:text-white/70"
                  >
                    <Plus weight="bold" size={14} />
                    Add account
                  </button>
                </>
              )}

              {view === "team" && (
                <>
                  <h2 className="text-xl font-semibold text-white">Team members</h2>
                  <p className="mt-1 text-sm text-white/45">
                    FED Engineering · who can run agents and manage connected accounts
                  </p>
                  <ul className="mt-6 space-y-2">
                    {teamMembers.map((member) => (
                      <li
                        key={member.id}
                        className="unify-panel-card flex items-center gap-4 rounded-xl px-4 py-4"
                      >
                         <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-semibold text-white">
                          {memberInitials(member.name)}
                          <span
                            className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#171717] ${
                              member.status === "online"
                                ? "bg-emerald-500"
                                : "bg-white/35"
                            }`}
                            title={member.status === "online" ? "Online" : "Away"}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-white">{member.name}</p>
                          <p className="text-xs text-white/40">{member.role}</p>
                        </div>
                        <span
                           className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                             member.access === "admin"
                               ? "bg-white/12 text-white/70"
                               : "bg-white/10 text-white/45"
                           }`}
                        >
                          {member.access}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className="mt-4 flex items-center gap-2 rounded-lg border border-dashed border-white/20 px-4 py-2.5 text-sm text-white/50 transition-colors hover:border-white/35 hover:text-white/70"
                  >
                    <Plus weight="bold" size={14} />
                    Invite member
                  </button>
                </>
              )}

              {view === "runs" && (
                <>
                  <h2 className="text-xl font-semibold text-white">Active runs</h2>
                  <p className="mt-1 text-sm text-white/45">
                    {agents.find((a) => a.id === agent)?.label ?? "Agent"} · live
                    campaigns
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {agents.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setAgent(a.id)}
                           className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                             agent === a.id
                               ? "bg-white text-black"
                               : "bg-white/20 text-white/70 hover:bg-white/30 hover:text-white"
                           }`}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                  <ul className="mt-6 space-y-2">
                    {agentRuns.map((run) => (
                      <li
                        key={run.name}
                        className="unify-panel-card flex items-center justify-between gap-4 rounded-xl px-4 py-4"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-white">{run.name}</p>
                          <p className="mt-0.5 truncate text-xs text-white/40">
                            {run.detail}
                          </p>
                        </div>
                        <span
                           className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
                             runStatusStyle[run.status] ??
                             "bg-white/10 text-white/55"
                           }`}
                        >
                          {run.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>

            <div className="shrink-0 border-t border-white/[0.08] bg-black px-4 py-3 sm:px-8">
              <button
                type="button"
                onClick={() => setView("chat")}
                className="text-sm font-medium text-white/55 transition-colors hover:text-white"
              >
                ← Back to chat
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
