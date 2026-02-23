/**
 * 6️⃣ Corrective RAG with Ambiguous Answer Handling
 *
 * Flow:
 *   Query → Vector Retrieve → Refine → Evaluate
 *     ✅ correct   → Generate Answer (internal)
 *     ❌ incorrect → Rewrite → Web Search → Refine → Generate Answer (web)
 *     ⚠️ ambiguous → Rewrite → Web Search → Merge (internal + web) → Refine → Generate Answer (hybrid)
 */

import { retrieve, generateAnswer } from "./utils.js";
import { refineRetrievedDocsV2 } from "./refine.js";
import { evaluateRetrieval } from "./evaluator.js";
import { tavilySearch, rewriteQuery } from "./search.js";

export async function correctiveRAGV3(query) {
  // 1️⃣ Internal Retrieval
  const retrievalResult = await retrieve(query);
  console.log("🚀 ~ correctiveRAGV3 ~ retrievalResult structure:", {
    hasMatches: !!retrievalResult.matches,
    isArray: Array.isArray(retrievalResult),
    matchesCount: retrievalResult.matches?.length || (Array.isArray(retrievalResult) ? retrievalResult.length : 0),
    firstMatch: retrievalResult.matches?.[0] || retrievalResult[0] || null
  });

  // 2️⃣ Refine Internal Context
  const refinedInternal = await refineRetrievedDocsV2(query, retrievalResult);
  console.log("🚀 ~ correctiveRAGV3 ~ refinedInternal:", refinedInternal)

  // 3️⃣ Evaluate Internal Retrieval
  const evaluation = await evaluateRetrieval(query, refinedInternal);

  console.log("Evaluation:", evaluation);

  // ----------------------------------
  // ✅ CASE 1 — CORRECT
  // ----------------------------------
  // Note: evaluator returns lowercase, so we check for lowercase
  if (evaluation.verdict?.toLowerCase() === "correct") {
    const answer = await generateAnswer(query, [refinedInternal]);

    return {
      stage: "correct",
      source: "internal",
      answer,
    };
  }

  // ----------------------------------
  // ❌ CASE 2 — INCORRECT
  // ----------------------------------
  // Note: evaluator returns lowercase, so we check for lowercase
  if (evaluation.verdict?.toLowerCase() === "incorrect") {
    console.log("Internal failed → using web");

    const rewrittenQuery = await rewriteQuery(query);

    const webDocs = await tavilySearch(rewrittenQuery);

    const refinedWeb = await refineRetrievedDocsV2(query, webDocs);

    const answer = await generateAnswer(query, [refinedWeb]);

    return {
      stage: "web-only",
      source: "web",
      answer,
    };
  }

  // ----------------------------------
  // ⚠️ CASE 3 — AMBIGUOUS
  // ----------------------------------
  console.log("Ambiguous → combining internal + web");

  let rewrittenQuery = await rewriteQuery(query);
  rewrittenQuery = JSON.parse(rewrittenQuery);
  console.log("🚀 ~ correctiveRAGV3 ~ rewrittenQuery:", rewrittenQuery.query);

  const webDocs = await tavilySearch(rewrittenQuery.query);
  // console.log("🚀 ~ correctiveRAGV3 ~ webDocs:", webDocs);

  // 🔥 Merge both sources
  const mergedDocs = [...retrievalResult, ...webDocs.matches];

  const refinedHybrid = await refineRetrievedDocsV2(rewrittenQuery.query, {
    matches: mergedDocs,
  });

  const answer = await generateAnswer(rewrittenQuery.query, [refinedHybrid]);

  return {
    ...rewrittenQuery,
    stage: "hybrid",
    source: "internal+web",
    answer,
  };
}

// --- Run ---
let result = await correctiveRAGV3(
  "How does RAG reduce hallucinations in large language models?",
);
console.log(result);
