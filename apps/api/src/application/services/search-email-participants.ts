import type { Prisma, PrismaClient } from "@prisma/client";
import { emailDirectionListWhere } from "@forgeops/shared";
import {
  extractAddressRecords,
  rankInboxParticipants,
  type InboxParticipant,
} from "@forgeops/shared/inbox-participant-match";
import { buildRecipientJsonContainsOr } from "./recipient-json-search.js";

export type InboxParticipantRole = "sender" | "recipient";

/**
 * Workspace-scoped EmailMessage participant autocomplete.
 * Incoming → distinct senders.
 * Sent → To/Cc/Bcc recipients on sent mail (same direction predicate as the Sent list,
 * including legacy null-direction rows from monitored mailboxes).
 */
export async function searchEmailParticipants(
  prisma: PrismaClient,
  input: {
    workspaceId: string;
    q: string;
    role: InboxParticipantRole;
    limit?: number;
    /** Monitored mailbox emails — required for Sent recipient suggestions (legacy null direction). */
    monitoredEmails?: string[];
  }
): Promise<InboxParticipant[]> {
  const q = input.q.trim();
  if (q.length < 1) return [];
  const limit = Math.min(Math.max(input.limit ?? 8, 1), 10);

  if (input.role === "recipient") {
    const monitored = (input.monitoredEmails ?? [])
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const directionWhere = emailDirectionListWhere({
      sentOnly: true,
      monitoredEmails: monitored,
    }) as Prisma.EmailMessageWhereInput;

    const recipientOr = buildRecipientJsonContainsOr(q);
    if (recipientOr.length === 0) return [];

    const rows = await prisma.emailMessage.findMany({
      where: {
        workspaceId: input.workspaceId,
        isArchived: false,
        AND: [directionWhere, { OR: recipientOr }],
      },
      select: { toAddresses: true, ccAddresses: true, bccAddresses: true },
      orderBy: { sentAt: "desc" },
      take: 60,
    });
    const candidates: InboxParticipant[] = [];
    for (const row of rows) {
      candidates.push(
        ...extractAddressRecords(row.toAddresses),
        ...extractAddressRecords(row.ccAddresses),
        ...extractAddressRecords(row.bccAddresses)
      );
    }
    return rankInboxParticipants(q, candidates, limit);
  }

  const rows = await prisma.emailMessage.findMany({
    where: {
      workspaceId: input.workspaceId,
      isArchived: false,
      OR: [
        { senderEmail: { contains: q, mode: "insensitive" } },
        { senderName: { contains: q, mode: "insensitive" } },
      ],
    },
    select: { senderEmail: true, senderName: true },
    orderBy: { sentAt: "desc" },
    take: 80,
  });
  return rankInboxParticipants(
    q,
    rows.map((r) => ({ email: r.senderEmail, name: r.senderName })),
    limit
  );
}
