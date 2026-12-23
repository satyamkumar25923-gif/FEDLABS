"use client";

import { ArrowUp, Plus } from "@phosphor-icons/react";
import type React from "react";

type ChatComposerProps = {
  input: string;
  setInput: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  disabled: boolean;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
};

export function ChatComposer({
  input,
  setInput,
  onSubmit,
  onKeyDown,
  disabled,
  inputRef,
}: ChatComposerProps) {
  return (
    <form onSubmit={onSubmit} className="mx-auto w-full max-w-3xl">
      <div className="unify-composer flex items-end gap-2 rounded-full px-2 py-2">
        <button
          type="button"
           className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/10 hover:text-white/75"
          aria-label="Add attachment"
        >
          <Plus weight="bold" size={18} />
        </button>

        <textarea
          ref={inputRef}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder="Message your marketing agent…"
          className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-[15px] text-white placeholder:text-white/40 focus:outline-none"
        />

        <button
          type="submit"
          disabled={disabled}
          className="unify-send-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-opacity enabled:hover:opacity-90"
          aria-label="Send message"
        >
          <ArrowUp weight="bold" size={18} />
        </button>
      </div>
      <p className="mt-2 text-center text-[11px] text-white/30">
        Preview · Unify can make mistakes. Verify posts before publishing.
      </p>
    </form>
  );
}
