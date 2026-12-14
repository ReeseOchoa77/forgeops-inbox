# ForgeOps Attachment Clipboard

Application-wide, additive attachment clipboard for collecting ForgeOps-stored email attachments and attaching them to outbound mail.

## Architecture

| Concern | Approach |
|---------|----------|
| State | Client-side refs only (`CopiedAttachmentRef`) — never binaries |
| Persistence | **Browser `localStorage`** key `forgeops.attachmentClipboard.v2` (survives refresh and new browser sessions on the same device) |
| Scope | Filtered by `workspaceId` (+ optional `userId` on each ref) |
| Server | No clipboard table; send path re-authorizes via `existingAttachmentIds` → `resolveExistingOutboundAttachments` |
| OS clipboard | Independent — Cmd/Ctrl+V only attaches when `pasteArmed` |

**Not** shared across devices or browsers. Switching tenants/workspaces filters items by `workspaceId`.

## UX surfaces

- **Copy / Copy all** on email attachment lists (`AttachmentActionMenu`) — always additive, dedupe by `attachmentId`
- **Header indicator** (`AttachmentClipboardIndicator`) — count badge + panel (remove one / clear with confirm)
- **Compose** — “Upload from computer” + “Attach from clipboard” selection picker (`ComposeClipboardPicker`)

Attaching or clearing the clipboard does **not** delete S3 objects, source email attachments, draft/composition attachments, or sent mail.

## Reversibility

Remove or redesign the header indicator and `Forced` UI without changing send/storage contracts; core helpers live in `apps/web/src/attachment-clipboard.ts`.
