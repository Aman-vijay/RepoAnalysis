
import inquirer from "inquirer";
import chalk from "chalk";
import ora from "ora";
import fs from "fs";
import { fetchRepos, fetchRepoFile } from "./src/github.js";
import { analyzeProject } from "./src/analysis.js";
import { rankProjects, filterProjects, getUniqueDomains, getUniqueTech } from "./src/portfolio.js";
import { reviewProject } from "./src/review.js";
import { chatWithAgent } from "./src/agent.js";

const DATA_FILE = "portfolio_data.json";

async function loadData() {
  if (fs.existsSync(DATA_FILE)) {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf-8"));
  }
  return null;
}

async function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

async function analyzeRepos(projects) {
  const spinner = ora("Fetching repositories...").start();
  let repos = [];
  try {
    repos = await fetchRepos();
    spinner.succeed(`Found ${repos.length} repositories.`);
  } catch (error) {
    spinner.fail("Failed to fetch repositories.");
    console.error(error);
    return projects;
  }

  const analyzedRepoNames = new Set(projects.map(p => p.name));
  const newRepos = repos.filter(r => !analyzedRepoNames.has(r.name));

  if (newRepos.length > 0) {
    console.log(chalk.blue(`ℹ️  ${newRepos.length} new repositories to analyze.`));
    
    for (let i = 0; i < newRepos.length; i++) {
      const repo = newRepos[i];
      const progressMsg = `[${i + 1}/${newRepos.length}] Analyzing ${repo.name}...`;
      spinner.start(progressMsg);

      try {
        const pkg = await fetchRepoFile(repo.name, "package.json");
        const readme = await fetchRepoFile(repo.name, "README.md");
        const enrichedRepo = { 
          ...repo, 
          package_json: pkg, 
          readme: readme ? readme.substring(0, 2000) : null 
        };

        const analysis = await analyzeProject(enrichedRepo);
        const projectData = { ...enrichedRepo, analysis };

        // NOTE: We do NOT save individual JSON files here anymore, per user request.
        // We only update the main list.

        projects.push(projectData);
        await saveData(projects);
        
        spinner.succeed(`${progressMsg} Done.`);
      } catch (err) {
        spinner.fail(`Failed to analyze ${repo.name}`);
        console.error(err.message);
      }
    }
    console.log(chalk.green("\n✅ All new repositories analyzed!\n"));
  } else {
    console.log(chalk.green("✅ All repositories are already analyzed.\n"));
  }
  
  return rankProjects(projects);
}

async function main() {
  console.log(chalk.bold.blue("\n🚀 GitHub Portfolio Analyzer\n"));

  let projects = await loadData() || [];
  if (projects.length > 0) {
    console.log(chalk.green(`✅ Loaded ${projects.length} previously analyzed projects.`));
  }

  while (true) {
    const { action } = await inquirer.prompt([
      {
        type: "list",
        name: "action",
        message: "What would you like to do?",
        choices: [
          "📊 Analyze/Update GitHub Data",
          "🤖 Chat with AI Agent",
          "🏆 Show Top Projects",
          "🔍 Filter by Domain",
          "🛠️  Filter by Tech Stack",
          "📝 Review a Project",
          "💾 Generate JSON for a Project",
          "📦 Export Full Portfolio JSON",
          "🔄 Force Refresh All (Clear Cache)",
          "❌ Exit",
        ],
      },
    ]);

    if (action.includes("Exit")) break;

    if (action.includes("Analyze/Update")) {
      projects = await analyzeRepos(projects);
    }

    if (action.includes("Chat with AI Agent")) {
      console.log(chalk.bold.blue("\n🤖 AI Agent Chat\n"));
      console.log(chalk.gray("Type 'exit' to return to main menu\n"));
      
      const conversationHistory = [];
      
      while (true) {
        const { userMessage } = await inquirer.prompt([
          {
            type: "input",
            name: "userMessage",
            message: "You:",
          },
        ]);
        
        if (userMessage.toLowerCase() === "exit") {
          console.log(chalk.yellow("\nExiting chat...\n"));
          break;
        }
        
        conversationHistory.push({
          role: "user",
          content: userMessage
        });
        
        const spinner = ora("Agent is thinking...").start();
        try {
          const response = await chatWithAgent(conversationHistory);
          spinner.stop();
          
          console.log(chalk.bold.green("\nAgent:"), response.message);
          
          if (response.toolsUsed && response.toolsUsed.length > 0) {
            console.log(chalk.gray(`\n[Tools used: ${response.toolsUsed.join(", ")}]`));
          }
          console.log();
          
          conversationHistory.push({
            role: "assistant",
            content: response.message
          });
        } catch (error) {
          spinner.fail("Error communicating with agent");
          console.error(error.message);
        }
      }
    }

    if (action.includes("Force Refresh")) {
      const { confirm } = await inquirer.prompt([{
        type: "confirm",
        name: "confirm",
        message: "Are you sure? This will delete all cached data and re-analyze everything.",
        default: false
      }]);
      
      if (confirm) {
        if (fs.existsSync(DATA_FILE)) fs.unlinkSync(DATA_FILE);
        if (fs.existsSync("data")) {
            fs.readdirSync("data").forEach(f => fs.unlinkSync(`data/${f}`));
        }
        console.log(chalk.yellow("Cache cleared."));
        projects = [];
        projects = await analyzeRepos(projects);
      }
    }

    if (action.includes("Top Projects")) {
      const top = projects.slice(0, 5);
      console.log(chalk.bold("\n🏆 Top 5 Projects:\n"));
      top.forEach((p, i) => {
        console.log(`${i + 1}. ${chalk.cyan(p.analysis.title)} (Score: ${p.score})`);
        console.log(`   ${chalk.gray(p.analysis.details)}`);
        console.log(`   🔗 ${p.url}\n`);
      });
    }

    if (action.includes("Filter by Domain")) {
      const domains = getUniqueDomains(projects);
      const { domain } = await inquirer.prompt([
        { type: "list", name: "domain", message: "Select Domain:", choices: domains },
      ]);
      const filtered = filterProjects(projects, { domain });
      console.log(chalk.bold(`\nFound ${filtered.length} projects in ${domain}:\n`));
      filtered.forEach(p => console.log(`- ${chalk.cyan(p.analysis.title)}`));
    }

    if (action.includes("Filter by Tech")) {
      const techList = getUniqueTech(projects);
      const { tech } = await inquirer.prompt([
        { type: "list", name: "tech", message: "Select Technology:", choices: techList.slice(0, 20) }, 
      ]);
      const filtered = filterProjects(projects, { tech });
      console.log(chalk.bold(`\nFound ${filtered.length} projects using ${tech}:\n`));
      filtered.forEach(p => console.log(`- ${chalk.cyan(p.analysis.title)}`));
    }

    if (action.includes("Review")) {
      const { projectTitle } = await inquirer.prompt([
        {
          type: "list",
          name: "projectTitle",
          message: "Select a project to review:",
          choices: projects.map(p => p.analysis.title),
        },
      ]);
      
      const project = projects.find(p => p.analysis.title === projectTitle);
      const spinner = ora("Generating review...").start();
      const review = await reviewProject(project);
      spinner.stop();
      
      console.log(chalk.bold(`\n📝 Review for ${projectTitle}:\n`));
      console.log(review);
      console.log("\n");
    }

    if (action.includes("Generate JSON for a Project")) {
      const { projectTitle } = await inquirer.prompt([
        {
          type: "list",
          name: "projectTitle",
          message: "Select a project to generate JSON for:",
          choices: projects.map(p => p.analysis.title),
        },
      ]);
      
      const project = projects.find(p => p.analysis.title === projectTitle);
      const safeName = project.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
      const filePath = `data/${safeName}.json`;
      
      fs.writeFileSync(filePath, JSON.stringify(project, null, 2));
      console.log(chalk.green(`\n✅ Generated JSON at ${filePath}\n`));
    }

    if (action.includes("Export Full Portfolio")) {
      const exportData = projects.map(p => ({
        title: p.analysis.title,
        details: p.analysis.details,
        image: `./${p.name}.webp`, 
        techUsed: p.analysis.techUsed,
        problem: p.analysis.problem,
        solution: p.analysis.solution,
        features: p.analysis.features,
        github: p.url,
        domain: p.analysis.domain
      }));
      
      fs.writeFileSync("final_portfolio.json", JSON.stringify(exportData, null, 2));
      console.log(chalk.green("\n✅ Exported to final_portfolio.json\n"));
    }
  }
}

main();
