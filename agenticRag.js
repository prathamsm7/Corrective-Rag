/**
 * Agentic RAG System - Based on Corrective RAG Pattern
 *
 * Flow:
 *   1. internal_retrieval → refine_documents → evaluate_retrieval → [route]
 *
 *   Routing (verdict from evaluate_retrieval):
 *      CORRECT   → generate_answer (internal refined context)
 *      INCORRECT → rewrite_query → web_search → refine_documents → generate_answer
 *      AMBIGUOUS → rewrite_query → web_search → merge_results → refine_documents → generate_answer
 */

import "dotenv/config";
import * as z from "zod";
import { createAgent, tool } from "langchain";
import { tavilySearch, rewriteQuery } from "./search.js";
import { generateAnswer, retrieve } from "./utils.js";
import { refineRetrievedDocsV2 } from "./refine.js";
import { evaluateRetrieval } from "./evaluator.js";

// ─────────────────────────────────────────────────────────
// Tool 1 – Internal Retrieval
// ─────────────────────────────────────────────────────────
const internalRetrieval = tool(
  async ({ query }) => {
    console.log("🔍 Internal retrieval for:", query);
    const retrievalResult = await retrieve(query);
    const matches = retrievalResult?.matches || retrievalResult || [];

    // Preserve the original structure with metadata wrapper for refineRetrievedDocsV2
    return JSON.stringify({
      success: matches.length > 0,
      matches: matches.map((m) => ({
        metadata: {
          content: m.metadata?.content || "",
        },
        score: m.score || 0,
      })),
    });
  },
  {
    name: "internal_retrieval",
    description:
      "STEP 1: Search internal vector DB for relevant documents. Always call this FIRST.",
    schema: z.object({
      query: z.string().describe("The search query"),
    }),
  },
);

// ─────────────────────────────────────────────────────────
// Tool 2 – Refine Documents
// ─────────────────────────────────────────────────────────
const refineDocuments = tool(
  async ({ query, retrievalResultJson }) => {
    console.log("✨ Refining documents for:", query);
    try {
      const retrievalResult = JSON.parse(retrievalResultJson);
      const matches = retrievalResult.matches || [];

      if (matches.length === 0) {
        return "";
      }

      // Ensure correct structure - handle cases where content might be at top level
      const formattedMatches = matches.map((m) => {
        if (m.content && !m.metadata) {
          return {
            metadata: { content: m.content },
            score: m.score || 0,
          };
        }
        return m;
      });

      const refinedContext = await refineRetrievedDocsV2(
        query,
        { matches: formattedMatches },
      );
      return refinedContext || "";
    } catch (error) {
      return "";
    }
  },
  {
    name: "refine_documents",
    description:
      "STEP 2: Refine retrieved documents. Call this after internal_retrieval OR after web_search. May return empty string — that is OK. ⚠️ IMPORTANT: After calling this tool with internal_retrieval results, you MUST call evaluate_retrieval next. Do NOT skip to generate_answer or web_search.",
    schema: z.object({
      query: z.string().describe("The user query"),
      retrievalResultJson: z
        .string()
        .describe("JSON string of retrieval results"),
    }),
  },
);

// ─────────────────────────────────────────────────────────
// Tool 3 – Evaluate Retrieval Quality
// ─────────────────────────────────────────────────────────
const evaluateRetrievalQuality = tool(
  async ({ query, refinedContext }) => {
    console.log("📊 Evaluating retrieval quality...");
    const evaluation = await evaluateRetrieval(query, refinedContext);
    console.log("🚀 ~ evaluation:", evaluation);

    return JSON.stringify({
      verdict: (evaluation.verdict || "incorrect").toUpperCase(),
      confidence: evaluation.confidence || 0,
    });
  },
  {
    name: "evaluate_retrieval",
    description:
      "STEP 3: Evaluate whether the refined context is sufficient. ⚠️ MANDATORY AND REQUIRED — You MUST call this IMMEDIATELY after EVERY refine_documents call on internal results. DO NOT skip this step. DO NOT call any other tool before this. Even if refinedContext is empty string, you MUST still call this tool. This tool returns verdict: CORRECT | INCORRECT | AMBIGUOUS. You cannot proceed to web_search or generate_answer without calling this tool first.",
    schema: z.object({
      query: z.string().describe("The user query"),
      refinedContext: z
        .string()
        .describe(
          "The refined context from refine_documents. Can be empty string — you MUST still call this tool even if empty.",
        ),
    }),
  },
);

// ─────────────────────────────────────────────────────────
// Tool 4 – Rewrite Query
// ─────────────────────────────────────────────────────────
const rewriteQueryForWeb = tool(
  async ({ query }) => {
    console.log("✏️ Rewriting query for web search:", query);
    const rewritten = await rewriteQuery(query);
    try {
      const parsed = JSON.parse(rewritten);
      return parsed.query || query;
    } catch {
      return rewritten || query;
    }
  },
  {
    name: "rewrite_query",
    description:
      "STEP 4 (when verdict ≠ CORRECT): Rewrite the query for optimized web search. Call this before web_search.",
    schema: z.object({
      query: z.string().describe("The original query to rewrite"),
    }),
  },
);

// ─────────────────────────────────────────────────────────
// Tool 5 – Web Search
// ─────────────────────────────────────────────────────────
const webSearch = tool(
  async ({ query }) => {
    console.log("🌐 Web search for:", query);
    const webResults = await tavilySearch(query);

    if (!webResults?.matches?.length) {
      return JSON.stringify({ success: false, matches: [] });
    }

    return JSON.stringify({
      success: true,
      matches: webResults.matches.map((m) => ({
        content: m.metadata?.content || "",
        source: m.metadata?.source || "",
      })),
    });
  },
  {
    name: "web_search",
    description:
      "STEP 5 (when verdict ≠ CORRECT): Search the web. ⚠️ DO NOT call this tool until you have FIRST called evaluate_retrieval and received a verdict. This tool can ONLY be called after evaluate_retrieval returns INCORRECT or AMBIGUOUS verdict, and AFTER rewrite_query.",
    schema: z.object({
      query: z.string().describe("The rewritten web search query"),
    }),
  },
);

// ─────────────────────────────────────────────────────────
// Tool 6 – Merge Results (AMBIGUOUS only)
// ─────────────────────────────────────────────────────────
const mergeResults = tool(
  async ({ internalResultsJson, webResultsJson }) => {
    console.log("🔀 Merging internal and web results...");
    try {
      const internal = JSON.parse(internalResultsJson);
      const web = JSON.parse(webResultsJson);
      const mergedMatches = [
        ...(internal.matches || []),
        ...(web.matches || []),
      ];
      return JSON.stringify({
        success: true,
        matches: mergedMatches,
        source: "internal+web",
      });
    } catch (error) {
      return JSON.stringify({ success: false, matches: [] });
    }
  },
  {
    name: "merge_results",
    description:
      "STEP 6 (AMBIGUOUS path only): Merge the original internal retrieval results with web search results. Use the raw internal_retrieval JSON (not the refined one) and web_search JSON.",
    schema: z.object({
      internalResultsJson: z
        .string()
        .describe("Raw JSON from internal_retrieval"),
      webResultsJson: z.string().describe("JSON from web_search"),
    }),
  },
);

// ─────────────────────────────────────────────────────────
// Tool 7 – Generate Final Answer
// ─────────────────────────────────────────────────────────
const generateFinalAnswer = tool(
  async ({ query, context }) => {
    console.log("💬 Generating final answer...");
    const contextArray = Array.isArray(context) ? context : [context];
    const answer = await generateAnswer(query, contextArray);
    return answer;
  },
  {
    name: "generate_answer",
    description:
      "FINAL STEP: Generate the answer from the provided context. ⚠️ DO NOT call this tool until you have FIRST called evaluate_retrieval and received a verdict. This tool can ONLY be called after evaluate_retrieval has been called and routing is complete based on the verdict.",
    schema: z.object({
      query: z.string().describe("The user's original query"),
      context: z.string().describe("The refined context to answer from"),
    }),
  },
);

// ─────────────────────────────────────────────────────────
// Agent
// ─────────────────────────────────────────────────────────
const agent = createAgent({
  model: "gpt-4o-mini",
  tools: [
    internalRetrieval,
    refineDocuments,
    evaluateRetrievalQuality,
    rewriteQueryForWeb,
    webSearch,
    mergeResults,
    generateFinalAnswer,
  ],
  prompt: `You are a Corrective RAG agent. You MUST follow these steps in STRICT ORDER with NO EXCEPTIONS. DO NOT skip any steps. DO NOT try to be "smart" and skip evaluation.

            ═══════════════════════════════════════════════════════
            MANDATORY SEQUENTIAL WORKFLOW - NO EXCEPTIONS
            ═══════════════════════════════════════════════════════

            STEP 1 → Call internal_retrieval(query)
                    Save the full JSON result as [INTERNAL_JSON].
                    You MUST call this first.

            STEP 2 → Call refine_documents(query, [INTERNAL_JSON])
                    Save the result as [REFINED_CONTEXT].
                    ⚠️ Even if [REFINED_CONTEXT] is empty, you MUST proceed to Step 3.
                    ⚠️ DO NOT skip Step 3 under any circumstances.

            STEP 3 → ⚠️⚠️⚠️ MANDATORY: Call evaluate_retrieval(query, [REFINED_CONTEXT]) ⚠️⚠️⚠️
                    ⚠️ THIS IS NOT OPTIONAL. YOU MUST CALL THIS TOOL.
                    ⚠️ DO NOT call any other tool before this step.
                    Save the returned verdict as [VERDICT].
                    The verdict will be: "CORRECT", "INCORRECT", or "AMBIGUOUS".

            STEP 4 → Route based on [VERDICT]:

                VERDICT = "CORRECT"
                Call generate_answer(query, [REFINED_CONTEXT])      
                DONE.                                               

            VERDICT = "INCORRECT"
                4a. Call rewrite_query(query) → [WEB_QUERY]        
                4b. Call web_search([WEB_QUERY]) → [WEB_JSON]      
                4c. Call refine_documents(query, [WEB_JSON])        
                    → [WEB_REFINED]                               
                4d. Call generate_answer(query, [WEB_REFINED])      
                DONE.                                               
            

            VERDICT = "AMBIGUOUS" 
                4a. Call rewrite_query(query) → [WEB_QUERY]        
                4b. Call web_search([WEB_QUERY]) → [WEB_JSON]      
                4c. Call merge_results([INTERNAL_JSON], [WEB_JSON]) 
                    → [MERGED_JSON]                               
                4d. Call refine_documents(query, [MERGED_JSON])     
                    → [MERGED_REFINED]                            
                4e. Call generate_answer(query, [MERGED_REFINED])   
                DONE.                                               

            ═══════════════════════════════════════════════════════
            CRITICAL RULES - VIOLATION WILL CAUSE FAILURE
            ═══════════════════════════════════════════════════════

            1. Steps 1 → 2 → 3 MUST be executed in that EXACT order. NO EXCEPTIONS.
            2. evaluate_retrieval MUST be called after refine_documents. ALWAYS.
            3. web_search is NEVER called before evaluate_retrieval. NEVER.
            4. generate_answer is NEVER called before evaluate_retrieval. NEVER.
            5. You cannot skip Step 3 for any reason, including empty context.
            6. The workflow is: internal_retrieval → refine_documents → evaluate_retrieval → [route based on verdict]

            REMEMBER: After calling refine_documents, your NEXT tool call MUST be evaluate_retrieval. There is no alternative path.`,
});

// ─────────────────────────────────────────────────────────
// Run
// ─────────────────────────────────────────────────────────
const result = await agent.invoke({
  messages: [
    {
      role: "user",
      content: "How does RAG differ from fine-tuning in knowledge integration?",
    },
  ],
});

if (result.messages?.length > 0) {
  const lastMessage = result.messages[result.messages.length - 1];
  console.log("\n" + "=".repeat(60));
  console.log("FINAL ANSWER:");
  console.log("=".repeat(60));
  console.log(lastMessage.content);
  console.log("=".repeat(60));
} else {
  console.log("Result:", result);
}
