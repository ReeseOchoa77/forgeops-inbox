import type { Prisma } from "@prisma/client";
import { buildRecipientJsonContainsOr } from "./recipient-json-search.js";

export type UnifiedInboxSearchOptions = {
  /**
   * all — sender + recipients + content (default; Business / general).
   * recipient — To/Cc/Bcc + content only (Sent tab: avoid matching our own From).
   * sender — sender + content only (reserved; unused by UI).
   */
  participantMode?: "all" | "sender" | "recipient";
};

/**
 * Unified Inbox search OR predicate.
 *
 * Matches ANY of: (optional) sender name/email, To/Cc/Bcc JSON, subject, snippet,
 * bodyText, normalized cleanTextBody.
 *
 * Composed by callers with AND against other Inbox filters (including sentOnly).
 */
export function buildUnifiedInboxSearchOr(
  term: string,
  opts?: UnifiedInboxSearchOptions
): Prisma.EmailMessageWhereInput {
  const q = term.trim();
  if (!q) return {};

  const mode = opts?.participantMode ?? "all";
  const or: Prisma.EmailMessageWhereInput[] = [
    { subject: { contains: q, mode: "insensitive" } },
    { snippet: { contains: q, mode: "insensitive" } },
    { bodyText: { contains: q, mode: "insensitive" } },
    {
      normalizedEmail: {
        is: {
          cleanTextBody: { contains: q, mode: "insensitive" },
        },
      },
    },
  ];

  if (mode === "all" || mode === "sender") {
    or.push(
      { senderEmail: { contains: q, mode: "insensitive" } },
      { senderName: { contains: q, mode: "insensitive" } }
    );
  }

  if (mode === "all" || mode === "recipient") {
    or.push(...buildRecipientJsonContainsOr(q));
  }

  return { OR: or };
}
