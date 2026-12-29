import { useCallback, useEffect, useRef, useState } from "react";
import { api, useAct } from "./api.ts";

export interface Runs {
  running: string[];
  problems: Record<string, string>;
  start: (key: string, url: string, body?: object) => Promise<void>;
  stop: (key: string) => Promise<void>;
  /** For when something else may have started this run. It may even be over by now. */
  look: (key: string) => Promise<void>;
}

/** What is running now. Asks the server while anything runs, and tells the page when something ends. */
export function useRuns(onFinished: (key: string) => void): Runs {
  const act = useAct();
  const [state, setState] = useState<Pick<Runs, "running" | "problems">>({ running: [], problems: {} });
  const before = useRef<string[]>([]);
  const starting = useRef(new Set<string>());
  const ended = useRef(onFinished);
  ended.current = onFinished;

  const poll = useCallback(async () => {
    const next = await api<Pick<Runs, "running" | "problems">>("GET", "/runs");
    const gone = before.current.filter((key) => !next.running.includes(key));
    before.current = next.running;
    setState(next);
    for (const key of gone) ended.current(key);
  }, []);

  useEffect(() => act(poll, true), [act, poll]);
  const busy = state.running.length > 0;
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => act(poll, true), 400);
    return () => clearInterval(timer);
  }, [act, busy, poll]);

  return {
    ...state,
    look: async (key) => {
      before.current = [...before.current, key];
      await poll();
    },
    start: async (key, url, body) => {
      if (starting.current.has(key)) return; // the second half of a double click
      starting.current.add(key);
      try {
        await api("POST", url, body);
        before.current = [...before.current, key];
        await poll();
      } finally {
        starting.current.delete(key);
      }
    },
    stop: async (key) => {
      await api("POST", `/runs/${key}/stop`);
      await poll();
    },
  };
}

export function Working({ doing = "Working", onStop }: { doing?: string; onStop: () => void }) {
  return (
    <div className="working">
      <span>{doing}</span>
      <button onClick={onStop}>Stop</button>
    </div>
  );
}
