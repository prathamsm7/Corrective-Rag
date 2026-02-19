import { openai } from "./config.js";
import { TavilySearch } from "@langchain/tavily";

const tool = new TavilySearch({
  maxResults: 5,
  topic: "general",
  includeAnswer: true,
});

export async function tavilySearch(question) {
  console.log("tavily search");

  const { results, query } = await tool.invoke({ query: question });

  const matches = results
    .map((r) => ({
      metadata: {
        content: r.content,
        source: r.url,
      },
    }))
    .filter((r) => r.metadata.content);

  return { matches };
}

export async function rewriteQuery(question) {
  const prompt = `
                  Rewrite the user question into a concise web search query.

                  Rules:
                  - Keep it between 6–14 words.
                  - If question implies recency (recent/latest/last week/month), add constraint like (last 30 days).
                  - Do NOT answer the question.
                  - Return JSON only.

                  Question:
                  ${question}

                  Output Format : 
                  {query:"What is RAG ?"}

                `;

  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0,
    messages: [
      { role: "system", content: "Return only valid JSON." },
      { role: "user", content: prompt },
    ],
  });

  return response.choices[0].message.content;
}
