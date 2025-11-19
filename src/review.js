import OpenAI from "openai";
import dotenv from "dotenv";

dotenv.config();

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function reviewProject(project) {
  const prompt = `
  You are a Senior Software Engineer reviewing a junior developer's project.
  
  Project: ${project.analysis?.title || project.name}
  Description: ${project.analysis?.details}
  Tech Stack: ${project.analysis?.techUsed}
  Problem: ${project.analysis?.problem}
  Solution: ${project.analysis?.solution}
  
  Provide a constructive review with:
  1. **Strengths**: What is good about this project idea/stack?
  2. **Weaknesses/Gaps**: What seems missing? (e.g. Testing, CI/CD, Documentation)
  3. **Next Steps**: 3 concrete technical tasks to improve this project for a portfolio.
  
  Keep it concise and actionable.
  `;

  const res = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: prompt }],
    temperature: 0.5,
  });

  return res.choices[0].message.content;
}
