-- ForgeOps-managed email compose drafts (not provider-synced).

CREATE TABLE IF NOT EXISTS "EmailComposeDraft" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "inboxConnectionId" TEXT NOT NULL,
    "toAddresses" JSONB NOT NULL DEFAULT '[]',
    "ccAddresses" JSONB NOT NULL DEFAULT '[]',
    "bccAddresses" JSONB NOT NULL DEFAULT '[]',
    "subject" TEXT NOT NULL DEFAULT '',
    "bodyHtml" TEXT NOT NULL DEFAULT '',
    "businessTypeKey" TEXT NOT NULL DEFAULT 'GENERAL',
    "existingAttachmentIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailComposeDraft_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EmailComposeDraftAttachment" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "checksum" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailComposeDraftAttachment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "EmailComposeDraft_workspaceId_userId_updatedAt_idx"
  ON "EmailComposeDraft"("workspaceId", "userId", "updatedAt");

CREATE INDEX IF NOT EXISTS "EmailComposeDraft_workspaceId_inboxConnectionId_updatedAt_idx"
  ON "EmailComposeDraft"("workspaceId", "inboxConnectionId", "updatedAt");

CREATE INDEX IF NOT EXISTS "EmailComposeDraft_userId_updatedAt_idx"
  ON "EmailComposeDraft"("userId", "updatedAt");

CREATE INDEX IF NOT EXISTS "EmailComposeDraftAttachment_draftId_idx"
  ON "EmailComposeDraftAttachment"("draftId");

CREATE INDEX IF NOT EXISTS "EmailComposeDraftAttachment_workspaceId_draftId_idx"
  ON "EmailComposeDraftAttachment"("workspaceId", "draftId");

CREATE UNIQUE INDEX IF NOT EXISTS "EmailComposeDraftAttachment_workspaceId_storageKey_key"
  ON "EmailComposeDraftAttachment"("workspaceId", "storageKey");

ALTER TABLE "EmailComposeDraft"
  ADD CONSTRAINT "EmailComposeDraft_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EmailComposeDraft"
  ADD CONSTRAINT "EmailComposeDraft_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EmailComposeDraft"
  ADD CONSTRAINT "EmailComposeDraft_inboxConnectionId_fkey"
  FOREIGN KEY ("inboxConnectionId") REFERENCES "InboxConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EmailComposeDraftAttachment"
  ADD CONSTRAINT "EmailComposeDraftAttachment_draftId_fkey"
  FOREIGN KEY ("draftId") REFERENCES "EmailComposeDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EmailComposeDraftAttachment"
  ADD CONSTRAINT "EmailComposeDraftAttachment_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
