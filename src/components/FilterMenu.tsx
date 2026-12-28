import { useMemo, useState } from "react";
import { ChevronLeft, ListFilter, Plus, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type FilterOption = { value: string; label: string; dot?: string };
export type FilterField = {
  key: string;
  label: string;
  icon: LucideIcon;
  options: FilterOption[];
  /** The value that means "no filter". */
  empty: string;
};

type Props = {
  fields: FilterField[];
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  onClear: () => void;
};

/** A Notion-style filter: one button opens "Filter by…", each pick becomes a chip. */
export function FilterMenu({ fields, values, onChange, onClear }: Props) {
  const active = fields.filter((f) => values[f.key] !== f.empty);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {active.map((f) => (
        <FilterChip key={f.key} field={f} value={values[f.key]} onChange={(v) => onChange(f.key, v)} />
      ))}
      <FieldPicker
        fields={fields}
        onPick={(key, value) => onChange(key, value)}
        trigger={
          active.length === 0 ? (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ListFilter className="size-4" /> Filter
            </button>
          ) : (
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Plus className="size-4" /> Filter
            </button>
          )
        }
      />
      {active.length > 0 && (
        <button
          type="button"
          onClick={onClear}
          className="rounded-lg px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          Clear
        </button>
      )}
    </div>
  );
}

function FieldPicker({
  fields,
  onPick,
  trigger,
}: {
  fields: FilterField[];
  onPick: (key: string, value: string) => void;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [field, setField] = useState<FilterField | null>(null);
  const [query, setQuery] = useState("");

  const reset = () => {
    setField(null);
    setQuery("");
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="w-64 rounded-xl p-1.5">
        {field ? (
          <OptionList
            field={field}
            query={query}
            setQuery={setQuery}
            onBack={reset}
            onPick={(v) => {
              onPick(field.key, v);
              setOpen(false);
              reset();
            }}
          />
        ) : (
          <>
            <p className="px-2.5 pb-1 pt-1.5 text-xs text-muted-foreground">Show only leads by</p>
            <SearchBox value={query} onChange={setQuery} placeholder="Search fields" />
            <ul className="mt-1 max-h-72 overflow-y-auto">
              {fields
                .filter((f) => f.label.toLowerCase().includes(query.toLowerCase()))
                .map((f) => (
                  <li key={f.key}>
                    <button
                      type="button"
                      onClick={() => {
                        setField(f);
                        setQuery("");
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-muted"
                    >
                      <f.icon className="size-4 text-muted-foreground" /> {f.label}
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

function FilterChip({
  field,
  value,
  onChange,
}: {
  field: FilterField;
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const opt = field.options.find((o) => o.value === value);
  const label = opt?.label ?? value;

  return (
    <span className="inline-flex items-center rounded-lg border border-primary/30 bg-secondary text-sm text-secondary-foreground">
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setQuery("");
        }}
      >
        <PopoverTrigger asChild>
          <button type="button" className="inline-flex items-center gap-1.5 py-1.5 pl-2.5 pr-1">
            <field.icon className="size-3.5" />
            <span>
              {field.label}:{" "}
              <b className="inline-flex items-center gap-1.5 font-semibold">
                {opt?.dot && <span className={`size-2 rounded-full ${opt.dot}`} />}
                {label}
              </b>
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 rounded-xl p-1.5">
          <OptionList
            field={field}
            query={query}
            setQuery={setQuery}
            current={value}
            onPick={(v) => {
              onChange(v);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      <button
        type="button"
        aria-label={`Remove ${field.label} filter`}
        onClick={() => onChange(field.empty)}
        className="mr-1 rounded-md p-1 hover:bg-primary/10"
      >
        <X className="size-3.5" />
      </button>
    </span>
  );
}

function OptionList({
  field,
  query,
  setQuery,
  current,
  onBack,
  onPick,
}: {
  field: FilterField;
  query: string;
  setQuery: (v: string) => void;
  current?: string;
  onBack?: () => void;
  onPick: (v: string) => void;
}) {
  const options = useMemo(
    () => field.options.filter((o) => o.label.toLowerCase().includes(query.toLowerCase())),
    [field.options, query],
  );
  return (
    <>
      <div className="flex items-center gap-1 px-1 pb-1 pt-0.5 text-xs font-semibold text-muted-foreground">
        {onBack && (
          <button type="button" onClick={onBack} aria-label="Back" className="rounded-md p-0.5 hover:bg-muted">
            <ChevronLeft className="size-4" />
          </button>
        )}
        <field.icon className="size-3.5" /> {field.label}
      </div>
      {field.options.length > 6 && <SearchBox value={query} onChange={setQuery} placeholder={`Search ${field.label.toLowerCase()}…`} />}
      <ul className="mt-1 max-h-72 overflow-y-auto">
        {options.length === 0 && <li className="px-2.5 py-2 text-sm text-muted-foreground">Nothing matches.</li>}
        {options.map((o) => (
          <li key={o.value}>
            <button
              type="button"
              onClick={() => onPick(o.value)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-muted ${
                current === o.value ? "font-semibold text-primary" : ""
              }`}
            >
              {o.dot && <span className={`size-2 shrink-0 rounded-full ${o.dot}`} />}
              {o.label}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <input
      autoFocus
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full rounded-lg border border-primary bg-card px-2.5 py-1.5 text-sm outline-none ring-1 ring-primary"
    />
  );
}
