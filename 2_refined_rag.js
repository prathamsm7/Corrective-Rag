/**
 * 2️⃣ Refined RAG
 *
 * Flow:
 *   Query → Vector Retrieve → Refine (sentence-level filter) → Generate Answer
 */

import { retrieve, generateAnswer } from "./utils.js";
import { refineRetrievedDocs } from "./refine.js";

export async function refinedRAG(query) {
  const retrievalResult = await retrieve(query);

  const matches = retrievalResult;

  // 1️⃣ Refinement
  const refinedContext = await refineRetrievedDocs(query, matches);

  // 2️⃣ Generate using refined context
  const answer = await generateAnswer(query, [refinedContext]);

  return {
    refinedContext,
    answer,
  };
}

// --- Run ---
// let result = await refinedRAG("common applications of Gen AI");
// console.log(result);
