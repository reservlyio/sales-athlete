import { useState } from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Option = { value: string; label: string; dot?: string };

/** A small Notion-style menu: a quiet trigger that opens a light list. */
export function MenuSelect({
  label,
  title,
  options,
  value,
  onPick,
  disabled,
  align = "start",
  side = "bottom",
  search,
  createLabel,
  triggerClassName = "h-8 rounded-lg px-2.5 text-sm hover:bg-muted",
}: {
  label: React.ReactNode;
  /** A short line at the top of the menu saying what picking does. */
  title?: string;
  options: Option[];
  value?: string;
  onPick: (value: string) => void;
  disabled?: boolean;
  align?: "start" | "end" | "center";
  side?: "top" | "bottom";
  /** Show a search box (and, with createLabel, let a new value be typed). */
  search?: string;
  createLabel?: (typed: string) => string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim();
  const shown = options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase()));
  const canCreate = !!createLabel && q.length > 0 && !options.some((o) => o.label.toLowerCase() === q.toLowerCase());

  const pick = (v: string) => {
    onPick(v);
    setOpen(false);
    setQuery("");
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery("");
      }}
    >
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          className={`inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${triggerClassName}`}
        >
          {label}
          <ChevronDown className="size-3.5 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent align={align} side={side} sideOffset={8} className="w-60 rounded-xl p-1.5">
        {title && <p className="px-2.5 pb-1 pt-1.5 text-xs text-muted-foreground">{title}</p>}
        {search !== undefined && (
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && canCreate) pick(q);
            }}
            placeholder={search}
            className="mb-1 w-full rounded-lg border border-primary bg-card px-2.5 py-1.5 text-sm outline-none ring-1 ring-primary"
          />
        )}
        <ul className="max-h-72 overflow-y-auto">
          {shown.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                onClick={() => pick(o.value)}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm hover:bg-muted"
              >
                <span className={`inline-flex items-center gap-2.5 ${value === o.value ? "font-semibold text-primary" : ""}`}>
                  {o.dot && <span className={`size-2 shrink-0 rounded-full ${o.dot}`} />}
                  {o.label}
                </span>
                {value === o.value && <Check className="size-4 text-primary" />}
              </button>
            </li>
          ))}
          {canCreate && (
            <li>
              <button
                type="button"
                onClick={() => pick(q)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-muted"
              >
                <Plus className="size-4 text-muted-foreground" /> {createLabel!(q)}
              </button>
            </li>
          )}
          {shown.length === 0 && !canCreate && (
            <li className="px-2.5 py-2 text-sm text-muted-foreground">Nothing matches.</li>
          )}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
