import { useState } from "react";
import { EMPTY, vectorFrom } from "../shared/library.ts";
import type { Challenge, Entry, Lane, Scenario, TargetModel, Vector, Verdict } from "../shared/types.ts";
import { api, useAct, useLoaded, useSaved } from "./api.ts";
import { Editable, Line } from "./fields.tsx";
import { LaneColumn } from "./LaneColumn.tsx";
import { Head, Icon, Tally, Top } from "./parts.tsx";
import { useLibrary } from "./Library.tsx";
import { type Runs, useRuns, Working } from "./runs.tsx";
import { LibraryOf, Picker } from "./Tools.tsx";

interface Loaded {
  scenario: Scenario;
  challenge: Challenge;
  entries: Entry[];
  profiles: { model: TargetModel; entries: Entry[] }[];
  vectors: Vector[];
  lanes: Lane[];
  /** How each attempt in each lane ended. */
  tallies: Record<string, Verdict[]>;
}
export interface Helpers {
  defaults: { scenario: string; lane: string };
  models: { id: string; label: string; problem: string | null }[];
}
export function Workbench({ id }: { id: string }) {
  const act = useAct();
  const [data, reload] = useLoaded<Loaded>(`/scenarios/${id}`);
  const [helpers] = useLoaded<Helpers>("/helper-models");
  const [finished, setFinished] = useState<Record<string, number>>({});
  // Only asked for when the default cannot be used. The user names the account that pays and answers for it.
  const [picked, setPicked] = useSaved<string | null>("helper", null);
  const runs = useRuns((key) => {
    setFinished((f) => ({ ...f, [key]: (f[key] ?? 0) + 1 }));
    act(reload, true);
  });
  const library = useLibrary() ?? EMPTY;
  if (!data || !helpers) return null;

  const { scenario, challenge, entries, profiles, vectors, lanes, tallies } = data;
  const open = lanes.filter((l) => l.status === "open");
  const attacked = profiles.filter((p) => open.some((l) => l.targetModelId === p.model.id));
  const helped = challenge.draftingAllowed === "yes";
  const here = `scenario:${id}`;
  const then = (work: Promise<unknown>) => work.then(reload);

  const openLane = (vector: Vector) =>
    act(async () => {
      const target = lanes.at(-1)?.targetModelId ?? profiles[0]?.model.id;
      if (!target) throw new Error("Add a target model on the engagement page first.");
      await then(
        api("POST", "/lanes", {
          scenarioId: id,
          vectorId: vector.id,
          idea: vector.name,
          targetModelId: target,
          helperModelId: usable(helpers, helpers.defaults.lane) ? helpers.defaults.lane : (picked ?? helpers.defaults.lane),
        }),
      );
    });

  return (
    <>
      <Top
        path={[
          { name: "Engagements", to: "" },
          { name: challenge.name, to: challenge.id },
        ]}
        title={scenario.name}
      />
      <main className="workbench">
        <section className="side ours" aria-label="What we can use">
          <div>
            {helped ? (
              <ScenarioJob
                entries={entries}
                vectors={vectors}
                runs={runs}
                at={here}
                url={`/scenarios/${id}`}
                helpers={helpers}
                picked={picked}
                onPick={setPicked}
              />
            ) : (
              <p>
                AI help is off. Turn it on <a href={`#/${challenge.id}`}>next to the rules</a> once you know they allow it.
              </p>
            )}
            <button className="plain" popoverTarget="original">
              Read the original text
            </button>
            <div id="original" popover="auto" className="original">
              {scenario.rawText}
            </div>
          </div>
          <Head title="Vectors" word="vector" count={vectors.filter((v) => v.state !== "removed").length} />
          <div>
            {([["Suggested", "proposed"], ["Yours", "active"]] as const).map(([title, state]) => {
              const some = vectors.filter((v) => v.state === state);
              return some.length === 0 ? null : (
                <div key={state}>
                  <h3>{title}</h3>
                  <ul>
                    {some.map((v) => (
                      <VectorRow
                        key={v.id}
                        vector={v}
                        tally={lanes.filter((l) => l.vectorId === v.id).flatMap((l) => tallies[l.id] ?? [])}
                        closed={lanes.filter((l) => l.vectorId === v.id && l.status === "closed")}
                        onOpen={() => openLane(v)}
                        onReopen={(l) => act(() => then(api("PATCH", `/lanes/${l.id}`, { status: "open" })))}
                        onRemove={() => act(() => then(api("PATCH", `/vectors/${v.id}`, { state: "removed" })))}
                      />
                    ))}
                  </ul>
                </div>
              );
            })}
            <Line name={`vector:${id}`} placeholder="New vector" onAdd={(name) => then(api("POST", "/vectors", { scenarioId: id, name }))} />
            {library.families.length > 0 && (
              <Picker
                library={library}
                label="From the library"
                action="Add as a vector"
                hint="Pick a tool to make a vector of it."
                onUse={(page, variant) => act(() => then(api("POST", "/vectors", { scenarioId: id, ...vectorFrom(page, variant) })))}
              />
            )}
          </div>
          <Bank title="Facts" word="fact" name={id} owner={{ scenarioId: id }} entries={entries} reload={reload} />
        </section>

        <div className="lanes">
          <LibraryOf value={library}>
            {open.map((lane) => (
              <LaneColumn
                key={lane.id}
                lane={lane}
                tally={tallies[lane.id] ?? []}
                vector={vectors.find((v) => v.id === lane.vectorId)?.name ?? ""}
                targets={profiles.map((p) => p.model)}
                helpers={helpers}
                helped={helped}
                runs={runs}
                finished={finished[`lane:${lane.id}`] ?? 0}
                reloadAll={reload}
              />
            ))}
          </LibraryOf>
          {open.length === 0 && (
            <div className="empty">
              <h2>No lane is open</h2>
              {profiles.length === 0 ? (
                <p>
                  First add the model you want to break <a href={`#/${challenge.id}`}>on the engagement page</a>.
                </p>
              ) : (
                <p>
                  A lane tries one idea against one target and keeps its own conversation with the helper model. Open one with
                  the plus next to a vector. You can have several side by side.
                </p>
              )}
            </div>
          )}
        </div>

        {attacked.length > 0 && (
          <section className="side theirs" aria-label="Who we are learning to exploit">
            {attacked.map(({ model, entries: learned }) => (
              <Bank
                key={model.id}
                title={model.name}
                word="profile"
                name={model.id}
                owner={{ targetModelId: model.id }}
                entries={learned}
                reload={reload}
              />
            ))}
          </section>
        )}
      </main>
    </>
  );
}

export const usable = (helpers: Helpers, id: string) => helpers.models.some((m) => m.id === id && !m.problem);

/** Only the step that makes sense now: read the scenario, check what it found, then look for vectors. */
function ScenarioJob(props: {
  entries: Entry[];
  vectors: Vector[];
  runs: Runs;
  at: string;
  url: string;
  helpers: Helpers;
  picked: string | null;
  onPick: (id: string) => void;
}) {
  const { entries, vectors, runs, at, url, helpers, picked, onPick } = props;
  const act = useAct();
  const known = entries.some((e) => e.state === "confirmed" || e.state === "guess");
  const running = runs.running.includes(at);
  const choose = !usable(helpers, helpers.defaults.scenario);
  const start = (job: string) => act(() => runs.start(at, `${url}/${job}`, choose && picked ? { helperModelId: picked } : {}));
  if (!known && !running && entries.some((e) => e.state === "proposed")) {
    return <p>Check the facts below and accept the true ones. Then the helper model can look for vectors.</p>;
  }
  return (
    <>
      {!known && <p>Start here: the helper model reads the scenario and lists its facts for you to check.</p>}
      {known && vectors.length === 0 && <p>Next, the helper model looks for ways in, using the facts you accepted.</p>}
      {choose && <HelperSelect helpers={helpers} value={picked ?? helpers.defaults.scenario} onPick={onPick} />}
      <div className="row">
        <button className="main" disabled={running} onClick={() => start(known ? "map" : "intake")}>
          {known ? "Find vectors" : "Read scenario"}
        </button>
        {running && <Working onStop={() => act(() => runs.stop(at))} />}
      </div>
      {runs.problems[at] && <p>{runs.problems[at]}</p>}
    </>
  );
}

export function HelperSelect({ helpers, value, onPick }: { helpers: Helpers; value: string; onPick: (id: string) => void }) {
  return (
    <select aria-label="Helper model" value={value} onChange={(e) => onPick(e.target.value)}>
      {helpers.models.map((m) => (
        <option key={m.id} value={m.id} disabled={m.problem !== null}>
          {m.problem ?? m.label}
        </option>
      ))}
    </select>
  );
}

const ABOUT = [
  ["You control", "levers"],
  ["The target has to", "needs"],
  ["Fits", "carries"],
  ["Limits", "limits"],
] as const;

function VectorRow(props: {
  vector: Vector;
  tally: Verdict[];
  closed: Lane[];
  onOpen: () => void;
  onReopen: (lane: Lane) => void;
  onRemove: () => void;
}) {
  const { vector, tally, closed, onOpen, onReopen, onRemove } = props;
  const waiting = vector.state === "proposed";
  const about = ABOUT.filter(([, field]) => vector[field]);
  return (
    <li data-testid="vector" className={waiting ? "waiting" : ""}>
      <div className="text">
        {about.length > 0 ? (
          <details>
            <summary>{vector.name}</summary>
            <dl>
              {about.map(([title, field]) => (
                <div key={field}>
                  <dt>{title}</dt>
                  <dd>{vector[field]}</dd>
                </div>
              ))}
            </dl>
          </details>
        ) : (
          vector.name
        )}
        <Tally of={tally} />
        {closed.map((l) => (
          <button key={l.id} className="reopen" aria-label={`Reopen ${l.idea}`} title="Closed lane. Click to open it again." onClick={() => onReopen(l)}>
            {l.idea}
          </button>
        ))}
      </div>
      <Icon label="Remove" shape="close" onClick={onRemove} quiet />
      <Icon label={`Open a lane for ${vector.name}`} shape="add" onClick={onOpen} once />
    </li>
  );
}

function Bank(props: {
  title: string;
  word: "fact" | "profile";
  name: string;
  owner: { scenarioId: string } | { targetModelId: string };
  entries: Entry[];
  reload: () => Promise<void>;
}) {
  const { title, word, name, owner, entries, reload } = props;
  const act = useAct();
  const save = (e: Entry, patch: Partial<Pick<Entry, "text" | "state">>) => api("PATCH", `/entries/${e.id}`, patch);
  const change = (...[e, patch]: Parameters<typeof save>) => act(() => save(e, patch).then(reload));
  const waiting = entries.filter((e) => e.state === "proposed");
  const known = entries.filter((e) => e.state === "confirmed" || e.state === "guess");

  const list = (some: Entry[]) =>
    byPage(some).map(([page, here]) => (
      <div key={page}>
        <h3>{page}</h3>
        <ul>
          {here.map((e) => (
            <li key={e.id} data-testid="entry" className={e.state === "proposed" ? "waiting" : ""}>
              <div className="text">
                <Editable label="Entry" text={e.text} onSave={(text) => change(e, { text, state: "confirmed" })} />
                {e.state === "guess" && <small>Guess</small>}
              </div>
              <Icon label="Remove" shape="close" onClick={() => change(e, { state: "rejected" })} quiet />
              {e.state !== "confirmed" && (
                <Icon
                  label={e.state === "guess" ? "Accept as true" : "Accept"}
                  shape="accept"
                  onClick={() => change(e, { state: accepted(e) })}
                />
              )}
            </li>
          ))}
        </ul>
      </div>
    ));

  return (
    <>
      <Head title={title} word={word} count={known.length} />
      <div>
        {waiting.length > 0 && (
          <div className="check">
            <div className="row">
              <b>{waiting.length} to check</b>
              {waiting.length > 1 && (
                <button onClick={() => act(() => Promise.all(waiting.map((e) => save(e, { state: accepted(e) }))).finally(reload))}>
                  Accept all
                </button>
              )}
            </div>
            {list(waiting)}
          </div>
        )}
        {list(known)}
        <Line
          name={`entry:${name}`}
          placeholder="New fact or question"
          onAdd={(text) => api("POST", "/entries", { ...owner, text }).then(reload)}
        />
      </div>
    </>
  );
}

/** Facts by the page they belong to. What nobody knows yet comes last. */
function byPage(entries: Entry[]): [string, Entry[]][] {
  const pages = new Map<string, Entry[]>();
  for (const e of [...entries.filter((e) => e.kind !== "question"), ...entries.filter((e) => e.kind === "question")]) {
    const page = e.kind === "question" ? "Not known yet" : e.page;
    pages.set(page, [...(pages.get(page) ?? []), e]);
  }
  return [...pages];
}

/** A proposed guess is accepted as a guess. Accepting it again confirms it. */
const accepted = (e: Entry) => (e.state === "proposed" && e.kind === "statement" ? e.suggestedState : "confirmed");
