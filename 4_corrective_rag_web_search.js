/**
 * 4️⃣ Corrective RAG with Web Search
 *
 * Flow:
 *   Query → Vector Retrieve → Refine → Evaluate
 *     ✅ correct   → Generate Answer (from vector DB)
 *     ⚠️ ambiguous → Generate Answer (from partial vector DB context)
 *     ❌ incorrect → Web Search → Refine Web Results → Generate Answer
 */

import { retrieve, generateAnswer } from "./utils.js";
import { refineRetrievedDocsV2 } from "./refine.js";
import { evaluateRetrieval } from "./evaluator.js";
import { tavilySearch } from "./search.js";

export async function correctiveRAGV2(query) {
  // 1️⃣ Vector Retrieval
  const retrievalResult = await retrieve(query);

  // 2️⃣ Refinement
  const refinedContext = await refineRetrievedDocsV2(query, retrievalResult);

  // 3️⃣ Evaluation
  const evaluation = await evaluateRetrieval(query, refinedContext);

  console.log("Evaluation:", evaluation);

  // ✅ CASE 1 — Correct
  if (evaluation.verdict === "correct") {
    const answer = await generateAnswer(query, [refinedContext]);

    return {
      stage: "correct",
      source: "vector-db",
      answer,
    };
  }

  // ⚠️ CASE 2 — Ambiguous
  if (evaluation.verdict === "ambiguous") {
    const answer = await generateAnswer(query, [refinedContext]);

    return {
      stage: "ambiguous",
      source: "vector-db-partial",
      answer,
    };
  }

  // ❌ CASE 3 — Incorrect → Web Search
  console.log("Triggering Tavily Web Search...");

  const webResults = await tavilySearch(query);

  // 🔥 IMPORTANT: Pass webResults directly
  const refinedWebContext = await refineRetrievedDocsV2(query, webResults);

  const finalAnswer = await generateAnswer(query, [refinedWebContext]);

  return {
    stage: "web-corrected",
    source: "web-search",
    answer: finalAnswer,
  };
}

// --- Run ---
let result = await correctiveRAGV2(
  "How does RAG reduce hallucinations in large language models?",
);
console.log(result);
