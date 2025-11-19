import fetch from "node-fetch";
import dotenv from "dotenv";

dotenv.config();

const GITHUB_USERNAME = process.env.GITHUB_USERNAME;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;

if (!GITHUB_USERNAME || !GITHUB_TOKEN) {
  console.error("❌ Missing GITHUB_USERNAME or GITHUB_TOKEN in .env");
  process.exit(1);
}

export async function fetchRepoFile(repoName, filename) {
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

export async function fetchRepos() {
  let repos = [];
  let page = 1;

  while (true) {
    const url = `https://api.github.com/users/${GITHUB_USERNAME}/repos?per_page=100&page=${page}`;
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

export async function enrichRepoData(repos, progressCallback) {
  const detailed = [];

  for (const repo of repos) {
    if (progressCallback) progressCallback(repo.name);
    
    const pkg = await fetchRepoFile(repo.name, "package.json");
    const readme = await fetchRepoFile(repo.name, "README.md");

    detailed.push({
      ...repo,
      package_json: pkg,
      readme: readme ? readme.substring(0, 2000) : null, // Increased limit for better analysis
    });

    // Rate limiting protection
    await new Promise((r) => setTimeout(r, 200));
  }

  return detailed;
}
