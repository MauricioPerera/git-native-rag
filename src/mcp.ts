import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { SearchEngine } from "./search";

export class MCPServer {
    private server: Server;
    private searchEngine: SearchEngine;

    constructor(private config: any) {
        this.server = new Server({ name: "git-native-rag", version: "1.0.0" }, { capabilities: { tools: {} } });
        this.searchEngine = new SearchEngine();
        this.setupHandlers();
    }

    private setupHandlers() {
        this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
            tools: [
                { name: "search", description: "Search the codebase using semantic similarity.", inputSchema: { type: "object", properties: { query: { type: "string", description: "Natural language query" }, limit: { type: "number", description: "Max results (default: 5)" } }, required: ["query"] } },
                { name: "get_context", description: "Get context for a specific path.", inputSchema: { type: "object", properties: { path: { type: "string", description: "File or directory path" } }, required: ["path"] } }
            ]
        }));

        this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
            const { name, arguments: args } = request.params;
            if (name === "search") {
                const results = await this.searchEngine.search(this.config, (args as any).query, (args as any).limit || 5);
                return { content: [{ type: "text", text: JSON.stringify(results, null, 2) }] };
            }
            if (name === "get_context") {
                const results = await this.searchEngine.search(this.config, `file:${(args as any).path}`, 1);
                return { content: [{ type: "text", text: results.length > 0 ? JSON.stringify(results[0], null, 2) : `No context found for: ${(args as any).path}` }] };
            }
            return { content: [{ type: "text", text: `Unknown tool: ${name}` }], isError: true };
        });
    }

    async run() {
        const transport = new StdioServerTransport();
        await this.server.connect(transport);
        console.error("MCP Server running on stdio");
    }

    close() { this.searchEngine.close(); }
}
