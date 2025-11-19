import OpenAI from "openai";
import dotenv from "dotenv";

dotenv.config();

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function analyzeProject(repo) {
  const prompt = `
  You are an expert technical analyst. Analyze this GitHub repository to extract portfolio-ready details.
  
  Repo Name: ${repo.name}
  Description: ${repo.description}
  Language: ${repo.language}
  Topics: ${repo.topics.join(", ")}
  Readme Snippet: ${repo.readme || "No README"}
  Package.json: ${repo.package_json || "No package.json"}

  Output STRICT JSON with the following fields:
  {
    "title": "Clean, professional title (e.g. 'Tourism in Rajasthan' instead of 'Tourisminraj')",
    "details": "2 sentence summary of what it does and how it works.",
    "problem": "The specific problem this project solves.",
    "solution": "The technical solution implemented.",
    "features": ["Feature 1", "Feature 2", "Feature 3", "Feature 4", "Feature 5"],
    "techUsed": "Comma separated list of key technologies (e.g. 'React, Node.js, MongoDB')",
    "domain": "One of: 'Web Development', 'AI/ML', 'Mobile App', 'Backend', 'Tooling', 'Other'",
    "complexityScore": 1-10 (integer, based on code complexity and scope)
  }
  
  Do not include markdown formatting. Just the JSON object.
  `;

  try {
    const res = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.3,
      response_format: { type: "json_object" }
    });

    return JSON.parse(res.choices[0].message.content);
  } catch (error) {
    console.error(`Failed to analyze ${repo.name}:`, error.message);
    return {
      title: repo.name,
      details: repo.description || "No description available.",
      problem: "Unknown",
      solution: "Unknown",
      features: [],
      techUsed: repo.language || "Unknown",
      domain: "Other",
      complexityScore: 1
    };
  }
}
