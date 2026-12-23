"use client";

import { useId, useState } from "react";
import { Table, ChartBar } from "@phosphor-icons/react";

export type SeriesMeta = { label: string; color: string };

/**
 * Shared chart chrome: title, legend, and a table view.
 *
 * The table view is an accessibility requirement, not a nice-to-have. A chart
 * encodes values as pixels; a screen-reader user, a colour-blind user reading a
 * pair we could not separate further, and anyone who needs the exact number all
 * need the values themselves. One toggle serves all three.
 *
 * A legend appears for 2+ series and never for 1 - with a single series the
 * title already names it, and a one-item legend is noise.
 */
export function ChartFrame({
  title,
  caption,
  series,
  table,
  children,
  action,
}: {
  title: string;
  caption?: string;
  series?: SeriesMeta[];
  /** Column headers plus rows, used for the accessible table view. */
  table?: { columns: string[]; rows: (string | number)[][] };
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);
  const tableId = useId();

  return (
    <section className="dash-card flex flex-col">
      <header className="mb-4 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[15px] font-semibold text-white">
            {title}
          </h3>
          {caption ? (
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--dash-body)]">
              {caption}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {action}
          {table ? (
            <button
              type="button"
              onClick={() => setShowTable((v) => !v)}
              aria-expanded={showTable}
              aria-controls={tableId}
              className="dash-btn-ghost !px-2 !py-1.5"
              title={showTable ? "Show chart" : "Show data as a table"}
            >
              {showTable ? <ChartBar size={14} /> : <Table size={14} />}
              <span className="sr-only">
                {showTable ? "Show chart" : "Show data as a table"}
              </span>
            </button>
          ) : null}
        </div>
      </header>

      {series && series.length > 1 ? (
        <ul className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {series.map((s) => (
            <li
              key={s.label}
              className="flex items-center gap-1.5 text-[11px] text-[var(--dash-body)]"
            >
              {/* The swatch carries identity; the text stays in a text ink so
                  it never becomes unreadable at small sizes. */}
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full"
                style={{ background: s.color }}
              />
              {s.label}
            </li>
          ))}
        </ul>
      ) : null}

      {showTable && table ? (
        <div id={tableId} className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--dash-border)]">
                {table.columns.map((c) => (
                  <th
                    key={c}
                    scope="col"
                    className="dash-label whitespace-nowrap px-2 py-2 font-semibold"
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, i) => (
                <tr
                  key={i}
                  className="border-b border-[var(--dash-border)]/60 last:border-0"
                >
                  {row.map((cell, j) => (
                    <td
                      key={j}
                      className={`whitespace-nowrap px-2 py-2 ${
                        j === 0
                          ? "text-white"
                          : "tabular-nums text-[var(--dash-body)]"
                      }`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="min-w-0 flex-1">{children}</div>
      )}
    </section>
  );
}
