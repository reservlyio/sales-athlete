import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { deduplicateCsvLeads, normalizePhoneDigits } from "@/lib/csv-import";

const CsvLeadSchema = z.object({
  company: z.string().trim().min(1),
  contact_name: z.string().nullable(),
  title: z.string().nullable(),
  phone: z.string().nullable(),
  website: z.string().nullable(),
  email: z.string().nullable(),
  location: z.string().nullable(),
  notes: z.string().nullable(),
});

export const importCsvLeads = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        batch: z.string().trim().min(1).max(120),
        leads: z.array(CsvLeadSchema).max(10000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    // Read every lead, including archived rows, so a phone can never be re-imported.
    const existingPhoneDigits = new Set<string>();
    const PAGE = 1000;
    for (let from = 0; ; from += PAGE) {
      const { data: existing, error } = await context.supabase
        .from("leads")
        .select("id,phone")
        .not("phone", "is", null)
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      for (const lead of existing ?? []) {
        const digits = normalizePhoneDigits(lead.phone);
        if (digits) existingPhoneDigits.add(digits);
      }
      if (!existing || existing.length < PAGE) break;
    }

    const { toInsert, skippedDuplicates } = deduplicateCsvLeads(data.leads, existingPhoneDigits);
    const CHUNK = 500;
    for (let i = 0; i < toInsert.length; i += CHUNK) {
      const slice = toInsert.slice(i, i + CHUNK).map((lead) => ({
        ...lead,
        batch: data.batch,
        deal_stage: "new_lead",
        called: false,
      }));
      const { error } = await context.supabase.from("leads").insert(slice);
      if (error) throw new Error(error.message);
    }

    return { added: toInsert.length, skippedDuplicates };
  });
