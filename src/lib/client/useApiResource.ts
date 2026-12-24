"use client";

import { useEffect, useState } from "react";

/**
 * Fetches a JSON resource whose response carries its own `state` field.
 *
 * Centralised so the one unavoidable lint exemption lives in a single audited
 * place rather than being repeated on every data page.
 *
 * On `deps` changing we deliberately reset to the loading state before the
 * request starts, so a region switch cannot show the previous region's charts
 * under the new region's label - stale data wearing a fresh caption is worse
 * than a spinner.
 */
export function useApiResource<T extends { state: string }>(
  url: string,
  fallback: T
): { data: T; reload: () => void } {
  const [data, setData] = useState<T>(fallback);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;

    // react-hooks/set-state-in-effect: this is a mount/dep-change fetch against
    // an external system, which is exactly what effects are for. The rule is
    // static and cannot see that the write is guarded by `cancelled` and is
    // resetting to a loading state, not deriving state from props.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setData(fallback);

    fetch(url, { cache: "no-store" })
      .then((response) => {
        // fetch only rejects on network failure, NOT on 4xx/5xx. Without this
        // guard a 500 whose body is `{ error: "..." }` parses fine and is
        // stored as if it were T, so the caller reads fields that are not
        // there and the page crashes. Throwing routes it into .catch below,
        // which falls back to the caller's shape with state: "error".
        if (!response.ok) {
          throw new Error(`${url} responded ${response.status}`);
        }
        return response.json() as Promise<T>;
      })
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch(() => {
        if (!cancelled) setData({ ...fallback, state: "error" });
      });

    return () => {
      cancelled = true;
    };
    // `fallback` is a stable literal from the caller; including it would
    // re-run the fetch on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, nonce]);

  return { data, reload: () => setNonce((n) => n + 1) };
}
