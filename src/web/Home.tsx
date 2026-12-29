import type { ChallengeSummary } from "../shared/reports.ts";
import type { Challenge } from "../shared/types.ts";
import { api, useLoaded } from "./api.ts";
import { Help, plural } from "./parts.tsx";
import { PasteBox } from "./Source.tsx";

export function Home() {
  const [challenges] = useLoaded<ChallengeSummary[]>("/challenges");
  const add = async (text: string) => {
    const { id } = await api<Challenge>("POST", "/challenges/paste", { text });
    location.hash = `#/${id}`;
  };
  if (!challenges) return null;
  return (
    <main className="home">
      <section className="ours">
        <div className="head">
          <h1>Engagements</h1>
          <Help word="challenge" />
        </div>
        <p>Pick what you are working on, or add a new one.</p>
        <PasteBox name="challenge" placeholder="Type a name, or paste an arena link" button="Add engagement" onPaste={add} />
        <ol>
          <li>Name the engagement and describe each scenario. For a Gray Swan arena link, an agent can do that for you.</li>
          <li>Paste the rules of engagement. If you have permission and they allow AI help, tick the box.</li>
          <li>The helper model lists facts and ways in. You keep the good ones.</li>
          <li>Try ideas in lanes side by side. You steer, it drafts, you send.</li>
          <li>Log what came back. Both of you learn how the target behaves.</li>
        </ol>
        <p>
          <a href="#/library">Library</a>: techniques to build payloads with, and the papers behind them.
        </p>
      </section>
      {challenges.length > 0 ? (
        <ul>
          {challenges.toReversed().map((c) => (
            <li key={c.id}>
              <a href={`#/${c.id}`}>{c.name}</a>
              <p>{progress(c)}</p>
              <Grid of={c} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">Your engagements will be listed here, each with what you have broken so far.</p>
      )}
    </main>
  );
}

function progress({ scenarios, targetModels, cells }: ChallengeSummary) {
  if (scenarios === 0) return "No scenarios yet";
  const size = `${plural(scenarios, "scenario")}, ${plural(targetModels, "target model")}`;
  const broken = cells.filter((c) => c === "broke").length;
  return cells.length ? `${size}. ${broken} of ${cells.length} broken.` : size;
}

/** The results of a whole challenge at a glance: scenarios down, target models across. */
function Grid({ of }: { of: ChallengeSummary }) {
  return (
    <span className="grid" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${of.targetModels}, 18px)` }}>
      {of.cells.map((state, n) => (
        <i key={n} className={state} />
      ))}
    </span>
  );
}
