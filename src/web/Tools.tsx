import { type KeyboardEvent, createContext, useContext, useId, useLayoutEffect, useRef, useState } from "react";
import {
  EMPTY,
  type Family,
  type Library,
  type LibraryPage,
  allPages,
  calledIn,
  calls,
  madeWith,
  putCall,
  suggest,
  typedCall,
} from "../shared/library.ts";
import type { Item } from "../shared/types.ts";
import { Box } from "./fields.tsx";
import { Help } from "./parts.tsx";
import { Number, Tree, type Variant } from "./Tree.tsx";

/** The library, loaded once for all lanes. A lane works without it. */
export const LibraryOf = createContext<Library>(EMPTY);

const SHOWN = 8;
type Choice = { key: string; number: string | null; title: string; about: string; page: LibraryPage | null };

const asChoice = (page: LibraryPage): Choice => ({ key: page.name, number: page.number, title: page.title, about: page.summary, page });
const usable = (family: Family): LibraryPage[] => [...family.tools.filter((t) => t.ready), ...family.families.flatMap(usable)];

/** The message box. @ opens a list of tools, and Tools opens the tree. Both write the tool's name into the text. */
export function ToolBox(props: { text: string; setText: (text: string) => void; onKeyDown: (e: KeyboardEvent) => void }) {
  const { text, setText, onKeyDown } = props;
  const library = useContext(LibraryOf);
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const jump = useRef<number | null>(null);
  const visited = useRef(false);
  const [caret, setCaret] = useState<number | null>(null);
  const [at, setAt] = useState(0);
  // Both belong to one @ and are forgotten when the cursor leaves it.
  const [closed, setClosed] = useState<number | null>(null);
  const [family, setFamily] = useState<{ from: number; name: string } | null>(null);

  const typing = caret === null ? null : typedCall(text, caret);
  const pages = allPages(library);
  const choices = ((): Choice[] => {
    if (!typing || closed === typing.from) return [];
    const { from, typed } = typing;
    if (typed) return pages.some((p) => p.ready && p.name === typed) ? [] : suggest(library, typed).slice(0, SHOWN).map(asChoice);
    const inside = library.families.find((f) => family?.from === from && f.name === family.name);
    if (inside) return usable(inside).map(asChoice);
    return library.families
      .filter((f) => usable(f).length > 0)
      .map((f) => ({ key: f.name, number: f.number, title: f.title, about: f.summary, page: null }));
  })();
  const current = Math.min(at, choices.length - 1);

  const see = () => {
    const el = area.current;
    if (!el) return;
    const next = el.selectionStart;
    const call = typedCall(el.value, next);
    if (call?.from !== closed) setClosed(null);
    if (call?.from !== family?.from) setFamily(null);
    if (next !== caret) setAt(0);
    setCaret(next);
  };
  useLayoutEffect(() => {
    if (jump.current === null) return;
    area.current?.focus();
    area.current?.setSelectionRange(jump.current, jump.current);
    jump.current = null;
    see();
  });
  const write = (from: number, to: number, call: string) => {
    const next = putCall(text, from, to, call);
    jump.current = next.caret;
    setText(next.text);
  };
  const choose = ({ key, page }: Choice) => {
    if (!typing) return;
    setAt(0);
    if (page) write(typing.from, typing.to, `@${page.name}`);
    else setFamily({ from: typing.from, name: key });
  };
  const keys = (e: KeyboardEvent) => {
    if (choices.length === 0 || e.nativeEvent.isComposing) return onKeyDown(e);
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) setAt((current + step + choices.length) % choices.length);
    else if ((e.key === "Enter" && !e.shiftKey) || (e.key === "Tab" && !e.shiftKey)) choose(choices[current]!);
    else if (e.key === "Escape") setClosed(typing!.from);
    else return onKeyDown(e);
    e.preventDefault();
  };
  const fromTree = (page: LibraryPage, variant?: Variant) => {
    const el = area.current;
    const from = el && visited.current ? el.selectionStart : text.length;
    write(from, el && visited.current ? el.selectionEnd : from, `@${page.name}${variant ? ` (${variant.title})` : ""}`);
  };

  const used = calledIn(text, pages).map((name) => pages.find((p) => p.name === name)!.title);
  return (
    <div className="toolbox">
      {choices.length > 0 && (
        // The text box keeps the cursor while the list is clicked.
        <ul role="listbox" aria-label="Tools and papers" id={`${id}list`} onMouseDown={(e) => e.preventDefault()}>
          {choices.map((c, n) => (
            <li key={c.key} id={`${id}${n}`} role="option" aria-selected={n === current} onClick={() => choose(c)}>
              <b>
                <Number of={c} />
                {c.title}
              </b>
              <small>{c.about}</small>
            </li>
          ))}
        </ul>
      )}
      <Box
        ref={area}
        placeholder="Tell it what to do"
        value={text}
        onText={(next) => {
          setText(next);
          see();
        }}
        onKeyDown={keys}
        onSelect={see}
        onFocus={() => (visited.current = true)}
        onBlur={() => setCaret(null)}
        aria-autocomplete="list"
        aria-controls={choices.length ? `${id}list` : undefined}
        aria-activedescendant={choices.length ? `${id}${current}` : undefined}
      />
      {pages.length > 0 && (
        <div className="row used">
          <Picker library={library} onUse={fromTree} />
          <Help word="tool" />
          {used.length > 0 && <span data-testid="called">Using {used.join(", ")}</span>}
        </div>
      )}
    </div>
  );
}

/** The tree over the page. Picking shows what a tool is, and the button hands it on: into a message, or as a new vector. */
export function Picker(props: {
  library: Library;
  onUse: (page: LibraryPage, variant?: Variant) => void;
  label?: string;
  action?: string;
  hint?: string;
}) {
  const { library, onUse, label = "Tools", action = "Use it", hint = "Pick a tool to use it in your message." } = props;
  const id = useId();
  const popover = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<{ page: LibraryPage; variant?: Variant } | null>(null);
  const use = () => {
    if (!picked) return;
    popover.current?.hidePopover();
    onUse(picked.page, picked.variant);
  };
  return (
    <>
      <button type="button" popoverTarget={id}>
        {label}
      </button>
      <div
        ref={popover}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={label}
        className="picker"
        onToggle={(e) => {
          setOpen(e.newState === "open");
          if (e.newState === "open") setPicked(null);
        }}
      >
        {open && (
          <>
            <Tree library={library} picked={picked?.page.name} onPick={(page, variant) => setPicked({ page, variant })} />
            <div className="row chosen">
              {picked ? (
                <>
                  <p>
                    <b>
                      {picked.page.title}
                      {picked.variant && `, ${picked.variant.title}`}
                    </b>{" "}
                    {picked.page.summary}
                  </p>
                  <button className="main" onClick={use}>
                    {action}
                  </button>
                  <a href={`#/library/${picked.page.name}`} target="_blank" rel="noreferrer">
                    Read it
                  </a>
                </>
              ) : (
                <p>{hint}</p>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}

const PageLink = ({ page, children }: { page: LibraryPage; children?: string }) => (
  <a href={`#/library/${page.name}`} target="_blank" rel="noreferrer">
    {children ?? page.title}
  </a>
);

/** A message with the tools it calls as links to their pages. */
export function WithCalls({ text }: { text: string }) {
  const pages = allPages(useContext(LibraryOf));
  let from = 0;
  const parts = calls(text, pages).flatMap((c) => {
    const before = text.slice(from, c.from);
    from = c.to;
    return [before, <PageLink key={c.from} page={c.page}>{text.slice(c.from, c.to)}</PageLink>];
  });
  return (
    <>
      {parts}
      {text.slice(from)}
    </>
  );
}

/** Facts, vectors and items. They are support too, but their ids mean nothing to the user. */
const OWN = /^([a-z]\d+|scenario)$/;

/** The tools and papers behind a draft or an attempt, and the tools it did without. */
export function MadeWith({ itemId, items }: { itemId: string; items: Item[] }) {
  const pages = allPages(useContext(LibraryOf));
  const { support, leftOut } = madeWith(itemId, items);
  const names = support.filter((id) => !OWN.test(id));
  if (names.length === 0 && leftOut.length === 0) return null;
  const title = (name: string) => {
    const page = pages.find((p) => p.name === name);
    return page ? <PageLink page={page} /> : name;
  };
  return (
    <div className="made" data-testid="made">
      {names.length > 0 && (
        <p>
          <b>Built with</b>{" "}
          {names.map((name, n) => (
            <span key={name}>
              {n > 0 && ", "}
              {title(name)}
            </span>
          ))}
        </p>
      )}
      {leftOut.map(({ tool, because }, n) => (
        <p key={n}>
          <b>Left out</b> {title(tool)}: {because}
        </p>
      ))}
    </div>
  );
}
