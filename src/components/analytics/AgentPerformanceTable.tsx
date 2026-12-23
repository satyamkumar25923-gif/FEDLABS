"use client";

import { Robot } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import type { AiAgentMetrics } from "@/types/analytics";

type AgentSortKey =
  | "conversionSignals"
  | "efficiencyScore"
  | "engagementGenerated"
  | "repliesGenerated";

interface AgentPerformanceTableProps {
  agents: AiAgentMetrics[];
}

export function AgentPerformanceTable({ agents }: AgentPerformanceTableProps) {
  const [sortBy, setSortBy] = useState<AgentSortKey>("efficiencyScore");

  const sorted = useMemo(() => {
    return [...agents].sort((a, b) => b[sortBy] - a[sortBy]);
  }, [agents, sortBy]);

  return (
    <section className="unify-panel-card rounded-xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            AI Agent Performance
          </h2>
          <p className="text-xs text-white/50">
            Evaluate agent productivity, reply volume, and conversion efficiency
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-white/45">Sort by:</span>
          <select
            aria-label="Sort AI agents by"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as AgentSortKey)}
            className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-white focus:border-[#ff8a00] focus:outline-none"
          >
            <option value="efficiencyScore" className="bg-[#0f1115]">
              Efficiency Score
            </option>
            <option value="conversionSignals" className="bg-[#0f1115]">
              Conversions
            </option>
            <option value="engagementGenerated" className="bg-[#0f1115]">
              Engagement
            </option>
            <option value="repliesGenerated" className="bg-[#0f1115]">
              Replies
            </option>
          </select>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[620px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-white/40">
              <th className="py-2.5 pr-4">Agent</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
              <th className="py-2.5 px-3 text-right">Replies</th>
              <th className="py-2.5 px-3 text-right">Engagement</th>
              <th className="py-2.5 px-3 text-right">Conversions</th>
              <th className="py-2.5 pl-3 text-right">Efficiency</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {sorted.map((agent) => (
              <tr
                key={agent.agentId}
                className="transition-colors hover:bg-white/[0.03]"
              >
                <td className="py-3 pr-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[#ffae43]">
                      <Robot weight="fill" size={16} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate font-medium text-white">
                          {agent.name}
                        </p>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                            agent.status === "active"
                              ? "bg-emerald-500/15 text-emerald-400"
                              : "bg-white/10 text-white/50"
                          }`}
                        >
                          {agent.status}
                        </span>
                      </div>
                      <p className="truncate text-xs text-white/45">
                        {agent.role}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="py-3 px-3 text-right text-white/80">
                  {agent.actionsCount.toLocaleString("en-US")}
                </td>
                <td className="py-3 px-3 text-right text-white/80">
                  {agent.repliesGenerated.toLocaleString("en-US")}
                </td>
                <td className="py-3 px-3 text-right text-white/85">
                  {agent.engagementGenerated.toLocaleString("en-US")}
                </td>
                <td className="py-3 px-3 text-right font-semibold text-[#ffae43]">
                  {agent.conversionSignals}
                </td>
                <td className="py-3 pl-3 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#ffae43] to-[#ff6200]"
                        style={{ width: `${agent.efficiencyScore}%` }}
                      />
                    </div>
                    <span className="w-7 text-right text-xs font-semibold text-white">
                      {agent.efficiencyScore}
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
