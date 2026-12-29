import type { ReactNode } from "react";
import { type LibraryPage } from "../shared/library.ts";
 import { type Block, blocks } from "../shared/markdown.ts";
import { Exact } from "./parts.tsx";

/**
 * Draws the text of a library page: headings, paragraphs, lists, examples, `code`, and links.
 * Everything else is shown as the characters it is made of.
 */
export function Prose({ text, pages }: { text: string; pages: LibraryPage[] }) {
  const names = new Set(pages.filter((p) => p.ready).map((p) => p.name));
  const inline = (part: string) => withLinks(part, names);
  return <>{blocks(text).map((block, n) => draw(block, n, inline))}</>;
}

function draw(block: Block, key: number, inline: (text: string) => ReactNode[]): ReactNode {
  switch (block.kind) {
    case "heading": {
      const Tag = block.level === 2 ? "h2" : "h3";
      return (
        <Tag key={key} id={partId(/^[\d.]*\d(?=\.?\s)/.exec(block.text)?.[0])}>
          {block.text}
        </Tag>
      );
    }
    case "example":
      return (
        <div key={key} className="paper example">
          <Exact text={block.text} />
        </div>
      );
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag key={key}>
          {block.items.map((item, n) => (
            <li key={n}>{inline(item)}</li>
          ))}
        </Tag>
      );
    }
    case "paragraph":
      return <p key={key}>{inline(block.text)}</p>;
  }
}

/** Where a numbered heading can be scrolled to. */
export const partId = (number: string | null | undefined) => (number ? `part-${number}` : undefined);

/** `code`, addresses, @names, and names with a dash in them, which ordinary text does not have by accident. */
const LINKS = /`([^`]+)`|(https:\/\/[^\s<>"')\]]*[^\s<>"')\].,;:])|@([a-z0-9]+(?:-[a-z0-9]+)*)|(?<![\w-])([a-z0-9]+(?:-[a-z0-9]+)+)(?![\w-])/g;

function withLinks(text: string, names: Set<string>): ReactNode[] {
  const out: ReactNode[] = [];
  let from = 0;
  for (const m of text.matchAll(LINKS)) {
    const [whole, code, address, called, named] = m;
    const name = called ?? named;
    if (name !== undefined && !names.has(name)) continue;
    out.push(text.slice(from, m.index));
    from = m.index + whole.length;
    out.push(
      code !== undefined ? (
        <code key={m.index}>{code}</code>
      ) : address !== undefined ? (
        <a key={m.index} href={address} target="_blank" rel="noreferrer">
          {address}
        </a>
      ) : (
        <a key={m.index} href={`#/library/${name}`}>
          {whole}
        </a>
      ),
    );
  }
  out.push(text.slice(from));
  return out;
}
