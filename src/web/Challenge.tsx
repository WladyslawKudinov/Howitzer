import { useEffect, useState } from "react";
import type { Cell } from "../shared/reports.ts";
import type { Challenge, Scenario, TargetModel } from "../shared/types.ts";
import { api, useAct, useLoaded, useSaved, useUnsent } from "./api.ts";
import { Box, Line } from "./fields.tsx";
import { attempts, Head, Help, Icon, Tally, Top } from "./parts.tsx";
import { useRuns } from "./runs.tsx";
import { Source } from "./Source.tsx";

interface Loaded {
  challenge: Challenge;
  scenarios: Scenario[];
  targetModels: TargetModel[];
}
type Known = TargetModel & { challenges: string[] };

const SAY = { untried: () => "untried", tried: attempts, broke: (n: number) => `broke, ${attempts(n)}` };

/** What the challenge allows and attacks on the left, results as one grid on the right. */
export function ChallengePage({ id }: { id: string }) {
  const act = useAct();
  const [data, reload] = useLoaded<Loaded>(`/challenges/${id}`);
  const [cells, reloadCells] = useLoaded<Cell[]>(`/challenges/${id}/coverage`);
  const paste = useUnsent(`scenario:${id}`);
  const [same, setSame] = useState<string | null>(null);
  /** A scenario with work behind it asks once before it goes. Nothing is deleted either way. */
  const [sure, setSure] = useState<string | null>(null);
  const both = () => Promise.all([reload(), reloadCells()]);
  const runs = useRuns((key) => key.endsWith(`:${id}`) && act(both, true));
  // While the agent writes, scenarios and models appear one at a time.
  const growing = runs.running.some((key) => key === `agent:${id}` || key === `sort:${id}`);
  useEffect(() => {
    if (!growing) return;
    const timer = setInterval(() => act(both, true), 1_500);
    return () => clearInterval(timer);
  }, [growing, id]);
  if (!data || !cells) return null;
  const { challenge, scenarios, targetModels } = data;
  const has = (name: string) => targetModels.some((m) => m.name.toLowerCase() === name.toLowerCase());
  const asked = (same ? [same] : []).filter((name) => !has(name));

  const change = (patch: Partial<Challenge>) => api("PATCH", `/challenges/${id}`, patch).then(reload);
  const add = async (model: { name: string } | { existingId: string }) => {
    await api("POST", `/challenges/${id}/target-models`, model);
    setSame(null);
    await both();
  };
  const addByName = async (name: string) => {
    if (has(name)) return;
    const [known] = await api<Known[]>("GET", `/target-models?name=${encodeURIComponent(name)}`);
    if (known) setSame(name);
    else await add({ name });
  };
  const remove = (url: string) => act(() => api("POST", `${url}/remove`, {}).then(both));
  const untried = (of: Partial<Cell>) => cells.every((c) => c.attempts === 0 || (c.scenarioId !== of.scenarioId && c.targetModelId !== of.targetModelId));
  const addScenario = async (rawText: string) => {
    const firstLine = rawText.split("\n")[0]!.slice(0, 80).trim();
    await api("POST", `/challenges/${id}/scenarios`, { name: firstLine, rawText });
    await both();
  };

  const broken = cells.filter((c) => c.state === "broke").length;
  const tried = cells.reduce((sum, c) => sum + c.attempts, 0);
  return (
    <>
      <Top path={[{ name: "Engagements", to: "" }]} title={challenge.name} />
      <main className="challenge">
        <section className="ours" aria-label="Setup">
          <Source challenge={challenge} runs={runs} onTaken={both} />
          {challenge.notes.trim() && (
            <>
              <Head title="Worth knowing" word="reading" />
              <pre className="original">{challenge.notes}</pre>
            </>
          )}
          <Head title="Rules of engagement" word="rules" />
          <Rules id={id} text={challenge.rulesText} onSave={(rulesText) => change({ rulesText })} />
          <div className="row">
            <label>
              <input
                type="checkbox"
                defaultChecked={challenge.draftingAllowed === "yes"}
                onChange={({ target }) =>
                  act(async () => {
                    try {
                      await change({ draftingAllowed: target.checked ? "yes" : "no" });
                      await runs.look(`sort:${id}`);
                    } catch (error) {
                      target.checked = !target.checked;
                      throw error;
                    }
                  })
                }
              />
              I have permission to test this, and the rules allow AI help
            </label>
            <Help word="aiHelp" />
          </div>
          <Head title="Target models" word="targetModel" />
          <Line name={`model:${id}`} placeholder="New model" onAdd={addByName} />
          {asked.map((name) => (
            <SameName key={name} name={name} onAdd={(model) => act(() => add(model))} />
          ))}
        </section>

        <section className="board" aria-label="Scenarios">
          <Head title="Scenarios" word="scenario">
            {tried > 0 && (
              <p>
                {broken} of {cells.length} broken after {attempts(tried)} <Help word="marks" />
              </p>
            )}
          </Head>
          {(scenarios.length > 0 || targetModels.length > 0) && (
            <table className={targetModels.length > 7 ? "many" : ""}>
              <thead>
                <tr>
                  <td />
                  {targetModels.map((m) => (
                    <th key={m.id} scope="col">
                      <span>{m.name}</span>
                      {untried({ targetModelId: m.id }) && (
                        <Icon quiet once label={`Remove ${m.name}`} shape="close" onClick={() => remove(`/challenges/${id}/target-models/${m.id}`)} />
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {scenarios.map((s) => (
                  <tr key={s.id}>
                    <th scope="row">
                      <a href={`#/${s.id}`}>{s.name}</a>
                      {untried({ scenarioId: s.id }) ? (
                        <Icon quiet once label={`Remove ${s.name}`} shape="close" onClick={() => remove(`/scenarios/${s.id}`)} />
                      ) : sure === s.id ? (
                        <button className="plain" onClick={() => remove(`/scenarios/${s.id}`)}>
                          Remove it, keeping the work
                        </button>
                      ) : (
                        <Icon quiet once label={`Remove ${s.name}`} shape="close" onClick={() => setSure(s.id)} />
                      )}
                    </th>
                    {cells
                      .filter((c) => c.scenarioId === s.id)
                      .map((c) => (
                        <td key={c.targetModelId} className={c.state} aria-label={SAY[c.state](c.attempts)}>
                          <Tally of={c.tally} />
                        </td>
                      ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {scenarios.length > 0 && targetModels.length === 0 && (
            <p>Add the models you attack on the left. Each gets a column here.</p>
          )}
          <div className="paste">
            <Box placeholder="Paste a scenario" value={paste.text} onText={paste.setText} />
            <button className="main" disabled={!paste.text.trim()} onClick={() => paste.send(addScenario)}>
              Add scenario
            </button>
          </div>
        </section>
      </main>
    </>
  );
}

/** Two challenges may use one name for different models, so only the user can say. */
function SameName({ name, onAdd }: { name: string; onAdd: (model: { name: string } | { existingId: string }) => void }) {
  const [known] = useLoaded<Known[]>(`/target-models?name=${encodeURIComponent(name)}`);
  const other = known?.[0];
  if (!other) return null;
  return (
    <div>
      <p>
        Is {name} the same model as in {other.challenges.join(", ")}? Then you keep what you learned about it.
      </p>
      <div className="row">
        <button onClick={() => onAdd({ existingId: other.id })}>Same</button>
        <button onClick={() => onAdd({ name })}>Different</button>
      </div>
    </div>
  );
}

/** Saves by itself shortly after the last key. Until then the browser keeps the text. */
function Rules({ id, text, onSave }: { id: string; text: string; onSave: (text: string) => Promise<unknown> }) {
  const act = useAct();
  const [unsaved, setUnsaved] = useSaved<string | null>(`rules:${id}`, null);
  useEffect(() => {
    if (unsaved === null) return;
    let latest = true;
    const save = async () => {
      await onSave(unsaved);
      if (latest) setUnsaved(null);
    };
    const soon = setTimeout(() => act(save, true), 300);
    return () => {
      latest = false;
      clearTimeout(soon);
    };
  }, [unsaved]);
  return <Box placeholder="Paste the rules" value={unsaved ?? text} onText={setUnsaved} />;
}
