import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

function readSrc(rel: string): string {
  return readFileSync(join(here, rel), "utf8");
}

describe("compose drafts architecture", () => {
  it("registers ForgeOps draft routes (not provider draft sync)", () => {
    const server = readSrc("../interfaces/http/server.ts");
    expect(server).toContain("registerComposeDraftRoutes");
    const route = readSrc("../interfaces/http/routes/compose-drafts.route.ts");
    expect(route).toContain("/compose-drafts");
    expect(route).not.toContain("gmail.googleapis.com/gmail/v1/users/me/drafts");
  });

  it("send path can consume composeDraftId then delete draft", () => {
    const send = readSrc("../interfaces/http/routes/send.route.ts");
    expect(send).toContain("composeDraftId");
    expect(send).toContain("deleteComposeDraft");
    expect(send).toContain("loadDraftOutboundAttachments");
  });

  it("schema defines EmailComposeDraft separate from EmailDirection", () => {
    const schema = readFileSync(
      join(here, "../../../../packages/db/prisma/schema.prisma"),
      "utf8"
    );
    expect(schema).toContain("model EmailComposeDraft");
    expect(schema).toContain("model EmailComposeDraftAttachment");
    const directionBlock = schema.match(/enum EmailDirection \{[^}]+\}/)?.[0] ?? "";
    expect(directionBlock).toContain("RECEIVED");
    expect(directionBlock).toContain("SENT");
    expect(directionBlock).not.toContain("DRAFT");
  });
});
