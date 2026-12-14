import type { FastifyInstance } from "fastify";
import { z } from "zod";

import {
  deleteComposeDraft,
  getComposeDraft,
  listComposeDrafts,
  upsertComposeDraft,
} from "../../../application/services/compose-drafts.js";
import { assertUserMaySendAsConnection } from "../../../application/services/sendable-mailbox.js";
import { requireWorkspaceMembership } from "../../../application/services/workspace-access.js";
import { getSessionFromRequest } from "../authentication.js";

const workspaceParams = z.object({
  workspaceId: z.string().min(1),
});

const draftParams = z.object({
  workspaceId: z.string().min(1),
  draftId: z.string().min(1),
});

const listQuery = z.object({
  inboxConnectionId: z.string().min(1).optional(),
});

const emailListSchema = z.array(z.string().email()).default([]);

function parseJsonArray(raw: unknown): unknown {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return raw;
}

async function requireSendCapableMembership(
  app: FastifyInstance,
  userId: string,
  workspaceId: string
) {
  const membership = await requireWorkspaceMembership(
    app.services.prisma,
    userId,
    workspaceId
  );
  if (!membership) return { error: { status: 403 as const, message: "Workspace access denied" } };
  const role = String(
    (membership as { workspaceRole?: string; role?: string }).workspaceRole ??
      (membership as { role?: string }).role ??
      ""
  ).toUpperCase();
  if (role === "VIEWER") {
    return {
      error: {
        status: 403 as const,
        message: "Viewers cannot manage email drafts.",
      },
    };
  }
  return { membership };
}

async function assertMailboxForDraft(
  app: FastifyInstance,
  workspaceId: string,
  connectionId: string,
  membership: { workspaceRole?: string | null; role?: string | null }
) {
  const connection = await app.services.prisma.inboxConnection.findFirst({
    where: { id: connectionId, workspaceId },
    select: {
      id: true,
      email: true,
      provider: true,
      status: true,
      encryptedRefreshToken: true,
      grantedScopes: true,
    },
  });
  if (!connection) {
    return { error: { status: 404 as const, message: "Mailbox not found" } };
  }
  const auth = assertUserMaySendAsConnection({
    workspaceRole: membership.workspaceRole ?? membership.role ?? null,
    connection: {
      email: connection.email,
      provider: connection.provider,
      status: connection.status,
      hasRefreshToken: Boolean(connection.encryptedRefreshToken),
      grantedScopes: connection.grantedScopes,
    },
  });
  if (!auth.ok) {
    return { error: { status: auth.statusCode, message: auth.message } };
  }
  return { connection };
}

export const registerComposeDraftRoutes = async (
  app: FastifyInstance
): Promise<void> => {
  app.get(
    "/api/v1/workspaces/:workspaceId/compose-drafts",
    async (request, reply) => {
      const params = workspaceParams.parse(request.params);
      const query = listQuery.parse(request.query);
      const session = await getSessionFromRequest(request);
      if (!session) {
        return reply.code(401).send({ message: "Authentication required" });
      }
      const access = await requireSendCapableMembership(
        app,
        session.userId,
        params.workspaceId
      );
      if ("error" in access && access.error) {
        return reply.code(access.error.status).send({ message: access.error.message });
      }

      const result = await listComposeDrafts({
        prisma: app.services.prisma,
        workspaceId: params.workspaceId,
        userId: session.userId,
        inboxConnectionId: query.inboxConnectionId ?? null,
      });
      return reply.send(result);
    }
  );

  app.get(
    "/api/v1/workspaces/:workspaceId/compose-drafts/:draftId",
    async (request, reply) => {
      const params = draftParams.parse(request.params);
      const session = await getSessionFromRequest(request);
      if (!session) {
        return reply.code(401).send({ message: "Authentication required" });
      }
      const access = await requireSendCapableMembership(
        app,
        session.userId,
        params.workspaceId
      );
      if ("error" in access && access.error) {
        return reply.code(access.error.status).send({ message: access.error.message });
      }

      const draft = await getComposeDraft({
        prisma: app.services.prisma,
        workspaceId: params.workspaceId,
        userId: session.userId,
        draftId: params.draftId,
      });
      if (!draft) {
        return reply.code(404).send({ message: "Draft not found" });
      }
      return reply.send({ draft });
    }
  );

  app.post(
    "/api/v1/workspaces/:workspaceId/compose-drafts",
    async (request, reply) => {
      const params = workspaceParams.parse(request.params);
      const session = await getSessionFromRequest(request);
      if (!session) {
        return reply.code(401).send({ message: "Authentication required" });
      }
      const access = await requireSendCapableMembership(
        app,
        session.userId,
        params.workspaceId
      );
      if ("error" in access && access.error) {
        return reply.code(access.error.status).send({ message: access.error.message });
      }

      const contentType = String(request.headers["content-type"] ?? "");
      let draftId: string | null = null;
      let inboxConnectionId = "";
      let to: string[] = [];
      let cc: string[] = [];
      let bcc: string[] = [];
      let subject = "";
      let bodyHtml = "";
      let businessTypeKey = "GENERAL";
      let existingAttachmentIds: string[] = [];
      let keepDraftAttachmentIds: string[] | null = null;
      const uploads: Array<{ filename: string; mimeType: string; data: Buffer }> = [];

      if (contentType.includes("multipart/form-data")) {
        const parts = request.parts();
        for await (const part of parts) {
          if (part.type === "file") {
            const chunks: Buffer[] = [];
            for await (const chunk of part.file) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
            uploads.push({
              filename: part.filename ?? "attachment",
              mimeType: part.mimetype || "application/octet-stream",
              data: Buffer.concat(chunks),
            });
            continue;
          }
          const value = String(part.value ?? "");
          switch (part.fieldname) {
            case "draftId":
              draftId = value || null;
              break;
            case "inboxConnectionId":
              inboxConnectionId = value;
              break;
            case "to":
              to = emailListSchema.parse(parseJsonArray(value));
              break;
            case "cc":
              cc = emailListSchema.parse(parseJsonArray(value));
              break;
            case "bcc":
              bcc = emailListSchema.parse(parseJsonArray(value));
              break;
            case "subject":
              subject = value;
              break;
            case "bodyHtml":
              bodyHtml = value;
              break;
            case "businessTypeKey":
              businessTypeKey = value || "GENERAL";
              break;
            case "existingAttachmentIds":
              existingAttachmentIds = z
                .array(z.string().min(1))
                .parse(parseJsonArray(value));
              break;
            case "keepDraftAttachmentIds":
              keepDraftAttachmentIds = z
                .array(z.string().min(1))
                .parse(parseJsonArray(value));
              break;
            default:
              break;
          }
        }
      } else {
        const body = z
          .object({
            draftId: z.string().min(1).optional().nullable(),
            inboxConnectionId: z.string().min(1),
            to: emailListSchema,
            cc: emailListSchema,
            bcc: emailListSchema,
            subject: z.string().default(""),
            bodyHtml: z.string().default(""),
            businessTypeKey: z.string().min(1).max(50).default("GENERAL"),
            existingAttachmentIds: z.array(z.string().min(1)).default([]),
            keepDraftAttachmentIds: z.array(z.string().min(1)).optional().nullable(),
          })
          .parse(request.body);
        draftId = body.draftId ?? null;
        inboxConnectionId = body.inboxConnectionId;
        to = body.to;
        cc = body.cc;
        bcc = body.bcc;
        subject = body.subject;
        bodyHtml = body.bodyHtml;
        businessTypeKey = body.businessTypeKey;
        existingAttachmentIds = body.existingAttachmentIds;
        keepDraftAttachmentIds = body.keepDraftAttachmentIds ?? null;
      }

      if (!inboxConnectionId) {
        return reply.code(400).send({ message: "inboxConnectionId is required" });
      }

      const mailbox = await assertMailboxForDraft(
        app,
        params.workspaceId,
        inboxConnectionId,
        access.membership as { workspaceRole?: string | null; role?: string | null }
      );
      if ("error" in mailbox && mailbox.error) {
        return reply.code(mailbox.error.status).send({ message: mailbox.error.message });
      }

      try {
        const draft = await upsertComposeDraft({
          prisma: app.services.prisma,
          storage: app.services.attachmentStorage,
          workspaceId: params.workspaceId,
          userId: session.userId,
          draftId,
          inboxConnectionId,
          to,
          cc,
          bcc,
          subject,
          bodyHtml,
          businessTypeKey,
          existingAttachmentIds,
          uploads,
          keepDraftAttachmentIds,
        });
        return reply.code(draftId ? 200 : 201).send({ draft });
      } catch (err) {
        const status =
          err && typeof err === "object" && "statusCode" in err
            ? Number((err as { statusCode: number }).statusCode)
            : 500;
        const message =
          err instanceof Error ? err.message : "Failed to save draft";
        return reply.code(status >= 400 && status < 600 ? status : 500).send({ message });
      }
    }
  );

  app.delete(
    "/api/v1/workspaces/:workspaceId/compose-drafts/:draftId",
    async (request, reply) => {
      const params = draftParams.parse(request.params);
      const session = await getSessionFromRequest(request);
      if (!session) {
        return reply.code(401).send({ message: "Authentication required" });
      }
      const access = await requireSendCapableMembership(
        app,
        session.userId,
        params.workspaceId
      );
      if ("error" in access && access.error) {
        return reply.code(access.error.status).send({ message: access.error.message });
      }

      const deleted = await deleteComposeDraft({
        prisma: app.services.prisma,
        storage: app.services.attachmentStorage,
        workspaceId: params.workspaceId,
        userId: session.userId,
        draftId: params.draftId,
      });
      if (!deleted) {
        return reply.code(404).send({ message: "Draft not found" });
      }
      return reply.send({ status: "deleted" });
    }
  );
};
