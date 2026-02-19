/**
 * 3️⃣ Corrective RAG (Basic)
 *
 * Flow:
 *   Query → Vector Retrieve → Refine → Evaluate
 *     ✅ correct   → Generate Answer
 *     ⚠️ ambiguous → Return "retry" message
 *     ❌ incorrect → Return "needs external search" message
 */

import { retrieve, generateAnswer } from "./utils.js";
import { refineRetrievedDocsV2 } from "./refine.js";
import { evaluateRetrieval } from "./evaluator.js";

export async function correctiveRAG(query) {
  const retrievalResult = await retrieve(query);

  const refinedContext = await refineRetrievedDocsV2(query, retrievalResult);

  const evaluation = await evaluateRetrieval(query, refinedContext);

  console.log("Evaluation:", evaluation);

  if (evaluation.verdict === "correct") {
    const answer = await generateAnswer(query, [refinedContext]);

    return {
      stage: "correct",
      refinedContext,
      answer,
    };
  }

  if (evaluation.verdict === "ambiguous") {
    return {
      stage: "ambiguous",
      message: "Context partially relevant. Retry retrieval.",
    };
  }

  return {
    stage: "incorrect",
    message: "Context insufficient. Needs external search.",
  };
}

// --- Run ---
// ambiguous -   "What trade-offs exist between retrieval-based models and fine-tuned models??",
// "How does RAG reduce hallucinations in large language models?",

let result = await correctiveRAG("Hyde rag");
console.log(result);
