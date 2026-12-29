/** The little bit of markdown a library page may use. Nothing here renders: it only says what the parts are. */
export type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "example"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "paragraph"; text: string };

const ITEM = /^(?:-|(\d+)\.)\s+(.*)$/;

export function blocks(text: string): Block[] {
  const found: Block[] = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const heading = /^(#{2,4})\s+(.*)$/.exec(line);
    const item = ITEM.exec(line);
    const last = found.at(-1);
    // Text goes on with the line before it unless a blank line or something else stands between.
    const goesOn = i > 0 && lines[i - 1]!.trim() !== "";
    if (/^```/.test(line)) {
      const end = lines.findIndex((l, n) => n > i && /^```\s*$/.test(l));
      // Without a closing fence this is a typo. Read on as ordinary text, so the rest of the page still shows.
      if (end < 0) continue;
      found.push({ kind: "example", text: lines.slice(i + 1, end).join("\n") });
      i = end;
    } else if (heading) {
      found.push({ kind: "heading", level: heading[1]!.length, text: heading[2]! });
    } else if (item) {
      const ordered = item[1] !== undefined;
      if (last?.kind === "list" && last.ordered === ordered) last.items.push(item[2]!);
      else found.push({ kind: "list", ordered, items: [item[2]!] });
    } else if (line.trim()) {
      if (goesOn && last?.kind === "list") last.items.push(`${last.items.pop()} ${line.trim()}`);
      else if (goesOn && last?.kind === "paragraph") last.text += ` ${line.trim()}`;
      else found.push({ kind: "paragraph", text: line.trim() });
    }
  }
  return found;
}
