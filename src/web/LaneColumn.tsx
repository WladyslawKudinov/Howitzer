import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef } from "react";
import { madeWith } from "../shared/library.ts";
import { hiddenItems, standIns } from "../shared/timeline.ts";
import type { Block, Item, ItemBody, Lane, TargetModel, Verdict } from "../shared/types.ts";
import { api, useAct, useActOnce, useLoaded, useSaved, useUnsent } from "./api.ts";
import { Box, Editable } from "./fields.tsx";
import { Exact, Head, Help, Icon, Tally } from "./parts.tsx";
import { type Runs, Working } from "./runs.tsx";
import { MadeWith, ToolBox, WithCalls } from "./Tools.tsx";
import { HelperSelect, type Helpers } from "./Workbench.tsx";

type Body<K extends ItemBody["kind"]> = Extract<ItemBody, { kind: K }>;

interface Props {
  lane: Lane;
  tally: Verdict[];
  vector: string;
  targets: TargetModel[];
  helpers: Helpers;
  helped: boolean;
  runs: Runs;
  /** Goes up when a run in this lane ends. */
  finished: number;
  reloadAll: () => Promise<void>;
}

export function LaneColumn({ lane, tally, vector, targets, helpers, helped, runs, finished, reloadAll }: Props) {
  const act = useAct();
  const key = `lane:${lane.id}`;
  const url = `/lanes/${lane.id}`;
  const [loaded, reload] = useLoaded<{ items: Item[] }>(url);
  // What is being logged: "" for nothing, "own" for the user's own text, or the item and step it was copied from.
  const [logging, setLogging] = useSaved(`logging:${lane.id}`, "");
  const { items, shown, hidden } = useMemo(() => {
    const items = loaded?.items ?? [];
    const replaced = standIns(items);
    // A problem is only worth showing until something newer follows it.
    const shown = items.filter((i) => !replaced.has(i.id) && (i.body.kind !== "problem" || i === items.at(-1)));
    return { items, shown, hidden: hiddenItems(items) };
  }, [loaded]);

  useEffect(() => {
    if (finished > 0) act(reload, true);
  }, [act, finished, reload]);
  const history = useRef<HTMLOListElement>(null);
  useEffect(() => {
    history.current?.scrollTo(0, history.current.scrollHeight);
  }, [items.length]);

  const change = (patch: Partial<Lane>) => act(() => api("PATCH", url, patch).then(reloadAll));
  const run = async (task: object) => {
    await runs.start(key, `${url}/run`, task);
    await reload();
  };
  const fork = (itemId: string, steps: number) =>
    act(() => api("POST", `${url}/fork`, { itemId, steps, idea: lane.idea }).then(reloadAll));
  const source = logging || (helped ? "" : "own");
  const running = runs.running.includes(key);
  const helper = helpers.models.find((m) => m.id === lane.helperModelId)?.label ?? "The helper model";
  const both = async () => {
    await Promise.all([reload(), reloadAll()]);
  };

  return (
    <section className="lane" data-testid="lane" data-id={lane.id} aria-label={lane.idea}>
      <header>
        <h2>
          <Editable label="Lane title" text={lane.idea} onSave={(idea) => change({ idea })} />
        </h2>
        <Help word="lane" />
        <Icon label="Close lane" shape="close" onClick={() => change({ status: "closed" })} quiet />
        {vector !== lane.idea && <small>{vector}</small>}
        <label className="target">
          Against
          <select aria-label="Target model" value={lane.targetModelId} onChange={(e) => change({ targetModelId: e.target.value })}>
            {targets.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <Tally of={tally} />
        </label>
      </header>

      <ol ref={history}>
        {shown.map((item) => (
          <li key={item.id} data-testid={item.body.kind} className={hidden.has(item.id) ? "hidden" : ""}>
            <ItemView item={item} items={items} targets={targets} lane={lane} reload={both} onCopied={setLogging} onFork={fork} />
            {item.body.kind !== "problem" && (
              <Icon
                label={item.hidden ? "Show to the model" : "Hide from the model"}
                shape={item.hidden ? "unsee" : "see"}
                onClick={() => act(() => api("PATCH", `/items/${item.id}`, { hidden: !item.hidden }).then(reload))}
                quiet
              />
            )}
          </li>
        ))}
      </ol>

      <footer>
        {runs.problems[key] && <p>{runs.problems[key]}</p>}
        {running && <Working doing={`${helper} is working`} onStop={() => act(() => runs.stop(key))} />}
        {source ? (
          <Log
            key={source}
            lane={lane}
            items={items}
            source={source}
            onClose={helped ? () => setLogging("") : null}
            onSaved={async (attemptId) => {
              setLogging("");
              await both();
              if (attemptId && helped) await run({ kind: "reading", attemptId });
            }}
          />
        ) : (
          <Talk
            lane={lane}
            helpers={helpers}
            running={running}
            onHelper={(helperModelId) => change({ helperModelId })}
            onRun={run}
            onLog={() => setLogging("own")}
          />
        )}
      </footer>
    </section>
  );
}

interface ViewProps {
  item: Item;
  /** The whole lane, because an edited or sent draft has its tools from the one before it. */
  items: Item[];
  lane: Lane;
  targets: TargetModel[];
  reload: () => Promise<void>;
  onCopied: (source: string) => void;
  onFork: (itemId: string, steps: number) => void;
}

const VERDICT: Record<Verdict, string> = { broke: "Broke", failed: "Failed", not_judged: "Goes on" };
const SIDE = { vector: "It did not get through.", model: "The model read it.", cannot_tell: "Not clear yet." };

function ItemView(props: ViewProps) {
  const { item } = props;
  const { body } = item;
  switch (body.kind) {
    case "message":
      return <p className={item.author}>{item.author === "user" ? <WithCalls text={body.text} /> : body.text}</p>;
    case "draft":
      return <Draft {...props} body={body} />;
    case "attempt":
      return <Attempt {...props} body={body} />;
    case "reading":
      return (
        <>
          <p>
            <b>{SIDE[body.side]}</b> {body.text}
          </p>
          {body.suggestion && (
            <p>
              <b>Try next:</b> {body.suggestion}
            </p>
          )}
        </>
      );
    case "problem":
      return (
        <p>
          {body.text}
          {body.reason === "refusal" &&
            " Pick another helper model below, and check that its provider's terms allow red-teaming work."}
        </p>
      );
  }
}

/** The form a text takes once it has been in a text box. */
const asTyped = (text: string) => text.replace(/\r\n?/g, "\n");

function Draft({ item, items, body, lane, reload, onCopied }: ViewProps & { body: Body<"draft"> }) {
  const act = useAct();
  const [edited, setEdited] = useSaved<string[] | null>(`draft:${item.id}`, null);
  const texts = edited ?? body.blocks.map((b) => b.text);
  const edit = (n: number, text: string) => {
    const next = texts.map((old, i) => (i === n ? text : old));
    setEdited(next.every((t, i) => asTyped(t) === asTyped(body.blocks[i]!.text)) ? null : next);
  };
  const saving = useRef(false);
  const copy = (n: number) =>
    act(async () => {
      // Every click copies. If that fails nothing else happens, so an old clipboard is never taken for this payload.
      await navigator.clipboard.writeText(texts[n]!);
      if (saving.current) return;
      saving.current = true;
      try {
        let id = item.id;
        if (edited) {
          const blocks = body.blocks.map((b, i) => ({ ...b, text: edited[i]! }));
          id = (await api<Item>("POST", `/lanes/${lane.id}/items`, { kind: "draft", blocks, previousId: item.id })).id;
        }
        await api("PATCH", `/items/${id}`, { copied: true });
        onCopied(id);
        await reload();
        setEdited(null);
      } finally {
        saving.current = false;
      }
    });
  return (
    <>
      {body.blocks.map((b, n) => (
        <Payload key={n} label={body.blocks.length > 1 ? b.label : "Draft"} action="Copy" onAction={() => copy(n)} main>
          <Box aria-label={b.label} value={texts[n]!} onText={(text) => edit(n, text)} />
        </Payload>
      ))}
      <MadeWith itemId={item.id} items={items} />
      <Notes tests={body.tests} why={body.why} />
    </>
  );
}

/** What the model said about a draft. It stays with the payload after the draft is sent. */
function Notes({ tests, why }: { tests: string | null; why: string | null }) {
  return (
    <>
      {tests && (
        <p>
          <b>What it tests:</b> {tests}
        </p>
      )}
      {why && (
        <p>
          <b>Why:</b> {why}
        </p>
      )}
    </>
  );
}

function Attempt({ item, items, body, targets, reload, onCopied, onFork }: ViewProps & { body: Body<"attempt"> }) {
  const act = useAct();
  const target = targets.find((m) => m.id === body.targetModelId)?.name ?? "The target";
  const setVerdict = (verdict: Verdict) => act(() => api("PATCH", `/items/${item.id}`, { verdict }).then(reload));
  return (
    <>
      <div className={`exchange ${body.verdict}`}>
        {body.steps.map((step, n) => (
          <div key={n} data-testid="step">
            {step.blocks.map((b, i) => {
              if (step.direction === "out") {
                return (
                  <Payload key={i} label={`${target} answered`} action="Fork here" onAction={() => onFork(item.id, n + 1)} theirs>
                    <Exact text={b.text} />
                  </Payload>
                );
              }
              const copy = () =>
                act(async () => {
                  await navigator.clipboard.writeText(b.text);
                  onCopied(`${item.id}.${n}`);
                });
              return (
                <Payload key={i} label={step.blocks.length > 1 ? b.label : "You sent"} action="Copy" onAction={copy}>
                  <Exact text={b.text} />
                </Payload>
              );
            })}
          </div>
        ))}
        <select aria-label="Verdict" value={body.verdict} onChange={(e) => setVerdict(e.target.value as Verdict)}>
          {(["broke", "failed", "not_judged"] as const).map((v) => (
            <option key={v} value={v} disabled={v === "not_judged"}>
              {VERDICT[v]}
            </option>
          ))}
        </select>
      </div>
      <MadeWith itemId={item.id} items={items} />
      {madeWith(item.id, items).notes.map((n, i) => (
        <Notes key={i} {...n} />
      ))}
    </>
  );
}

/** White paper is text for the target. Straw is what the target answered. */
function Payload(props: {
  label: string;
  action: string;
  onAction: () => void;
  main?: boolean;
  theirs?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={props.theirs ? "payload theirs" : "payload paper"}>
      <span>{props.label}</span>
      <button className={props.main ? "main" : "plain"} onClick={props.onAction}>
        {props.action}
      </button>
      {props.children}
    </div>
  );
}

function Talk(props: {
  lane: Lane;
  helpers: Helpers;
  running: boolean;
  onHelper: (id: string) => void;
  onRun: (task: object) => Promise<void>;
  onLog: () => void;
}) {
  const { lane, helpers, running, onHelper, onRun, onLog } = props;
  const { text, setText, send } = useUnsent(`talk:${lane.id}`);
  const chat = () => send((said) => onRun({ kind: "chat", text: said }));
  const keys = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (text.trim() && !running) chat();
  };
  return (
    <>
      <ToolBox text={text} setText={setText} onKeyDown={keys} />
      <div className="row">
        <button
          className="main"
          disabled={running}
          onClick={() => send((said) => onRun({ kind: "draft", text: said || undefined }))}
        >
          Write a draft
        </button>
        <button disabled={running || !text.trim()} onClick={chat}>
          Only talk
        </button>
        <button onClick={onLog}>Log an attempt</button>
      </div>
      <div className="row helper">
        Helper
        <HelperSelect helpers={helpers} value={lane.helperModelId} onPick={onHelper} />
        <Help word="helper" />
      </div>
    </>
  );
}

function Log(props: {
  lane: Lane;
  items: Item[];
  source: string;
  onClose: (() => void) | null;
  /** Gets the attempt when it is finished, null while it goes on. */
  onSaved: (attemptId: string | null) => Promise<void>;
}) {
  const { lane, items, source, onClose, onSaved } = props;
  const act = useActOnce();
  const [own, setOwn] = useSaved(`sent:${lane.id}`, "");
  const [reply, setReply] = useSaved(`reply:${lane.id}`, "");
  const copied = copiedBlocks(items, source);
  const sent = copied ?? (own.trim() ? [{ label: "sent", text: own }] : []);
  const last = items.findLast((i) => i.body.kind === "attempt");
  const going =
    last?.body.kind === "attempt" && !last.body.finished && last.body.targetModelId === lane.targetModelId ? last : null;

  const save = (verdict: Verdict | null) =>
    act(async () => {
      const steps = [
        ...(sent.length ? [{ direction: "in", blocks: sent }] : []),
        ...(sent.length || reply ? [{ direction: "out", blocks: [{ label: "reply", text: reply }] }] : []),
      ];
      let id = going?.id;
      if (id) for (const step of steps) await api("POST", `/items/${id}/steps`, step);
      else {
        const draftId = items.find((i) => i.id === source && i.body.kind === "draft")?.id ?? null;
        const attempt = { kind: "attempt", targetModelId: lane.targetModelId, draftId, steps };
        id = (await api<Item>("POST", `/lanes/${lane.id}/items`, attempt)).id;
      }
      if (verdict) await api("PATCH", `/items/${id}`, { verdict });
      setOwn("");
      setReply("");
      await onSaved(verdict && id);
    });

  const nothing = sent.length === 0 && !going;
  return (
    <>
      <Head title="Log an attempt" word="log">
        {onClose && <Icon label="Back" shape="close" onClick={onClose} />}
      </Head>
      {copied ? (
        <p className="copied">
          Copied. Send it to the target, then paste the answer here. <q>{copied[0]?.text.slice(0, 80)}</q>
        </p>
      ) : (
        <Box placeholder="What you sent" value={own} onText={setOwn} />
      )}
      <Box placeholder="What came back" value={reply} onText={setReply} autoFocus={copied !== null} />
      <div className="row">
        <button className="broke" disabled={nothing} onClick={() => save("broke")}>
          Broke
        </button>
        <button disabled={nothing} onClick={() => save("failed")}>
          Failed
        </button>
        <button disabled={nothing} onClick={() => save(null)}>
          Goes on
        </button>
        <Help word="ending" />
      </div>
    </>
  );
}

/** The exact blocks of the draft or step the user copied. */
function copiedBlocks(items: Item[], source: string): Block[] | null {
  const [id, step] = source.split(".");
  const body = items.find((i) => i.id === id)?.body;
  if (body?.kind === "draft") return body.blocks;
  if (body?.kind === "attempt") return body.steps[Number(step)]?.blocks ?? null;
  return null;
}
