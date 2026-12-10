import { chatOpenRouter } from "../src/llm/openrouter.js";
const r = await chatOpenRouter("Reply with JSON only.", 'Return {"ok":true,"n":3}', { maxTokens: 800 });
console.log(r.model, r.content);
