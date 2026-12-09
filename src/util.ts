import fs from "node:fs/promises";
import { config } from "./config.js";

const quiet = process.env.PO_QUIET === "1";

export async function readSpec(): Promise<string> {
  return fs.readFile(config.specFile, "utf8");
}

export function log(msg: string): void {
  if (quiet) return;
  console.log(msg);
}

export function fmtMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = Math.round(ms / 100) / 10;
  return `${s}s`;
}

const TOKEN_RE = /[\u3000-\u9fff\uac00-\ud7af]|[\p{L}]+|[0-9]+|\n|[^\s\p{L}0-9]/gu;
const ASCII_WORD_RE = /^[A-Za-z]+$/;

/**
 * Conservative BPE-aware token estimator tuned for multilingual, Markdown, and numeric specs.
 * Applies a UTF-8 byte floor so accented text and dense punctuation are not undercounted.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  let tokens = 0;
  for (const match of text.matchAll(TOKEN_RE)) {
    const tok = match[0];
    const code = tok.charCodeAt(0);
    if (code >= 0x3000) {
      tokens += 1.5;
    } else if (tok === "\n") {
      tokens += 0.6;
    } else if (ASCII_WORD_RE.test(tok)) {
      tokens += tok.length <= 4 ? 1 : Math.ceil(tok.length / 3.8);
    } else if (/^\p{L}+$/u.test(tok)) {
      tokens += Math.max(1, Math.ceil(tok.length / 2.6));
    } else if (/^[0-9]+$/.test(tok)) {
      tokens += Math.ceil(tok.length / 2);
    } else {
      tokens += 0.85;
    }
  }
  const byteFloor = Buffer.byteLength(text, "utf8") / 3.1;
  return Math.ceil(Math.max(tokens, byteFloor));
}
