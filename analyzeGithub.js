import fetch from "node-fetch";
import OpenAI from "openai";
import fs from "fs";
import dotenv from "dotenv";

dotenv.config();

const GITHUB_USERNAME = process.env.GITHUB_USERNAME;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const RESUME_PATH = "./resume.tex";
const METADATA_PATH = "./github_repo_metadata.json";

const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

async function fetchRepoFile(repoName, filename) {
  const url = `https://api.github.com/repos/${GITHUB_USERNAME}/${repoName}/contents/${filename}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `token ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github.v3.raw",
    },
  });

  if (res.status === 200) return await res.text();
  return null;
}

async function fetchRepos(username) {
  let repos = [];
  let page = 1;

  while (true) {
    const url = `https://api.github.com/users/${username}/repos?per_page=100&page=${page}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `token ${GITHUB_TOKEN}`,
        "User-Agent": "GitHub-Repo-Analyzer",
      },
    });
    const data = await res.json();

    if (!data.length || data.message) break;

    repos.push(...data);
    page++;
  }

  return repos.map((repo) => ({
    name: repo.name,
    description: repo.description,
    language: repo.language,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    topics: repo.topics || [],
    created_at: repo.created_at,
    updated_at: repo.updated_at,
    url: repo.html_url,
  }));
}

async function enrichRepoData(repos) {
  const detailed = [];

  for (const repo of repos) {
    console.log(`📂 Checking ${repo.name}...`);
    const pkg = await fetchRepoFile(repo.name, "package.json");
    const reqs = await fetchRepoFile(repo.name, "requirements.txt");
    const docker = await fetchRepoFile(repo.name, "Dockerfile");
    const readme = await fetchRepoFile(repo.name, "README.md");

    detailed.push({
      ...repo,
      package_json: pkg,
      requirements_txt: reqs,
      dockerfile: docker ? "Present" : "Not Found",
      readme: readme ? readme.substring(0, 1000) : null,
    });

    await new Promise((r) => setTimeout(r, 1000));
  }

  return detailed;
}

function loadExistingMetadata() {
  if (fs.existsSync(METADATA_PATH)) {
    console.log("📂 Found existing metadata file!");
    try {
      const data = fs.readFileSync(METADATA_PATH, "utf-8");
      const metadata = JSON.parse(data);
      console.log(`✅ Loaded ${metadata.length} repositories from cache`);
      return metadata;
    } catch (error) {
      console.warn("⚠️  Could not parse metadata file, will fetch fresh data");
      return null;
    }
  }
  return null;
}

async function analyzeForResume(repoData, currentResume) {
  console.log("🧠 Analyzing repositories for resume optimization...");

  const repoText = JSON.stringify(repoData.slice(0, 30), null, 2);

  const prompt = `You are an expert technical resume writer specializing in backend engineering positions.

TASK: Analyze GitHub repositories and generate LaTeX code for a "Technical Projects" section that will replace the existing projects in the resume.

CURRENT RESUME CONTEXT:
${currentResume}

GITHUB REPOSITORIES DATA:
${repoText}

REQUIREMENTS:
1. **Select 2-3 Best Projects** that demonstrate backend engineering excellence:
   - Prioritize projects with: Node.js, Django, FastAPI, Express, PostgreSQL, MongoDB, Redis, Docker, AWS
   - Look for production-ready code, good documentation, recent updates
   - Avoid tutorial projects, forks, or trivial repos

2. **For Each Selected Project, Write:**
   - Project title with live/demo link (if available in readme or description)
   - Tech stack in italics format: \\emph{Tech1, Tech2, Tech3}
   - 3-4 bullet points highlighting:
     * Technical implementation details with specific technologies
     * Scale/performance metrics (requests handled, data processed, users served)
     * Key features and architecture decisions
     * Impact and outcomes with quantifiable results

3. **Follow This EXACT LaTeX Format:**

\\resumeProjectHeading
{\\textbf{Project Name — Brief Description} \\href{https://project-url.com/}{\\color{blue}\\textbf{ [Live]}} \\hfill \\emph{Tech1, Tech2, Tech3}}{2024}
\\resumeItemListStart
\\resumeItem{First bullet point with technical details and tech stack in \\textbf{bold}}
\\resumeItem{Second bullet point with metrics and impact}
\\resumeItem{Third bullet point with architecture or key features}
\\resumeItemListEnd

\\vspace{-15pt}

4. **Writing Guidelines:**
   - Start bullets with strong action verbs (Engineered, Developed, Architected, Implemented, Built)
   - Bold technology names: \\textbf{Node.js}, \\textbf{MongoDB}, \\textbf{Docker}
   - Include metrics: "processing 10K+ requests/day", "reducing latency by 40%", "serving 500+ users"
   - Keep each bullet 1-2 lines maximum
   - Match the tone and style of the existing resume

5. **Output Format:**
   - Return ONLY the LaTeX code for the projects section
   - Start with \\resumeSubHeadingListStart
   - End with \\resumeSubHeadingListEnd
   - Include proper spacing commands (\\vspace{-15pt} between projects)
   - Do NOT include any explanations, markdown, or additional text
   - The output should be ready to paste directly into the LaTeX file

CRITICAL: Your output must be PURE LaTeX code that can be directly inserted into the resume. No markdown code blocks, no explanations, just LaTeX.`;

  const res = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: prompt }],
    temperature: 0.7,
  });

  return res.choices[0].message.content.trim();
}

function cleanLatexOutput(content) {
  let cleaned = content.replace(/```latex\n?/g, "").replace(/```\n?/g, "");
  cleaned = cleaned.trim();
  
  if (!cleaned.startsWith("\\")) {
    const firstCommand = cleaned.indexOf("\\");
    if (firstCommand !== -1) {
      cleaned = cleaned.substring(firstCommand);
    }
  }
  
  return cleaned;
}

function updateLatexResume(newProjectsContent) {
  console.log("📝 Reading current resume...");
  const resume = fs.readFileSync(RESUME_PATH, "utf-8");

  const projectsSectionStart = resume.indexOf("%-----------PROJECTS-----------");
  const projectsSectionEnd = resume.indexOf("\\resumeSubHeadingListEnd", projectsSectionStart);

  if (projectsSectionStart === -1 || projectsSectionEnd === -1) {
    console.error("❌ Could not find projects section markers in resume!");
    return;
  }

  const startInsert = resume.indexOf("\\resumeSubHeadingListStart", projectsSectionStart) + "\\resumeSubHeadingListStart".length;
  const endInsert = projectsSectionEnd;

  const cleanedContent = cleanLatexOutput(newProjectsContent);

  let projectEntries = cleanedContent;
  if (cleanedContent.includes("\\resumeSubHeadingListStart")) {
    projectEntries = cleanedContent
      .replace(/\\resumeSubHeadingListStart/g, "")
      .replace(/\\resumeSubHeadingListEnd/g, "")
      .trim();
  }

  const newResume =
    resume.substring(0, startInsert) +
    "\n\n" +
    projectEntries +
    "\n\n" +
    resume.substring(endInsert);

  fs.writeFileSync(RESUME_PATH + ".backup", resume);
  console.log("💾 Created backup: resume.tex.backup");

  fs.writeFileSync(RESUME_PATH, newResume);
  console.log("✅ Resume updated successfully!");
}

// Main function
(async () => {
  try {
    let detailed;

    // Check if metadata already exists
    const existingMetadata = loadExistingMetadata();

    if (existingMetadata) {
      console.log("🔄 Using cached repository metadata");
      console.log("💡 Tip: Delete github_repo_metadata.json to fetch fresh data\n");
      detailed = existingMetadata;
    } else {
      console.log(`📦 Fetching repositories for ${GITHUB_USERNAME}...`);
      const repos = await fetchRepos(GITHUB_USERNAME);
      console.log(`✅ Found ${repos.length} repositories.`);

      console.log("🔍 Enriching repository data...");
      detailed = await enrichRepoData(repos);

      // Save metadata for future use
      fs.writeFileSync(METADATA_PATH, JSON.stringify(detailed, null, 2));
      console.log(`💾 Saved repository metadata to ${METADATA_PATH}\n`);
    }

    // Read current resume
    const currentResume = fs.readFileSync(RESUME_PATH, "utf-8");

    // Analyze and generate projects
    console.log("🤖 Generating optimized project descriptions...");
    const projectsLatex = await analyzeForResume(detailed, currentResume);

    // Save suggestions for review
    fs.writeFileSync("resume_projects_generated.tex", projectsLatex);
    console.log("💾 Saved generated projects to resume_projects_generated.tex");

    // Update resume
    updateLatexResume(projectsLatex);

    console.log("\n✨ Done! Review resume.tex and compile to see changes.");
    console.log("📋 Original saved as resume.tex.backup");
    console.log("\n💡 Next run will use cached metadata. Delete github_repo_metadata.json to refresh.");
  } catch (error) {
    console.error("❌ Error:", error.message);
    process.exit(1);
  }
})();