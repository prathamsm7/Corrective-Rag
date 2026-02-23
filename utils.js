import { openai } from "./config.js";
import { vectorIndex } from "./config.js";
import { v4 as uuid } from "uuid";

import fs from "fs";
import path from "path";
import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

export async function embed(text) {
  const response = await openai.embeddings.create({
    model: "text-embedding-3-small",
    input: text,
  });

  return response.data[0].embedding;
}

function cleanChunk(text) {
  return text
    .replace(/[^\x00-\x7F]/g, " ") // remove non-ascii
    .replace(/\n+/g, " ") // remove line breaks
    .replace(/\s+/g, " ") // collapse whitespace
    .replace(/Page\s+\d+/gi, "") // remove page numbers
    .replace(/^\s+|\s+$/g, "") // trim
    .trim();
}

export async function loadPDFDirectory(dirPath) {
  const files = fs.readdirSync(dirPath);
  const pdfFiles = files.filter((file) => file.endsWith(".pdf"));

  const documents = [];

  for (const file of pdfFiles) {
    const filePath = path.join(dirPath, file);
    const loader = new PDFLoader(filePath);
    const docs = await loader.load();
    documents.push(...docs);
  }

  return documents;
}

export async function chunkDocuments(docs) {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 900,
    chunkOverlap: 150,
  });

  const chunks = [];

  for (const doc of docs) {
    const split = await splitter.splitText(doc.pageContent);

    for (let chunk of split) {
      chunk = cleanChunk(chunk);

      chunks.push(chunk);
    }
  }

  console.log(`Valid chunks: ${chunks.length}`);
  return chunks;
}

export async function ingestDocuments(docs) {
  for (const doc of docs) {
    const embedding = await embed(doc);

    await vectorIndex.upsert({
      id: uuid(),
      vector: embedding,
      metadata: {
        content: doc,
      },
    });
  }

  console.log("Documents ingested successfully.");
}

export async function retrieve(query, topK = 3) {
  const queryEmbedding = await embed(query);

  const result = await vectorIndex.query({
    vector: queryEmbedding,
    topK: topK,
    includeMetadata: true,
  });

  return result;
}

export async function generateAnswer(query, context) {
  const systemPrompt = `Answer only from the context. If not in context, say you don't know.`;

  const userPrompt = `
                        User Question: ${query} "\n"
                        Context: ${context.join("\n\n")}
                    `;

  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  });

  return response.choices[0].message.content;
}

export async function loadDocs() {
  console.log("loading docs");

  let docs = await loadPDFDirectory("./docs");
  console.log("docs loaded", docs.length);
  let chunks = await chunkDocuments(docs);
  console.log("docs chunked", chunks.length);
  ingestDocuments(chunks);
  console.log("docs ingested");
}

// loadDocs();
