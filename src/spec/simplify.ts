/**
 * Token-lean spec: strips everything a reasoning model does not need to derive test scenarios
 * (images, base64, HTML/CSS, fonts, PDF metadata/xref noise, page numbers, repeated lines).
 */
export function simplifySpec(raw: string): { text: string; before: number; after: number } {
  let t = raw.replace(/\r\n?/g, "\n");
  t = t.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ");
  t = t.replace(/<svg[\s\S]*?<\/svg>/gi, " ");
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, ""); // markdown images
  t = t.replace(/<img[^>]*>/gi, "");
  t = t.replace(/data:[a-z\/+.-]+;base64,[A-Za-z0-9+\/=]{40,}/gi, "");
  t = t.replace(/<\/?[a-z][^>]*>/gi, " "); // remaining html tags (inline styles/fonts included)
  t = t.replace(/\[([^\]]+)\]\((?:https?:|mailto:|#)[^)]*\)/g, "$1"); // links -> label
  const noise =
    /^\s*(%PDF|%%EOF|xref|trailer|startxref|endobj|obj\b|stream|endstream|\/(Producer|Creator|CreationDate|ModDate|Title|Author|Keywords|Subject|Font|FontName|BaseFont|Type|Filter|Length|ProcSet|Resources|MediaBox|XObject)\b|<<|>>|(Producer|Creator|CreationDate|ModDate|Author|Keywords|PDF version|Page size|Encrypted|Tagged|Optimized)\s*:|font-family|font-size|font-weight|color\s*:|background)/i;
  const seen = new Map<string, number>();
  const out: string[] = [];
  for (let line of t.split("\n")) {
    line = line.replace(/[ \t ]+/g, " ").trim();
    if (!line) continue;
    if (noise.test(line)) continue;
    if (/^\d{1,3}$/.test(line)) continue; // lone page numbers / slide counters
    if (/^[-_=*~•·.\s]{3,}$/.test(line)) continue; // separators
    const n = (seen.get(line) ?? 0) + 1;
    seen.set(line, n);
    if (n > 2 && line.length < 80) continue; // running headers/footers repeated on every page
    out.push(line);
  }
  const text = out.join("\n").replace(/\n{3,}/g, "\n\n");
  return { text, before: raw.length, after: text.length };
}
