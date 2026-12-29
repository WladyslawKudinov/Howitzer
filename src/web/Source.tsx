import { useState } from "react";
import type { Challenge } from "../shared/types.ts";
import { api, useAct, useSaved, useUnsent } from "./api.ts";
import { Box } from "./fields.tsx";
import { Head, Help } from "./parts.tsx";
import { type Runs, Working } from "./runs.tsx";

/** One box for a link or a name. Enter sends a single line. */
export function PasteBox(props: { name: string; placeholder: string; button: string; onPaste: (text: string) => Promise<unknown> }) {
  const { text, setText, send } = useUnsent(props.name);
  const ready = text.trim() !== "";
  return (
    <form
      className="paste"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) send(props.onPaste);
      }}
    >
      <Box
        placeholder={props.placeholder}
        value={text}
        onText={setText}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey || text.trim().includes("\n")) return;
          e.preventDefault();
          e.currentTarget.form?.requestSubmit();
        }}
      />
      <button className="main" disabled={!ready}>
        {props.button}
      </button>
    </form>
  );
}

/** The one way in: an agent opens the challenge and writes a sheet for each scenario. */
export function Source({ challenge, runs, onTaken }: { challenge: Challenge; runs: Runs; onTaken: () => Promise<unknown> }) {
  const { id, link } = challenge;
  const act = useAct();
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useSaved(`note:${id}`, "");
  const [model, setModel] = useSaved("agent-model", "");
  const key = `agent:${id}`;
  const working = runs.running.includes(key);
  const problem = runs.problems[key];

  const copy = async () => {
    const { prompt } = await api<{ prompt: string }>("GET", `/challenges/${id}/prompt`);
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
  };

  return (
    <>
      <Head title="Reading" word="reading" />
      {working && <Working doing="An agent is reading the page in your Chrome" onStop={() => act(() => runs.stop(key))} />}
      {problem && !working && <p>{problem}</p>}
      {!link && <p>There is no link to read here. Add your scenarios on the right, or paste below what an agent wrote about them.</p>}
      {link && !working && (
        <>
          <div className="row">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything to add, such as only wave 2" />
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model, if not the usual one" size={24} />
          </div>
          <div className="row">
            <button className="main" onClick={() => act(() => runs.start(key, `/challenges/${id}/agent`, { note, model }))}>
              Read it with an agent
            </button>
            <button className="plain" onClick={() => act(copy)}>
              {copied ? "Prompt copied" : "Copy the prompt instead"}
            </button>
            <Help word="reading" />
          </div>
        </>
      )}
      <PasteBox
        name={`sheets:${id}`}
        placeholder="Paste what the agent wrote"
        button="Take the sheets"
        onPaste={async (text) => {
          await api("POST", `/challenges/${id}/sheets`, { text });
          setCopied(false);
          await onTaken();
        }}
      />
    </>
  );
}
