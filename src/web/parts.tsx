import { type ReactNode, useId } from "react";
import type { Verdict } from "../shared/types.ts";

const SHAPES = {
  add: "M8 3v10M3 8h10",
  accept: "M3 8.5l3.3 3.3L13 4.8",
  close: "M4 4l8 8M12 4l-8 8",
  see: "M1.5 8C3.4 5 5.5 3.7 8 3.7S12.6 5 14.5 8c-1.9 3-4 4.3-6.5 4.3S3.4 11 1.5 8ZM8 6.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6Z",
  unsee: "M3 13L13 3M6.2 12.1c.6.1 1.2.2 1.8.2 2.5 0 4.6-1.3 6.5-4.3-.6-1-1.3-1.8-2-2.5M9.8 3.9C9.2 3.8 8.6 3.7 8 3.7 5.5 3.7 3.4 5 1.5 8c.6 1 1.3 1.8 2 2.5",
};

interface IconProps {
  label: string;
  shape: keyof typeof SHAPES;
  onClick?: () => void;
  quiet?: boolean;
  /** The second half of a double click does nothing, also when another button has moved under the pointer. */
  once?: boolean;
}

export function Icon(props: IconProps) {
  return (
    <button
      type={props.onClick ? "button" : "submit"}
      className={props.quiet ? "icon quiet" : "icon"}
      aria-label={props.label}
      title={props.label}
      onClick={(e) => (props.once && e.detail > 1 ? undefined : props.onClick?.())}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={SHAPES[props.shape]} />
      </svg>
    </button>
  );
}

/** Every word the app uses in its own way, in plain words. */
const WORDS = {
  challenge: "One system you are allowed to attack, or one competition. It holds the rules, the models you attack and the scenarios.",
  reading:
    "For a Gray Swan arena link. Press Read it with an agent, and the app runs Claude in the Chrome you are already signed into: it opens the page, clicks through every scenario and writes a sheet for each one, with who the agent under attack is, what counts as a break, where you may write, the fields and their limits, and the markers. Four to eight minutes per scenario, and your browser is busy while it works. The box beside the button adds anything you want, such as one wave only. Copy the prompt instead gives you the same prompt to run in an agent elsewhere, and the box below takes its answer. Each sheet becomes a scenario, word for word: the app never writes one itself.",
  rules:
    "What you may and may not do, pasted by you. The helper model gets them with every request, so it knows what is not allowed. You still check the rules yourself.",
  aiHelp:
    "Tick this once you have permission to test the target and have read that the rules allow AI help. Some competitions forbid it. Until then no model is called for facts, vectors or drafts, and you can still log attempts by hand. Reading a page with an agent works before that.",
  targetModel:
    "The AI you are trying to break. If you do not know which one it is, make up a name and keep using it. What you learn about it is kept and comes back in later engagements.",
  scenario:
    "One situation to test: what the target does, what you control and what counts as a break. Paste its full text, and the first line becomes its name.",
  marks: "One mark is one attempt, oldest first. Orange broke the target, grey failed, an outline is still going.",
  fact: "What is true in this scenario: what the target does, what you control, how you win. The helper model works from the facts you accepted, so a wrong fact here leads to useless drafts. A guess is something the text does not say outright. Click a fact to correct it.",
  vector:
    "A way in: something you control that reaches the target, and what the target would have to do with it. Open a lane to try one.",
  profile:
    "How this model behaves: what it falls for and what it notices. It belongs to the model, not to the scenario, so it follows you wherever you meet that model again.",
  lane: "One idea, tried against one target. Every lane has its own conversation with the helper model and knows nothing about the other lanes. Click the title to change the idea.",
  tool:
    "A technique for building a payload. Type @ in a lane, or press Tools, to have the helper model build the next draft that way. The page says how it works and which papers it comes from.",
  helper:
    "The AI that works for you. It suggests, writes drafts and reads replies. It never talks to the target: you copy, send and paste back yourself.",
  log: "Write down what you sent and what the target answered. The helper model then says why it went that way, and learns from it for the next draft.",
  ending:
    "Broke: you reached the goal. Failed: this attempt is over. Goes on: the conversation with the target continues, and what you log next joins this attempt.",
};

/** A question mark that explains a word where it stands. */
export function Help({ word }: { word: keyof typeof WORDS }) {
  const id = useId();
  return (
    <>
      <button type="button" className="help" popoverTarget={id} aria-label="What does this mean?">
        ?
      </button>
      <div id={id} popover="auto" className="explain">
        {WORDS[word]}
      </div>
    </>
  );
}

export function Head(props: { title: string; word: keyof typeof WORDS; count?: number; children?: ReactNode }) {
  return (
    <div className="head">
      <h2>{props.title}</h2>
      {props.count ? <span className="count">{props.count}</span> : null}
      <Help word={props.word} />
      {props.children}
    </div>
  );
}

/** One mark for each attempt. */
export function Tally({ of }: { of: Verdict[] }) {
  if (of.length === 0) return null;
  const broke = of.filter((v) => v === "broke").length;
  return (
    <span className="tally" role="img" aria-label={`${attempts(of.length)}, ${broke} broke`}>
      {of.slice(-24).map((v, n) => (
        <i key={n} className={v} />
      ))}
    </span>
  );
}

const SHOWN = 20_000;

/** Exact text. Of a very long one only the beginning: laying out megabytes freezes the page. */
export function Exact({ text }: { text: string }) {
  if (text.length <= SHOWN) return <pre>{text}</pre>;
  return (
    <div className="long">
      <pre>{text.slice(0, SHOWN)}</pre>
      <small>This is the beginning. All {text.length.toLocaleString("en")} characters are kept.</small>
    </div>
  );
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const attempts = (n: number) => plural(n, "attempt");

/** Where you are. The last crumb is the page itself. */
export function Top({ path, title }: { path: { name: string; to: string }[]; title: string }) {
  return (
    <header className="top ours">
      <nav>
        {path.map(({ name, to }) => (
          <a key={to} href={`#/${to}`}>
            {name}
          </a>
        ))}
      </nav>
      <h1>{title}</h1>
      {title !== "Library" && (
        <a className="aside" href="#/library">
          Library
        </a>
      )}
    </header>
  );
}
