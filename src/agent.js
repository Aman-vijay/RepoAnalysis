import OpenAI from "openai";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";

dotenv.config();

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// Tool definitions for the agent
const tools = [
  {
    type: "function",
    function: {
      name: "read_analysis_file",
      description: "Read the main portfolio_data.json file containing all analyzed projects",
      parameters: {
        type: "object",
        properties: {},
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "read_project_file",
      description: "Read a specific project's JSON file from the data directory",
      parameters: {
        type: "object",
        properties: {
          project_name: {
            type: "string",
            description: "The name of the project (e.g., 'askpdf', 'portfolio')"
          }
        },
        required: ["project_name"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "create_project_summary",
      description: "Create a markdown summary file for a specific project",
      parameters: {
        type: "object",
        properties: {
          project_name: {
            type: "string",
            description: "The name of the project"
          },
          content: {
            type: "string",
            description: "The markdown content to write"
          }
        },
        required: ["project_name", "content"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_projects",
      description: "List all available projects with their titles and domains",
      parameters: {
        type: "object",
        properties: {},
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_projects_by_domain",
      description: "Get all projects in a specific domain",
      parameters: {
        type: "object",
        properties: {
          domain: {
            type: "string",
            description: "The domain to filter by (e.g., 'Web Development', 'AI/ML', 'Backend')"
          }
        },
        required: ["domain"]
      }
    }
  }
];

// Tool execution functions
function readAnalysisFile() {
  try {
    const data = fs.readFileSync("portfolio_data.json", "utf-8");
    return JSON.parse(data);
  } catch (error) {
    return { error: "Could not read portfolio_data.json" };
  }
}

function readProjectFile(projectName) {
  try {
    const safeName = projectName.replace(/[^a-z0-9]/gi, '_').toLowerCase();
    const filePath = `data/${safeName}.json`;
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, "utf-8");
      return JSON.parse(data);
    }
    return { error: `Project file not found: ${filePath}` };
  } catch (error) {
    return { error: error.message };
  }
}

function createProjectSummary(projectName, content) {
  try {
    const safeName = projectName.replace(/[^a-z0-9]/gi, '_').toLowerCase();
    const filePath = `summaries/${safeName}_summary.md`;
    
    // Create summaries directory if it doesn't exist
    if (!fs.existsSync("summaries")) {
      fs.mkdirSync("summaries");
    }
    
    fs.writeFileSync(filePath, content);
    return { success: true, path: filePath };
  } catch (error) {
    return { error: error.message };
  }
}

function listProjects() {
  try {
    const data = readAnalysisFile();
    if (data.error) return data;
    
    return data.map(p => ({
      name: p.name,
      title: p.analysis?.title || p.name,
      domain: p.analysis?.domain || "Unknown"
    }));
  } catch (error) {
    return { error: error.message };
  }
}

function getProjectsByDomain(domain) {
  try {
    const data = readAnalysisFile();
    if (data.error) return data;
    
    return data.filter(p => p.analysis?.domain === domain);
  } catch (error) {
    return { error: error.message };
  }
}

// Execute tool calls
function executeTool(toolName, args) {
  switch (toolName) {
    case "read_analysis_file":
      return readAnalysisFile();
    case "read_project_file":
      return readProjectFile(args.project_name);
    case "create_project_summary":
      return createProjectSummary(args.project_name, args.content);
    case "list_projects":
      return listProjects();
    case "get_projects_by_domain":
      return getProjectsByDomain(args.domain);
    default:
      return { error: "Unknown tool" };
  }
}

export async function chatWithAgent(conversationHistory) {
  const messages = [
    {
      role: "system",
      content: `You are a helpful AI assistant for analyzing GitHub portfolio projects. You have access to tools to:
- Read the main analysis file (portfolio_data.json)
- Read individual project files
- Create project summaries
- List all projects
- Filter projects by domain

When users ask about their projects, use these tools to provide accurate, detailed information. Be concise and helpful.`
    },
    ...conversationHistory
  ];

  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: messages,
    tools: tools,
    tool_choice: "auto"
  });

  const responseMessage = response.choices[0].message;
  
  // Check if the model wants to call a tool
  if (responseMessage.tool_calls) {
    // Execute all tool calls
    const toolResults = [];
    for (const toolCall of responseMessage.tool_calls) {
      const functionName = toolCall.function.name;
      const functionArgs = JSON.parse(toolCall.function.arguments);
      const result = executeTool(functionName, functionArgs);
      
      toolResults.push({
        tool_call_id: toolCall.id,
        role: "tool",
        name: functionName,
        content: JSON.stringify(result)
      });
    }
    
    // Add assistant's response and tool results to messages
    messages.push(responseMessage);
    messages.push(...toolResults);
    
    // Get final response from the model
    const finalResponse = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: messages
    });
    
    return {
      message: finalResponse.choices[0].message.content,
      toolsUsed: responseMessage.tool_calls.map(tc => tc.function.name)
    };
  }
  
  return {
    message: responseMessage.content,
    toolsUsed: []
  };
}
