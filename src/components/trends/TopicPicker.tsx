"use client";

import { useState } from "react";
import { MagnifyingGlass, X } from "@phosphor-icons/react";

/**
 * Chooses WHAT to analyse, not just where.
 *
 * The national trending board is dominated by music and mass-market
 * entertainment, which tells a founder audience nothing. Topic mode asks
 * YouTube a targeted question instead.
 *
 * The quota cost is shown rather than hidden: a topic search costs ~101 of
 * the 10,000 daily units against 2 for the board, so a user flipping topics
 * carelessly would exhaust the day. Being honest about it is also the
 * clearest way to explain why results are cached.
 */
const PRESETS = [
  "startup founder advice",
  "SaaS growth marketing",
  "AI tools for business",
  "fundraising pitch deck",
  "personal branding founders",
  "student entrepreneurship",
];

export function TopicPicker({
  topic,
  onChange,
}: {
  topic: string;
  onChange: (topic: string) => void;
}) {
  const [input, setInput] = useState(topic);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    onChange(input.trim());
  };

  return (
    <div className="dash-card">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-white">
            What should we analyse?
          </h2>
          <p className="mt-0.5 text-[11px] text-[var(--dash-label)]">
            The trending board shows mass-market attention. Pick a topic to ask
            about your domain instead.
          </p>
        </div>
        {topic ? (
          <button
            type="button"
            onClick={() => {
              setInput("");
              onChange("");
            }}
            className="dash-btn-ghost !py-1.5 !text-xs"
          >
            <X size={12} />
            Back to trending board
          </button>
        ) : null}
      </div>

      <form onSubmit={submit} className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1">
          <MagnifyingGlass
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/30"
          />
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. SaaS pricing strategy"
            maxLength={120}
            className="w-full rounded-lg border border-[var(--dash-border-strong)] bg-[var(--dash-tile)] py-2 pl-8 pr-3 text-sm text-white outline-none transition-colors placeholder:text-white/25 focus:border-white/30"
          />
        </div>
        <button type="submit" className="dash-btn-primary !py-2 !text-xs">
          Analyse topic
        </button>
      </form>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => {
              setInput(preset);
              onChange(preset);
            }}
            className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
              topic === preset
                ? "border-white/30 bg-white/[0.09] text-white"
                : "border-white/[0.09] bg-white/[0.02] text-white/55 hover:border-white/20 hover:text-white"
            }`}
          >
            {preset}
          </button>
        ))}
      </div>
    </div>
  );
}
