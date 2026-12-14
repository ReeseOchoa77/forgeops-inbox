import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { PrismaClient } from "@prisma/client";
import type { AttachmentStorage } from "../../infrastructure/storage/attachment-storage.js";
import {
  OUTLOOK_SIMPLE_ATTACHMENT_MAX_BYTES,
  sanitizeOutboundFilename,
  validateOutboundUpload,
} from "./outbound-attachments.js";

export type ComposeDraftAddress = string;

export type ComposeDraftListItem = {
  id: string;
  inboxConnectionId: string;
  fromEmail: string;
  fromDisplayName: string | null;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  snippet: string;
  businessTypeKey: string;
  hasAttachments: boolean;
  attachmentCount: number;
  updatedAt: string;
  createdAt: string;
};

export type ComposeDraftDetail = ComposeDraftListItem & {
  bodyHtml: string;
  existingAttachmentIds: string[];
  existingAttachments: Array<{
    id: string;
    filename: string;
    sizeBytes: number;
    mimeType: string;
  }>;
  draftAttachments: Array<{
    id: string;
    filename: string;
    sizeBytes: number;
    mimeType: string;
  }>;
};

function localStorageRoot(): string {
  return (
    process.env.ATTACHMENT_STORAGE_PATH?.trim() ||
    resolve(process.cwd(), "data", "attachments")
  );
}

function asEmailList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => (typeof v === "string" ? v.trim().toLowerCase() : ""))
    .filter((v) => v.includes("@"));
}

function snippetFromHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

async function deleteStoredObject(input: {
  storage: AttachmentStorage;
  storageKey: string;
}): Promise<void> {
  try {
    if (input.storage.configured) {
      await input.storage.delete(input.storageKey);
      return;
    }
  } catch {
    /* fall through to local */
  }
  const fullPath = join(localStorageRoot(), input.storageKey);
  if (existsSync(fullPath)) {
    try {
      unlinkSync(fullPath);
    } catch {
      /* ignore */
    }
  }
}

export async function storeComposeDraftUpload(input: {
  storage: AttachmentStorage;
  workspaceId: string;
  draftId: string;
  filename: string;
  mimeType: string;
  data: Buffer;
}): Promise<{
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  checksum: string;
}> {
  const validated = validateOutboundUpload({
    filename: input.filename,
    sizeBytes: input.data.length,
    maxBytes: OUTLOOK_SIMPLE_ATTACHMENT_MAX_BYTES,
  });
  if (!validated.ok) {
    throw Object.assign(new Error(validated.message), { statusCode: 400 });
  }
  const id = randomBytes(12).toString("hex");
  const sanitized = sanitizeOutboundFilename(validated.filename);
  const storageKey = `compose-drafts/${input.workspaceId}/${input.draftId}/${id}/${sanitized}`;
  const checksum = createHash("sha256").update(input.data).digest("hex");
  const mimeType = input.mimeType || "application/octet-stream";

  if (input.storage.configured) {
    await input.storage.upload(storageKey, input.data, mimeType);
  } else {
    const fullPath = join(localStorageRoot(), storageKey);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, input.data);
  }

  return {
    id,
    filename: validated.filename,
    mimeType,
    sizeBytes: input.data.length,
    storageKey,
    checksum,
  };
}

function presentListItem(row: {
  id: string;
  inboxConnectionId: string;
  toAddresses: unknown;
  ccAddresses: unknown;
  bccAddresses: unknown;
  subject: string;
  bodyHtml: string;
  businessTypeKey: string;
  existingAttachmentIds: string[];
  updatedAt: Date;
  createdAt: Date;
  inboxConnection: { email: string; displayName: string | null };
  _count: { attachments: number };
}): ComposeDraftListItem {
  const attCount = row._count.attachments + row.existingAttachmentIds.length;
  return {
    id: row.id,
    inboxConnectionId: row.inboxConnectionId,
    fromEmail: row.inboxConnection.email,
    fromDisplayName: row.inboxConnection.displayName,
    to: asEmailList(row.toAddresses),
    cc: asEmailList(row.ccAddresses),
    bcc: asEmailList(row.bccAddresses),
    subject: row.subject,
    snippet: snippetFromHtml(row.bodyHtml),
    businessTypeKey: row.businessTypeKey,
    hasAttachments: attCount > 0,
    attachmentCount: attCount,
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listComposeDrafts(input: {
  prisma: PrismaClient;
  workspaceId: string;
  userId: string;
  inboxConnectionId?: string | null;
}): Promise<{ drafts: ComposeDraftListItem[]; total: number }> {
  const where = {
    workspaceId: input.workspaceId,
    userId: input.userId,
    ...(input.inboxConnectionId
      ? { inboxConnectionId: input.inboxConnectionId }
      : {}),
  };
  const [rows, total] = await Promise.all([
    input.prisma.emailComposeDraft.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      include: {
        inboxConnection: { select: { email: true, displayName: true } },
        _count: { select: { attachments: true } },
      },
    }),
    input.prisma.emailComposeDraft.count({ where }),
  ]);
  return { drafts: rows.map(presentListItem), total };
}

export async function getComposeDraft(input: {
  prisma: PrismaClient;
  workspaceId: string;
  userId: string;
  draftId: string;
}): Promise<ComposeDraftDetail | null> {
  const row = await input.prisma.emailComposeDraft.findFirst({
    where: {
      id: input.draftId,
      workspaceId: input.workspaceId,
      userId: input.userId,
    },
    include: {
      inboxConnection: { select: { email: true, displayName: true } },
      attachments: {
        select: {
          id: true,
          filename: true,
          sizeBytes: true,
          mimeType: true,
        },
      },
      _count: { select: { attachments: true } },
    },
  });
  if (!row) return null;

  const existingAttachments =
    row.existingAttachmentIds.length > 0
      ? await input.prisma.emailAttachment.findMany({
          where: {
            workspaceId: input.workspaceId,
            id: { in: row.existingAttachmentIds },
            isInline: false,
            uploadStatus: "UPLOADED",
          },
          select: {
            id: true,
            filename: true,
            sizeBytes: true,
            mimeType: true,
          },
        })
      : [];

  const list = presentListItem(row);
  return {
    ...list,
    bodyHtml: row.bodyHtml,
    existingAttachmentIds: row.existingAttachmentIds,
    existingAttachments,
    draftAttachments: row.attachments,
  };
}

export async function upsertComposeDraft(input: {
  prisma: PrismaClient;
  storage: AttachmentStorage;
  workspaceId: string;
  userId: string;
  draftId?: string | null;
  inboxConnectionId: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  bodyHtml: string;
  businessTypeKey: string;
  existingAttachmentIds: string[];
  uploads: Array<{ filename: string; mimeType: string; data: Buffer }>;
  /** Draft attachment IDs to keep when updating; omitted keeps all. */
  keepDraftAttachmentIds?: string[] | null;
}): Promise<ComposeDraftDetail> {
  const connection = await input.prisma.inboxConnection.findFirst({
    where: {
      id: input.inboxConnectionId,
      workspaceId: input.workspaceId,
    },
    select: { id: true },
  });
  if (!connection) {
    throw Object.assign(new Error("Mailbox not found"), { statusCode: 404 });
  }

  if (input.existingAttachmentIds.length > 0) {
    const found = await input.prisma.emailAttachment.count({
      where: {
        workspaceId: input.workspaceId,
        id: { in: input.existingAttachmentIds },
        isInline: false,
        uploadStatus: "UPLOADED",
      },
    });
    if (found !== new Set(input.existingAttachmentIds).size) {
      throw Object.assign(
        new Error("One or more attachments were not found or are not available"),
        { statusCode: 404 }
      );
    }
  }

  let draftId = input.draftId ?? null;
  if (draftId) {
    const existing = await input.prisma.emailComposeDraft.findFirst({
      where: {
        id: draftId,
        workspaceId: input.workspaceId,
        userId: input.userId,
      },
      select: { id: true },
    });
    if (!existing) {
      throw Object.assign(new Error("Draft not found"), { statusCode: 404 });
    }
    await input.prisma.emailComposeDraft.update({
      where: { id: draftId },
      data: {
        inboxConnectionId: input.inboxConnectionId,
        toAddresses: input.to,
        ccAddresses: input.cc,
        bccAddresses: input.bcc,
        subject: input.subject,
        bodyHtml: input.bodyHtml,
        businessTypeKey: input.businessTypeKey || "GENERAL",
        existingAttachmentIds: [...new Set(input.existingAttachmentIds)],
      },
    });
  } else {
    const created = await input.prisma.emailComposeDraft.create({
      data: {
        workspaceId: input.workspaceId,
        userId: input.userId,
        inboxConnectionId: input.inboxConnectionId,
        toAddresses: input.to,
        ccAddresses: input.cc,
        bccAddresses: input.bcc,
        subject: input.subject,
        bodyHtml: input.bodyHtml,
        businessTypeKey: input.businessTypeKey || "GENERAL",
        existingAttachmentIds: [...new Set(input.existingAttachmentIds)],
      },
      select: { id: true },
    });
    draftId = created.id;
  }

  if (input.keepDraftAttachmentIds) {
    const keep = new Set(input.keepDraftAttachmentIds);
    const toRemove = await input.prisma.emailComposeDraftAttachment.findMany({
      where: { draftId, workspaceId: input.workspaceId, id: { notIn: [...keep] } },
      select: { id: true, storageKey: true },
    });
    for (const att of toRemove) {
      await deleteStoredObject({ storage: input.storage, storageKey: att.storageKey });
    }
    if (toRemove.length > 0) {
      await input.prisma.emailComposeDraftAttachment.deleteMany({
        where: { id: { in: toRemove.map((a) => a.id) }, workspaceId: input.workspaceId },
      });
    }
  }

  for (const upload of input.uploads) {
    const stored = await storeComposeDraftUpload({
      storage: input.storage,
      workspaceId: input.workspaceId,
      draftId,
      filename: upload.filename,
      mimeType: upload.mimeType,
      data: upload.data,
    });
    await input.prisma.emailComposeDraftAttachment.create({
      data: {
        id: stored.id,
        draftId,
        workspaceId: input.workspaceId,
        filename: stored.filename,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        storageKey: stored.storageKey,
        checksum: stored.checksum,
      },
    });
  }

  const detail = await getComposeDraft({
    prisma: input.prisma,
    workspaceId: input.workspaceId,
    userId: input.userId,
    draftId,
  });
  if (!detail) {
    throw Object.assign(new Error("Draft save failed"), { statusCode: 500 });
  }
  return detail;
}

export async function deleteComposeDraft(input: {
  prisma: PrismaClient;
  storage: AttachmentStorage;
  workspaceId: string;
  userId: string;
  draftId: string;
}): Promise<boolean> {
  const row = await input.prisma.emailComposeDraft.findFirst({
    where: {
      id: input.draftId,
      workspaceId: input.workspaceId,
      userId: input.userId,
    },
    include: {
      attachments: { select: { storageKey: true } },
    },
  });
  if (!row) return false;

  for (const att of row.attachments) {
    await deleteStoredObject({ storage: input.storage, storageKey: att.storageKey });
  }
  await input.prisma.emailComposeDraft.delete({ where: { id: row.id } });
  return true;
}

export async function loadDraftOutboundAttachments(input: {
  prisma: PrismaClient;
  storage: AttachmentStorage;
  workspaceId: string;
  userId: string;
  draftId: string;
}): Promise<Array<{ filename: string; mimeType: string; data: Buffer }>> {
  const draft = await input.prisma.emailComposeDraft.findFirst({
    where: {
      id: input.draftId,
      workspaceId: input.workspaceId,
      userId: input.userId,
    },
    include: {
      attachments: true,
    },
  });
  if (!draft) {
    throw Object.assign(new Error("Draft not found"), { statusCode: 404 });
  }

  const { readStoredAttachmentBytes } = await import("./outbound-attachments.js");
  const out: Array<{ filename: string; mimeType: string; data: Buffer }> = [];
  for (const att of draft.attachments) {
    const data = await readStoredAttachmentBytes({
      storage: input.storage,
      storageKey: att.storageKey,
    });
    out.push({
      filename: att.filename,
      mimeType: att.mimeType,
      data,
    });
  }
  return out;
}
