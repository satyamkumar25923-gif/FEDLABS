"use client";

import { CaretRight } from "@phosphor-icons/react";

type ChatSuggestedPromptsProps = {
  prompts: string[];
  onSelectPrompt: (prompt: string) => void;
};

export function ChatSuggestedPrompts({ prompts, onSelectPrompt }: ChatSuggestedPromptsProps) {
  return (
    <div className="unify-prompt-card mt-8 w-full overflow-hidden rounded-2xl">
      <p className="border-b border-white/[0.08] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-white/40">
        Try asking
      </p>
      <ul className="divide-y divide-white/[0.06]">
        {prompts.map((prompt) => (
          <li key={prompt}>
            <button
              type="button"
              onClick={() => onSelectPrompt(prompt)}
               className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm text-white/70 transition-colors hover:bg-white/10 hover:text-white"
            >
              <span>{prompt}</span>
              <CaretRight
                weight="fill"
                size={14}
                className="shrink-0 text-white/25"
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
