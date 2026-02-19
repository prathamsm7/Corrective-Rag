/**
 * 5️⃣ Corrective RAG with Query Rewrite
 *
 * Flow:
 *   Query → Vector Retrieve → Refine → Evaluate
 *     ✅ correct   → Generate Answer
 *     ⚠️ ambiguous → (falls through to rewrite)
 *     ❌ incorrect → Rewrite Query → Web Search → Refine → Generate Answer
 */

import { retrieve, generateAnswer } from "./utils.js";
import { refineRetrievedDocs, refineRetrievedDocsV2 } from "./refine.js";
import { evaluateRetrieval } from "./evaluator.js";
import { tavilySearch, rewriteQuery } from "./search.js";

export async function correctiveRAGwithRewrite(query) {
  const retrievalResult = await retrieve(query);

  const refinedContext = await refineRetrievedDocsV2(query, retrievalResult);

  const evaluation = await evaluateRetrieval(query, refinedContext);
  console.log("🚀 ~ correctiveRAGwithRewrite ~ evaluation:", evaluation);

  if (evaluation.verdict === "correct") {
    const answer = await generateAnswer(query, [refinedContext]);

    return {
      stage: "correct",
      answer,
    };
  }

  if (evaluation.verdict === "ambiguous") {
    console.log("Context partially relevant");
  }

  // ❌ INCORRECT → Rewrite → Web → Refine → Generate
  console.log("Rewriting query...");
  const webQuery = await rewriteQuery(query);

  console.log("Web Query:", webQuery);

  const webDocs = await tavilySearch(webQuery);

  const refinedWebContext = await refineRetrievedDocs(query, webDocs);

  const finalAnswer = await generateAnswer(query, [refinedWebContext]);

  return {
    stage: "web-search",
    rewrittenQuery: webQuery,
    answer: finalAnswer,
  };
}

// --- Run ---
let result = await correctiveRAGwithRewrite("multi head?");
console.log(result);
