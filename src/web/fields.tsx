import { type ClipboardEvent, type ComponentProps, type DragEvent, type KeyboardEvent, useEffect, useRef } from "react";
import { useAct, useUnsent } from "./api.ts";
import { Exact, Icon } from "./parts.tsx";

/** Text that is edited where it stands. Enter or leaving it saves, Escape puts it back. */
export function Editable({ label, text, onSave }: { label: string; text: string; onSave: (text: string) => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reset = () => {
    if (ref.current && ref.current.textContent !== text) ref.current.textContent = text;
  };
  useEffect(reset, [text]);
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") reset();
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    ref.current?.blur();
  };
  const save = () => {
    const next = ref.current?.textContent?.trim() ?? "";
    if (next && next !== text) onSave(next);
    else reset();
  };
  return (
    <span
      ref={ref}
      className="editable"
      role="textbox"
      tabIndex={0}
      aria-label={label}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      onKeyDown={keys}
      onBlur={save}
    />
  );
}

/** One line. Enter adds it and empties the box. */
export function Line({ name, placeholder, onAdd }: { name: string; placeholder: string; onAdd: (text: string) => Promise<unknown> }) {
  const { text, setText, send } = useUnsent(name);
  return (
    <form
      className="line"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) send(onAdd);
      }}
    >
      <input placeholder={placeholder} aria-label={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
      <Icon label="Add" shape="add" />
    </form>
  );
}

/** Text boxes freeze for many seconds on megabytes of text, so longer text is shown but not edited here. */
const LONG = 500_000;

/** A box for longer text. A file dropped on it is read as text. */
export function Box({ value, onText, ...rest }: { value: string; onText: (text: string) => void } & Omit<ComponentProps<"textarea">, "value">) {
  const act = useAct();
  const drop = (e: DragEvent) => {
    const file = e.dataTransfer.files[0];
    if (!file) return;
    e.preventDefault();
    act(async () => onText(await file.text()));
  };
  const paste = (e: ClipboardEvent) => {
    const text = e.clipboardData.getData("text");
    if (text.length <= LONG) return;
    e.preventDefault();
    onText(text);
  };
  if (value.length > LONG) {
    return (
      <div className="file">
        <Exact text={value} />
        <Icon label="Clear" shape="close" onClick={() => onText("")} />
      </div>
    );
  }
  return (
    <textarea
      rows={1}
      spellCheck={false}
      aria-label={rest.placeholder}
      {...rest}
      value={value}
      onChange={(e) => onText(e.target.value)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={drop}
      onPaste={paste}
    />
  );
}
