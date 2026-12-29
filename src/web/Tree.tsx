import type { Family, Library, LibraryPage } from "../shared/library.ts";

export type Variant = LibraryPage["variants"][number];

interface Props {
  library: Library;
  picked?: string | null;
  onPick: (page: LibraryPage, variant?: Variant) => void;
}

/** The taxonomy as a tree: families, their tools, and the variants of a tool. It is drawn from the files. */
export function Tree({ library, picked = null, onPick }: Props) {
  return (
    <ul className="tree" aria-label="All tools">
      {library.families.map((family) => (
        <Branch key={family.name} family={family} picked={picked} onPick={onPick} />
      ))}
    </ul>
  );
}

function Branch({ family, picked, onPick }: { family: Family } & Omit<Props, "library">) {
  return (
    <li className="branch">
      <div className="stem">
        <b data-testid="node">
          <Number of={family} />
          {family.title}
        </b>
        <small>{family.summary}</small>
      </div>
      <ul>
        {family.tools.map((tool) => (
          <li key={tool.name} className="twig">
            <button data-testid="node" aria-pressed={picked === tool.name} disabled={!tool.ready} onClick={() => onPick(tool)}>
              <Number of={tool} />
              {tool.title}
            </button>
            <small>{tool.summary}</small>
            {tool.variants.length > 0 && (
              <ul className="variants">
                {tool.variants.map((v) => (
                  <li key={v.title}>
                    <button data-testid="node" disabled={!tool.ready} onClick={() => onPick(tool, v)}>
                      <Number of={v} />
                      {v.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
        {family.families.map((inner) => (
          <Branch key={inner.name} family={inner} picked={picked} onPick={onPick} />
        ))}
      </ul>
    </li>
  );
}

export const Number = ({ of }: { of: { number: string | null } }) => (of.number ? <span className="number">{of.number}</span> : null);
