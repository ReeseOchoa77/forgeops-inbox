# Compose Email — unfinished composition vs saved drafts

## Concepts

| Concept | Storage | Appears in Drafts folder? | Created by |
|--------|---------|---------------------------|------------|
| **Unfinished composition** | Browser `localStorage` (`compose-session`) scoped by workspace + user | No | Closing Compose (X) or navigating away while composing |
| **Saved draft** | Postgres `EmailComposeDraft` (+ optional `EmailComposeDraftAttachment`) | Yes | Explicit **Save as Draft** |

Closing the composer never creates a saved draft.

## Provider sync

ForgeOps drafts are **not** synchronized with Gmail or Outlook draft folders.

Outbound send still uses the mailbox provider APIs. Saved drafts are ForgeOps-owned until Send succeeds, at which point the draft row is deleted and a normal Sent `EmailMessage` may be persisted.

No new OAuth scopes are required for draft CRUD.

## Unfinished persistence

- Key: `forgeops:compose:compose-session:v1:{workspaceId}:{userId}`
- Stores HTML body, recipients, subject, type, mailbox id, attachment **references** (IDs + metadata)
- Never stores OAuth tokens or File binaries
- New local file picks do not survive full page refresh until Save as Draft uploads them

## Saved draft API

- `GET /api/v1/workspaces/:workspaceId/compose-drafts`
- `GET /api/v1/workspaces/:workspaceId/compose-drafts/:draftId`
- `POST /api/v1/workspaces/:workspaceId/compose-drafts` (create/update; multipart for new files)
- `DELETE /api/v1/workspaces/:workspaceId/compose-drafts/:draftId`

Authorization: workspace membership (non-VIEWER) + send-capable From mailbox. Drafts are private to `userId`.

## Close / save / discard / send

- **Close (X)** — hide composer; keep unfinished session (not a Drafts-folder draft); reopening Compose restores it
- **Minimize** — collapse to resume bar; keep state
- **Discard** — confirm if meaningful content; clear unfinished session; close
- **Save as Draft** — upsert server draft (appears in Drafts); clear unfinished + blank the composer so a new email can be written; composer stays open; refresh Drafts count
- **Send** — send via existing provider path; on success clear unfinished + delete linked draft; close composer
