import { describe, expect, it } from "vitest";
import {
  buildRecipientEmailEqualsOr,
  buildRecipientJsonContainsOr,
  expandSearchCaseVariants,
} from "../application/services/recipient-json-search.js";

describe("recipient JSON search helpers", () => {
  it("expands case folds for Title Case name matching", () => {
    const variants = expandSearchCaseVariants("connor");
    expect(variants).toEqual(
      expect.arrayContaining(["connor", "CONNOR", "Connor"])
    );
  });

  it("builds To/Cc/Bcc string_contains OR for free-text", () => {
    const or = buildRecipientJsonContainsOr("Turner");
    const serialized = JSON.stringify(or);
    expect(serialized).toContain("toAddresses");
    expect(serialized).toContain("ccAddresses");
    expect(serialized).toContain("bccAddresses");
    expect(serialized).toContain("Turner");
    expect(serialized).toContain("turner");
    expect(or.length).toBeGreaterThanOrEqual(9);
  });

  it("builds email chip predicates including lowercase", () => {
    const or = buildRecipientEmailEqualsOr(["Person@Builder.COM"]);
    const serialized = JSON.stringify(or);
    expect(serialized).toContain("person@builder.com");
    expect(serialized).toContain("toAddresses");
    expect(serialized).toContain("bccAddresses");
  });
});
