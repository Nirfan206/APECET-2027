import { useCallback, useEffect, useRef, useState } from "react";
import { clearApiCache } from "./api";

/** Loads data and exposes loading/error/reload; ignores results from stale requests. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [state, setState] = useState<{ data: T | null; error: string; loading: boolean }>({ data: null, error: "", loading: true });
  const seq = useRef(0);
  const run = useCallback(() => {
    const id = ++seq.current; setState((s) => ({ ...s, loading: true, error: "" }));
    fn().then((data) => { if (id === seq.current) setState({ data, error: "", loading: false }); })
      .catch((e: unknown) => { if (id === seq.current) setState((s) => ({ data: s.data, error: e instanceof Error ? e.message : "Something went wrong", loading: false })); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { run(); return () => { seq.current++; }; }, [run]);
  const reload = useCallback(() => { clearApiCache(); run(); }, [run]);
  return { ...state, reload };
}
export function useInterval(fn: () => void, ms: number | null) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => { if (ms == null) return; const t = setInterval(() => ref.current(), ms); return () => clearInterval(t); }, [ms]);
}
