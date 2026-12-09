import { describe, expect, it } from "vitest";
import { CHAT_SYSTEM_PROMPT, estimateChatInputTokens, estimateTokens } from "../api";

describe("estimateTokens", () => {
  it("returns 0 for empty text", () => {
    expect(estimateTokens("")).toBe(0);
  });

  it("counts ASCII words", () => {
    expect(estimateTokens("hello world")).toBeGreaterThan(0);
  });

  it("counts CJK characters more heavily (~1.5 tokens each)", () => {
    expect(estimateTokens("你好")).toBe(3);
  });

  it("never returns a value below the byte floor", () => {
    const text = "one two three four five";
    expect(estimateTokens(text)).toBeGreaterThanOrEqual(Math.ceil(new TextEncoder().encode(text).length / 3.1) - 1);
  });
});

describe("estimateChatInputTokens", () => {
  it("returns 0 when there is no prompt or file", () => {
    expect(estimateChatInputTokens("", undefined, undefined)).toBe(0);
  });

  it("adds system-prompt overhead on top of the user content", () => {
    const base = estimateTokens("review this spec");
    const total = estimateChatInputTokens("review this spec");
    expect(total).toBeGreaterThan(base);
    expect(total).toBeGreaterThan(estimateTokens(CHAT_SYSTEM_PROMPT));
  });

  it("includes the file text when provided", () => {
    const withoutFile = estimateChatInputTokens("prompt");
    const withFile = estimateChatInputTokens("prompt", "some long spec text", "spec.md");
    expect(withFile).toBeGreaterThan(withoutFile);
  });
});
