/**
 * 1️⃣ Basic RAG
 *
 * Flow:
 *   Query → Vector Retrieve → Generate Answer
 */

import { retrieve, generateAnswer } from "./utils.js";

export async function basicRAG(query) {
  const retrievalResult = await retrieve(query);

  const context = retrievalResult.map((r) => {
    return r.metadata?.content;
  });

  const answer = await generateAnswer(query, context);

  return {
    context,
    answer,
  };
}

// --- Run ---
let result = await basicRAG("Gen AI relation with dl, ml and AI");
console.log(result);
