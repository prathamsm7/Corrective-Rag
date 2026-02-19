import { openai } from "./config.js";

export async function evaluateRetrieval(query, refinedContext) {
  if (!refinedContext || refinedContext.trim().length === 0) {
    return {
      verdict: "incorrect",
      confidence: 0,
    };
  }

  const prompt = `
You are a retrieval evaluator.

Given a question and retrieved context,
classify the retrieval into one of 3 categories:

1. "correct" → Context fully supports answering the question.
2. "ambiguous" → Context partially relevant but incomplete.
3. "incorrect" → Context not relevant or insufficient.

Return STRICT JSON in this format:

{
  "verdict": "correct" | "ambiguous" | "incorrect",
  "confidence": number (0 to 1)
}

Question:
${query}

Context:
${refinedContext}
`;

  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0,
    messages: [
      { role: "system", content: "Return only valid JSON." },
      { role: "user", content: prompt },
    ],
  });

  try {
    return JSON.parse(response.choices[0].message.content);
  } catch {
    return {
      verdict: "ambiguous",
      confidence: 0.5,
    };
  }
}
