import type { Prisma } from "@prisma/client";

export type RecipientJsonField = "toAddresses" | "ccAddresses" | "bccAddresses";

const DEFAULT_FIELDS: RecipientJsonField[] = [
  "toAddresses",
  "ccAddresses",
  "bccAddresses",
];

/**
 * Prisma JsonFilter.string_contains is case-sensitive on Postgres.
 * Emails are usually stored lowercase; display names are often Title Case.
 * Expand a small set of case folds so Sent recipient search matches Business quality.
 */
export function expandSearchCaseVariants(term: string): string[] {
  const t = term.trim();
  if (!t) return [];
  const lower = t.toLowerCase();
  const upper = t.toUpperCase();
  const title = lower.replace(/(^|[\s\-_.@+])(\S)/g, (_m, sep: string, ch: string) => {
    return `${sep}${ch.toUpperCase()}`;
  });
  const capitalized = lower.length > 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
  return Array.from(new Set([t, lower, upper, title, capitalized]));
}

/** OR clauses: any recipient JSON field contains any case variant of `term`. */
export function buildRecipientJsonContainsOr(
  term: string,
  fields: RecipientJsonField[] = DEFAULT_FIELDS
): Prisma.EmailMessageWhereInput[] {
  const variants = expandSearchCaseVariants(term);
  if (variants.length === 0 || fields.length === 0) return [];
  const out: Prisma.EmailMessageWhereInput[] = [];
  for (const v of variants) {
    for (const field of fields) {
      out.push({ [field]: { string_contains: v } } as Prisma.EmailMessageWhereInput);
    }
  }
  return out;
}

/**
 * Exact email chip match against To/Cc/Bcc JSON.
 * Prefer lowercase (ingest norm); also try original for legacy mixed-case rows.
 */
export function buildRecipientEmailEqualsOr(
  emails: string[]
): Prisma.EmailMessageWhereInput[] {
  const out: Prisma.EmailMessageWhereInput[] = [];
  for (const email of emails) {
    const variants = Array.from(new Set([email, email.toLowerCase()]));
    for (const v of variants) {
      out.push({ toAddresses: { string_contains: v } });
      out.push({ ccAddresses: { string_contains: v } });
      out.push({ bccAddresses: { string_contains: v } });
    }
  }
  return out;
}
