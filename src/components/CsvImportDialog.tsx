import { useMemo, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, FileUp, Upload } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CSV_FIELDS, autoMatchCsvHeader, buildCsvLead, parseCsv, type CsvField, type CsvLeadInput } from "@/lib/csv-import";
import { importCsvLeads } from "@/lib/csv-import.functions";
import { tbilisiTodayISO } from "@/lib/tbilisi";

function defaultBatchName(): string {
  const date = new Date(`${tbilisiTodayISO()}T12:00:00Z`);
  const formatted = date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return `Batch – ${formatted}`;
}

export function CsvImportDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<(CsvField | "")[]>([]);
  const [batch, setBatch] = useState(defaultBatchName);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ added: number; skippedDuplicates: number } | null>(null);
  const runImport = useServerFn(importCsvLeads);

  const preparedLeads = useMemo(
    () => rows.map((row) => buildCsvLead(row, mapping)).filter((lead): lead is CsvLeadInput => lead !== null),
    [rows, mapping],
  );
  const invalidRows = rows.length - preparedLeads.length;

  const importMut = useMutation({
    mutationFn: async () => runImport({ data: { batch: batch.trim(), leads: preparedLeads } }),
    onSuccess: (data) => {
      setResult(data);
      setError("");
      onImported();
    },
    onError: (e: Error) => setError(e.message),
  });

  const reset = () => {
    setFileName("");
    setHeaders([]);
    setRows([]);
    setMapping([]);
    setBatch(defaultBatchName());
    setError("");
    setResult(null);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    setResult(null);
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Please choose a .csv file.");
      return;
    }
    try {
      const parsed = parseCsv(await file.text());
      const headerRow = parsed[0];
      if (!headerRow || parsed.length < 2) {
        setError("The CSV needs a header row and at least one lead row.");
        return;
      }
      setFileName(file.name);
      setHeaders(headerRow.map((header) => header.trim()));
      setRows(parsed.slice(1));
      setMapping(headerRow.map(autoMatchCsvHeader));
      setBatch(defaultBatchName());
    } catch {
      setError("Could not read that CSV file.");
    }
  };

  const setField = (index: number, field: CsvField | "") => {
    setMapping((current) => current.map((value, i) => (i === index ? field : value)));
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto bg-card">
        <DialogHeader>
          <DialogTitle>Import leads from CSV</DialogTitle>
          <DialogDescription>Upload a CSV, check the first 10 rows, and match its columns to lead fields.</DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border border-dashed border-border bg-muted/20 p-5 text-center">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            aria-label="CSV file"
            className="hidden"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              void handleFile(file);
              e.currentTarget.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 bg-primary text-primary-foreground rounded-md px-4 py-2 text-sm font-semibold"
          >
            <FileUp className="size-4" /> {fileName ? "Choose a different CSV" : "Choose CSV file"}
          </button>
          {fileName && <p className="mt-2 text-xs text-muted-foreground">{fileName} · {rows.length} rows</p>}
        </div>

        {headers.length > 0 && (
          <>
            <section>
              <h3 className="text-sm font-semibold mb-3">Column mapping</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {headers.map((header, index) => (
                  <label key={`${header}-${index}`} className="text-xs text-muted-foreground">
                    <span className="block mb-1 truncate" title={header}>{header || `Column ${index + 1}`}</span>
                    <select
                      value={mapping[index] ?? ""}
                      onChange={(e) => setField(index, e.target.value as CsvField | "")}
                      className="w-full bg-input border border-border rounded-md px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
                    >
                      <option value="">Don't import this column</option>
                      {CSV_FIELDS.map((field) => <option key={field.value} value={field.value}>{field.label}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">City and State can both map to Location; they’ll be combined with a comma.</p>
            </section>

            <section>
              <h3 className="text-sm font-semibold mb-2">Preview · first 10 rows</h3>
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full min-w-[700px] text-xs">
                  <thead className="bg-muted/40 text-left text-muted-foreground">
                    <tr>{headers.map((header, index) => <th key={`${header}-${index}`} className="px-3 py-2 whitespace-nowrap">{header || `Column ${index + 1}`}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rows.slice(0, 10).map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {headers.map((_, columnIndex) => <td key={columnIndex} className="max-w-52 truncate px-3 py-2" title={row[columnIndex] ?? ""}>{row[columnIndex] || "—"}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <label className="block text-sm font-medium">
              Batch name
              <input
                value={batch}
                onChange={(e) => setBatch(e.target.value)}
                className="mt-1.5 w-full bg-input border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:border-primary"
                placeholder="Batch – Dec 28, 2026"
              />
            </label>
            <p className="text-xs text-muted-foreground">
              {preparedLeads.length} lead{preparedLeads.length === 1 ? "" : "s"} ready to import.
              {invalidRows > 0 ? ` ${invalidRows} row${invalidRows === 1 ? "" : "s"} without a company will be skipped.` : ""}
            </p>
          </>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {result && (
          <div role="status" className="flex items-center gap-2 rounded-lg bg-success/10 border border-success/30 px-3 py-2.5 text-sm text-success">
            <CheckCircle2 className="size-4 shrink-0" />
            {result.added} added, {result.skippedDuplicates} skipped as duplicates
          </div>
        )}

        <DialogFooter className="gap-2">
          <button type="button" onClick={() => handleOpenChange(false)} className="rounded-md border border-border px-4 py-2 text-sm font-semibold">
            {result ? "Done" : "Cancel"}
          </button>
          {headers.length > 0 && (
            <button
              type="button"
              onClick={() => importMut.mutate()}
              disabled={importMut.isPending || preparedLeads.length === 0 || !batch.trim() || !!result}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              <Upload className="size-4" />
              {importMut.isPending ? "Importing…" : result ? "Import complete" : `Import ${preparedLeads.length} leads`}
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
