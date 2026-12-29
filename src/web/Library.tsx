import { type ReactNode, useEffect, useState } from "react";
import { EMPTY, type Family, type Library, type LibraryPage, allPages, search } from "../shared/library.ts";
import { api, useAct, useLoaded, useSaved } from "./api.ts";
import { Help, Top } from "./parts.tsx";
import { Prose, partId } from "./Prose.tsx";
import { Number, Tree, type Variant } from "./Tree.tsx";

/** The library as it is on disk now. Null while it loads, EMPTY when it cannot be read. */
export const useLibrary = (): Library | null => useLoaded<Library>("/library")[0];

/** The same, for a screen that has to show something either way. */
function useLibraryOrEmpty(): { library: Library; broken: boolean } {
  const act = useAct();
  const [library, setLibrary] = useState<Library | null>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    act(async () => {
      try {
        setLibrary(await api<Library>("GET", "/library"));
      } catch (error) {
        setBroken(true);
        setLibrary(EMPTY);
        throw error;
      }
    }, true);
  }, [act]);
  return { library: library ?? EMPTY, broken: broken || library === null };
}

const go = ({ name }: LibraryPage, variant?: Variant) => {
  location.hash = `#/library/${name}${variant?.number ? `/${variant.number}` : ""}`;
};

/** The tree of all tools, or one page with the folded list beside it. */
export function LibraryScreen({ name, part }: { name: string | null; part: string | null }) {
  const { library, broken } = useLibraryOrEmpty();
  const [words, setWords] = useSaved("library:search", "");
  const found = search(library, words);
  const empty = allPages(library).length === 0;
  const box = (
    <input type="search" placeholder="Search" aria-label="Search" value={words} onChange={(e) => setWords(e.target.value)} />
  );
  // An empty library and a search that found nothing are different things, and say so.
  const nothing = broken ? (
    <p className="empty">The library could not be read. The app is still running, and lanes still work.</p>
  ) : empty ? (
    <p className="empty">
      The library is empty. Pages live in the folder <code>library/</code>.
    </p>
  ) : allPages(found).length === 0 ? (
    <p className="empty">Nothing here has these words.</p>
  ) : null;
  if (name === null) {
    return (
      <Frame>
        <main className="library">
          <div className="head">
            <h2>Tools</h2>
            <Help word="tool" />
            {box}
          </div>
          <Problems of={library} />
          {nothing}
          <Tree library={found} onPick={go} />
          {found.papers.length > 0 && (
            <section aria-label="Papers">
              <h2>Papers</h2>
              <ul>
                {found.papers.map((p) => (
                  <li key={p.name}>
                    <PageLink page={p} />
                    <small>{p.summary}</small>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </main>
      </Frame>
    );
  }
  const page = allPages(library).find((p) => p.name === name);
  return (
    <Frame>
      <main className="reading">
        <nav className="side ours" aria-label="Library">
          <div>
            <a href="#/library">All tools as a tree</a>
            {box}
          </div>
          <div>
            {nothing}
            {found.families.map((f) => (
              <Fold key={f.name} family={f} open={words !== "" || holds(f, name)} at={name} />
            ))}
            {found.papers.length > 0 && (
              <details open={words !== "" || page?.kind === "paper"}>
                <summary>Papers</summary>
                <Links pages={found.papers} at={name} />
              </details>
            )}
          </div>
        </nav>
        {page ? <Page key={name} page={page} library={library} part={part} /> : <p className="empty">There is no page called {name}.</p>}
      </main>
    </Frame>
  );
}

const Frame = ({ children }: { children: ReactNode }) => (
  <>
    <Top path={[{ name: "Engagements", to: "" }]} title="Library" />
    {children}
  </>
);

function Problems({ of }: { of: Library }) {
  if (of.problems.length === 0) return null;
  return (
    <ul className="problems">
      {of.problems.map(({ file, reason }) => (
        <li key={file}>
          <code>{file}</code> {reason}
        </li>
      ))}
    </ul>
  );
}

const holds = (family: Family, name: string): boolean =>
  family.tools.some((t) => t.name === name) || family.families.some((f) => holds(f, name));

function Fold({ family, open, at }: { family: Family; open: boolean; at: string }) {
  return (
    <details open={open}>
      <summary>
        <Number of={family} />
        {family.title}
      </summary>
      <Links pages={family.tools} at={at} />
      {family.families.map((f) => (
        <Fold key={f.name} family={f} open={open} at={at} />
      ))}
    </details>
  );
}

function Links({ pages, at }: { pages: LibraryPage[]; at?: string }) {
  return (
    <ul>
      {pages.map((p) => (
        <li key={p.name} aria-current={p.name === at ? "page" : undefined}>
          <PageLink page={p} />
        </li>
      ))}
    </ul>
  );
}

function PageLink({ page }: { page: LibraryPage }) {
  const text = (
    <>
      <Number of={page} />
      {page.title}
    </>
  );
  return page.ready ? <a href={`#/library/${page.name}`}>{text}</a> : <span className="unwritten">{text}</span>;
}

function Page({ page, library, part }: { page: LibraryPage; library: Library; part: string | null }) {
  useEffect(() => {
    if (part) document.getElementById(partId(part)!)?.scrollIntoView();
  }, [part]);
  const pages = allPages(library);
  const users = page.kind === "paper" ? pages.filter((p) => p.papers.includes(page.name)) : [];
  return (
    <article>
      <h1>
        <Number of={page} />
        {page.title}
      </h1>
      {page.ready ? (
        <p className="call">
          In a lane: <code>@{page.name}</code>
        </p>
      ) : (
        <p className="call">Not written yet, so it cannot be called in a lane.</p>
      )}
      <Prose text={page.text} pages={pages} />
      {users.length > 0 && (
        <section aria-label="Tools that use this paper">
          <h2>Tools that use this paper</h2>
          <ul>
            {users.map((p) => (
              <li key={p.name}>
                <a href={`#/library/${p.name}`}>{p.title}</a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
