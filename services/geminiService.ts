import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.API_KEY || ''; 

/**
 * Generates a study summary or glossary based on the unit titles and a sample of content.
 * We don't send ALL content to avoid token limits and latency, just titles and intro text if possible.
 */
export async function generateAiEnhancement(moduleTitle: string, unitsTextSummary: string): Promise<string> {
  if (!apiKey) {
    console.warn("No API Key found for Gemini.");
    return "<h2>AI Summary Unavailable</h2><p>Please configure your API Key to generate summaries.</p>";
  }

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    const prompt = `
      I am preparing for the Microsoft DP-700 exam (Fabric Data Engineer).
      I have a learning module titled: "${moduleTitle}".
      The units in this module cover the following topics/content snippets:
      ${unitsTextSummary}

      Please generate a concise "Study Cheat Sheet" in HTML format that I can append to my study PDF.
      Include:
      1. A 3-sentence Executive Summary of what this module teaches.
      2. A list of 5-7 Key Concepts/Terminologies mentioned or implied by these titles (e.g., Lakehouse, Dataflow Gen2, Spark).
      3. A "Exam Tip" section with 3 bullets on what to focus on for the certification.

      Format as clean HTML with <h2>, <h3>, <ul>, <li>, <p> tags. 
      Do not use markdown blocks. Just raw HTML.
      Style it with simple inline styles for a professional look (e.g. style="color: #2563eb" for headers).
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });

    return response.text || '';
  } catch (error) {
    console.error("Gemini generation failed:", error);
    return `<div class="p-4 border border-red-500 rounded"><h3>AI Generation Failed</h3><p>Could not generate summary at this time.</p></div>`;
  }
}