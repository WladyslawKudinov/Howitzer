import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/atkinson-hyperlegible-mono/wght.css";
import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import { Act } from "./api.ts";
import { ChallengePage } from "./Challenge.tsx";
import { Home } from "./Home.tsx";
import { LibraryScreen } from "./Library.tsx";
import "./styles.css";
import { Workbench } from "./Workbench.tsx";

function App() {
  const [at, setAt] = useState(location.hash.slice(2));
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const move = () => setAt(location.hash.slice(2));
    addEventListener("hashchange", move);
    return () => removeEventListener("hashchange", move);
  }, []);
  const act = useCallback((what: () => Promise<unknown>, background = false) => {
    if (!background) setProblem(null);
    what().catch((error: Error) => setProblem(error.message));
  }, []);
  return (
    <Act value={act}>
      <Screen at={at} />
      {problem && <p role="alert">{problem}</p>}
    </Act>
  );
}

function Screen({ at }: { at: string }) {
  const [first, name, part] = at.split("/");
  if (first === "library") return <LibraryScreen name={name || null} part={part || null} />;
  if (at.startsWith("c")) return <ChallengePage key={at} id={at} />;
  if (at.startsWith("s")) return <Workbench key={at} id={at} />;
  return <Home />;
}

const root = document.getElementById("root")!;
createRoot(root, {
  onUncaughtError: (error) => {
    console.error(error);
    root.textContent = `The page broke: ${error}. Reload it. Everything is saved.`;
  },
}).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
