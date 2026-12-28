export const CSV_FIELDS = [
  { value: "company", label: "Company" },
  { value: "contact_name", label: "Contact name" },
  { value: "title", label: "Title" },
  { value: "phone", label: "Phone" },
  { value: "website", label: "Website" },
  { value: "email", label: "Email" },
  { value: "location", label: "Location (City / State)" },
  { value: "notes", label: "Notes" },
] as const;

export type CsvField = (typeof CSV_FIELDS)[number]["value"];

export type CsvLeadInput = {
  company: string;
  contact_name: string | null;
  title: string | null;
  phone: string | null;
  website: string | null;
  email: string | null;
  location: string | null;
  notes: string | null;
};

const HEADER_MATCHES: Record<string, CsvField> = {
  practice: "company",
  "practice name": "company",
  company: "company",
  "company name": "company",
  business: "company",
  "business name": "company",
  doctor: "contact_name",
  "doctor owner": "contact_name",
  owner: "contact_name",
  contact: "contact_name",
  "contact name": "contact_name",
  "first name": "contact_name",
  "full name": "contact_name",
  title: "title",
  role: "title",
  "job title": "title",
  phone: "phone",
  "phone number": "phone",
  telephone: "phone",
  mobile: "phone",
  website: "website",
  site: "website",
  url: "website",
  web: "website",
  email: "email",
  "e mail": "email",
  "email address": "email",
  city: "location",
  state: "location",
  location: "location",
  address: "location",
  "city state": "location",
  notes: "notes",
  note: "notes",
  comments: "notes",
};

export function autoMatchCsvHeader(header: string): CsvField | "" {
  const key = header.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return HEADER_MATCHES[key] ?? HEADER_MATCHES[key.replace(/\s/g, "")] ?? "";
}

/** Parse comma-separated CSV, including quoted cells, escaped quotes and CRLF. */
export function parseCsv(text: string): string[][] {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  const finishRow = () => {
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
    row = [];
    field = "";
  };

  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"' && field.trim() === "") {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      finishRow();
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) finishRow();
  return rows;
}

export function buildCsvLead(row: string[], mapping: (CsvField | "")[]): CsvLeadInput | null {
  const values = new Map<CsvField, string[]>();
  for (let i = 0; i < mapping.length; i++) {
    const field = mapping[i];
    const value = (row[i] ?? "").trim();
    if (!field || !value) continue;
    values.set(field, [...(values.get(field) ?? []), value]);
  }

  const joined = (field: CsvField, separator = " ") => {
    const value = (values.get(field) ?? []).join(separator).trim();
    return value || null;
  };

  const company = joined("company");
  if (!company) return null;

  return {
    company,
    contact_name: joined("contact_name"),
    title: joined("title"),
    phone: joined("phone"),
    website: joined("website"),
    email: joined("email"),
    location: joined("location", ", "),
    notes: joined("notes", "\n"),
  };
}

export function normalizePhoneDigits(phone: string | null | undefined): string {
  return (phone ?? "").replace(/\D/g, "");
}

export function deduplicateCsvLeads(leads: CsvLeadInput[], existingPhoneDigits: Set<string>) {
  const seen = new Set(existingPhoneDigits);
  const toInsert: CsvLeadInput[] = [];
  let skippedDuplicates = 0;

  for (const lead of leads) {
    const digits = normalizePhoneDigits(lead.phone);
    if (digits && seen.has(digits)) {
      skippedDuplicates++;
      continue;
    }
    if (digits) seen.add(digits);
    toInsert.push(lead);
  }

  return { toInsert, skippedDuplicates };
}
