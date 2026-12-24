"use client";

import {
  CaretDown,
  RedditLogo,
  SidebarSimple,
  XLogo,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { UnifyLogo } from "@/components/brand/UnifyLogo";
import { ChatComposer } from "./ChatComposer";
import { ChatConversation } from "./ChatConversation";
import { ChatSidebar } from "./ChatSidebar";
import {
  chatMockReply,
  chatSeedMessages,
  chatSuggestedPrompts,
  chatThreads,
} from "@/lib/content";
import type { ChatMessage } from "@/types";

type ChatSurface = "unify" | "reddit" | "x";

const chatSurfaces: {
  id: ChatSurface;
  label: string;
  description: string;
  icon?: typeof RedditLogo;
}[] = [
  {
    id: "unify",
    label: "Unify Chat",
    description: "Campaign planning assistant",
  },
  {
    id: "reddit",
    label: "Reddit",
    description: "Connector coming later",
    icon: RedditLogo,
  },
  {
    id: "x",
    label: "X",
    description: "Connector coming later",
    icon: XLogo,
  },
];

function createMessageId(prefix: string) {
  return `${prefix}-${crypto.randomUUID()}`;
}

function createThreadMessages() {
  return Object.fromEntries(
    chatThreads.map((thread) => [thread.id, thread.messages])
  );
}

export function StandaloneChatApp() {
  const [threads, setThreads] = useState(chatThreads);
  const [activeThread, setActiveThread] = useState(chatThreads[0].id);
  const [messagesByThread, setMessagesByThread] =
    useState<Record<string, ChatMessage[]>>(createThreadMessages);
  const [input, setInput] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [surface, setSurface] = useState<ChatSurface>("unify");
  const [surfaceMenuOpen, setSurfaceMenuOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const surfaceMenuRef = useRef<HTMLDivElement>(null);

  const messages = messagesByThread[activeThread] ?? chatSeedMessages;
  const activeThreadTitle =
    threads.find((thread) => thread.id === activeThread)?.title ?? "New chat";
  const activeSurface =
    chatSurfaces.find((item) => item.id === surface) ?? chatSurfaces[0];

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, isThinking]);

  useEffect(() => {
    if (!surfaceMenuOpen) return;

    const closeMenu = (event: MouseEvent) => {
      if (
        surfaceMenuRef.current &&
        !surfaceMenuRef.current.contains(event.target as Node)
      ) {
        setSurfaceMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", closeMenu);
    return () => document.removeEventListener("mousedown", closeMenu);
  }, [surfaceMenuOpen]);

  const sendMessage = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isThinking) return;
    const threadId = activeThread;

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
    }, 900);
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
    setMobileSidebarOpen(false);
    setInput("");
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const handleSelectThread = (threadId: string) => {
    setActiveThread(threadId);
    setMobileSidebarOpen(false);
  };

  const toggleSidebar = () => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setMobileSidebarOpen((open) => !open);
    } else {
      setSidebarOpen((open) => !open);
    }
  };

  return (
    <div className="relative flex h-screen overflow-hidden bg-[#101010] text-white">
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs md:hidden"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <ChatSidebar
        sidebarOpen={sidebarOpen}
        mobileOpen={mobileSidebarOpen}
        activeThreadId={activeThread}
        threads={threads}
        view="chat"
        onNewChat={newChat}
        onSelectThread={handleSelectThread}
      />

      <main className="flex min-w-0 flex-1 flex-col bg-[#181818]">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-white/[0.08] px-3 sm:px-4">
          <button
            type="button"
            onClick={toggleSidebar}
            className="rounded-lg p-2 text-white/50 transition-colors hover:bg-white/[0.08] hover:text-white"
            aria-label="Toggle sidebar"
          >
            <SidebarSimple weight="fill" size={18} />
          </button>

          <div className="relative min-w-0" ref={surfaceMenuRef}>
            <button
              type="button"
              onClick={() => setSurfaceMenuOpen((open) => !open)}
              className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
              aria-expanded={surfaceMenuOpen}
              aria-haspopup="menu"
            >
              {surface === "unify" ? (
                <UnifyLogo size={22} />
              ) : surface === "reddit" ? (
                <RedditLogo weight="fill" size={22} className="text-[#ff4500]" />
              ) : (
                <XLogo weight="fill" size={22} className="text-white" />
              )}
              <span className="truncate">{activeSurface.label}</span>
              <CaretDown
                weight="fill"
                size={14}
                className={`shrink-0 text-white/35 transition-transform ${
                  surfaceMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {surfaceMenuOpen && (
              <div
                role="menu"
                className="absolute left-0 top-full z-30 mt-2 w-64 rounded-2xl border border-white/10 bg-[#242424] p-1.5 shadow-2xl"
              >
                {chatSurfaces.map((item) => {
                  const selected = item.id === surface;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setSurface(item.id);
                        setSurfaceMenuOpen(false);
                      }}
                       className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                         selected
                           ? "bg-white/20 text-white"
                           : "text-white/65 hover:bg-white/10 hover:text-white"
                       }`}
                    >
                       <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10">
                        {item.id === "unify" ? (
                          <UnifyLogo size={19} />
                        ) : item.icon ? (
                          (() => {
                            const Icon = item.icon;
                            return (
                              <Icon
                                weight="fill"
                                size={18}
                                className={
                                  item.id === "reddit"
                                    ? "text-[#ff4500]"
                                    : "text-white"
                                }
                              />
                            );
                          })()
                        ) : null}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">
                          {item.label}
                        </span>
                        <span className="block truncate text-xs text-white/35">
                          {item.description}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="min-w-0">
            <span className="hidden truncate text-xs text-white/35 sm:block">
              {activeThreadTitle}
            </span>
          </div>
        </header>

        <section className="flex min-h-0 flex-1 flex-col">
          <ChatConversation
            messages={messages}
            isThinking={isThinking}
            scrollRef={scrollRef}
            suggestedPrompts={chatSuggestedPrompts}
            onSelectPrompt={sendMessage}
          />

          <div className="shrink-0 bg-[#181818] px-4 pb-5 pt-3 sm:px-8">
            <ChatComposer
              input={input}
              setInput={setInput}
              onSubmit={(event) => {
                event.preventDefault();
                sendMessage(input);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  sendMessage(input);
                }
              }}
              disabled={!input.trim() || isThinking}
              inputRef={inputRef}
            />
          </div>
        </section>
      </main>
    </div>
  );
}
