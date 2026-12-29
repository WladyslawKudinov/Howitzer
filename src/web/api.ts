import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export async function api<T>(method: "GET" | "POST" | "PATCH", url: string, body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${url}`, {
      method,
      headers: body && { "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error("The app is not answering. Is it still running in the terminal?");
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

/**
 * Runs something. If it fails, the reason shows at the foot of the page until the user does the next thing.
 * Work in the background never clears it.
 */
export const Act = createContext<(what: () => Promise<unknown>, background?: boolean) => void>(() => {});
export const useAct = () => useContext(Act);

/** The same, but a second click does nothing until the first is done. */
export function useActOnce() {
  const act = useAct();
  const busy = useRef(false);
  return (what: () => Promise<unknown>) => {
    if (busy.current) return;
    busy.current = true;
    act(() => what().finally(() => (busy.current = false)));
  };
}

export function useLoaded<T>(url: string): [T | null, () => Promise<void>] {
  const act = useAct();
  const [value, setValue] = useState<T | null>(null);
  const reload = useCallback(async () => setValue(await api<T>("GET", url)), [url]);
  useEffect(() => act(reload, true), [act, reload]);
  return [value, reload];
}

/** State that survives a reload. What the user typed is never lost. */
export function useSaved<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const saved = localStorage.getItem(key);
    return saved === null ? initial : JSON.parse(saved);
  });
  const save = (next: T) => {
    setValue(next);
    try {
      if (next === initial) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Too big for the browser to keep. It stays on screen until the page closes.
      localStorage.removeItem(key);
    }
  };
  return [value, save];
}

/** A box whose text gets sent. It empties at once, and gets its text back if sending fails. */
export function useUnsent(key: string) {
  const act = useAct();
  const [text, setText] = useSaved(key, "");
  const now = useRef(text);
  now.current = text;
  const send = (how: (text: string) => Promise<unknown>) =>
    act(async () => {
      setText("");
      try {
        await how(text.trim());
      } catch (error) {
        if (!now.current) setText(text);
        throw error;
      }
    });
  return { text, setText, send };
}
