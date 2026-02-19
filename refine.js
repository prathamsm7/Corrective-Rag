import { openai } from "./config.js";

function splitIntoSentences(text) {
  return text
    .split(/(?<=[.?!])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function refineRetrievedDocs(query, retrievedDocs) {
  const docsArray = Array.isArray(retrievedDocs)
    ? retrievedDocs
    : retrievedDocs?.matches || [];

  if (!Array.isArray(docsArray)) {
    throw new Error("Invalid retrievedDocs format");
  }

  retrievedDocs = docsArray;
  console.log("🚀 ~ refineRetrievedDocs ~ retrievedDocs:", retrievedDocs);
  const allSentences = [];

  // 1️⃣ Break chunks into sentences
  for (const doc of retrievedDocs) {
    const sentences = splitIntoSentences(doc.metadata?.content || "");
    allSentences.push(...sentences);
  }

  // 2️⃣ Ask LLM to filter relevant sentences
  const prompt = `
          You are a retrieval evaluator.

          Given a user question and a list of sentences,
          return ONLY the sentences that are directly useful
          to answer the question.

          If none are useful, return an empty list.

          Question:
          ${query}

          Sentences:
          ${allSentences.map((s, i) => `${i + 1}. ${s}`).join("\n")}
`;

  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0,
    messages: [
      { role: "system", content: "You filter relevant knowledge." },
      { role: "user", content: prompt },
    ],
  });

  const refinedText = response.choices[0].message.content;

  return refinedText;
}

export async function refineRetrievedDocsV2(query, retrievalResult) {
  // 🔹 Upstash returns { matches: [...] }
  const matches = retrievalResult.matches || retrievalResult || [];

  // 1️⃣ Collect all sentences
  const allSentences = [];

  for (const match of matches) {
    const content = match.metadata?.content || "";
    const sentences = splitIntoSentences(content);
    allSentences.push(...sentences);
  }

  if (allSentences.length === 0) return "";

  // 2️⃣ Number them
  const numberedSentences = allSentences.map((s, i) => `${i}: ${s}`).join("\n");

  const prompt = `
You are a retrieval refinement assistant.

From the numbered sentences below,
select ONLY the sentence numbers that directly help answer the question.

Return STRICT JSON array like:
[0, 3, 5]

If none are relevant, return [].

Question:
${query}

Sentences:
${numberedSentences}
`;

  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0,
    messages: [
      { role: "system", content: "Return only valid JSON array." },
      { role: "user", content: prompt },
    ],
  });

  let indices = [];

  try {
    indices = JSON.parse(response.choices[0].message.content);
  } catch (err) {
    console.error("Failed to parse refinement output:", err);
    return "";
  }

  // 3️⃣ Map indices back to real sentences
  const refinedSentences = indices.map((i) => allSentences[i]).filter(Boolean);

  const refinedContext = refinedSentences.join("\n\n");

  return refinedContext;
}
