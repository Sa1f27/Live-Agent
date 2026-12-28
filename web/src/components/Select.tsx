import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

export type Choice = { value: string; label: string; group?: string; note?: string };

/** A list to choose from, in this site's own look. Works with the keyboard like the browser's own. */
export function Select({ id, value, choices, onChange }: { id: string; value: string; choices: Choice[]; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [room, setRoom] = useState(320);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const chosen = choices.find((c) => c.value === value);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useEffect(() => {
    if (open) list.current?.querySelector(`#${id}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, id]);

  const show = () => {
    // Never taller than the room below the field, so the last choice can always be reached.
    setRoom(Math.max(200, window.innerHeight - box.current!.getBoundingClientRect().bottom - 16));
    setActive(Math.max(0, choices.findIndex((c) => c.value === value)));
    setOpen(true);
  };
  const choose = (i: number) => {
    const choice = choices[i];
    if (choice) onChange(choice.value);
    setOpen(false);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const { key } = e;
    if (!open) {
      if (!["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) return;
      e.preventDefault();
      show();
      return;
    }
    if (key === "Tab") return setOpen(false);
    const last = choices.length - 1;
    const move: Record<string, number> = { ArrowDown: Math.min(last, active + 1), ArrowUp: Math.max(0, active - 1), Home: 0, End: last };
    if (key in move) setActive(move[key]!);
    else if (key === "Enter" || key === " ") choose(active);
    else if (key === "Escape") setOpen(false);
    else if (key.length === 1) {
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : "") + key.toLowerCase(), at: now };
      const found = choices.findIndex((c) => c.label.toLowerCase().includes(typed.current.text));
      if (found >= 0) setActive(found);
    } else return;
    e.preventDefault();
  };

  return (
    <div ref={box} className="relative">
      <button
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className="field flex items-center justify-between gap-3 text-left aria-expanded:border-ink"
      >
        <span className="truncate">{chosen?.label ?? "Choose"}</span>
        <ChevronDown className={`size-5 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          role="listbox"
          style={{ maxHeight: room }}
          className="arrive absolute inset-x-0 top-full z-20 mt-1.5 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-[0_1rem_2.5rem_-0.75rem_rgb(23_19_28/0.3)]"
        >
          {choices.map((c, i) => (
            <li key={c.value} role="presentation">
              {c.group && c.group !== choices[i - 1]?.group && <p className="px-3 pt-2.5 pb-1 text-[0.8125rem] text-muted">{c.group}</p>}
              <div
                id={`${id}-${i}`}
                role="option"
                aria-selected={c.value === value}
                onPointerMove={() => setActive(i)}
                onClick={() => choose(i)}
                className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 ${i === active ? "bg-sunk" : ""}`}
              >
                <span className={`min-w-0 flex-1 leading-snug ${c.value === value ? "font-semibold" : ""}`}>{c.label}</span>
                {c.note && <span className="shrink-0 text-[0.8125rem] text-muted">{c.note}</span>}
                <Check className={`size-4 shrink-0 ${c.value === value ? "" : "invisible"}`} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
