#!/usr/bin/env npx tsx
/**
 * MCP Client Test
 * Tests the MCP server using the official SDK client
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

async function testMCP() {
    console.log("🔌 MCP Server Test\n");

    const transport = new StdioClientTransport({
        command: "npx",
        args: ["tsx", "src/cli.ts", "mcp"],
        env: process.env as Record<string, string>
    });

    const client = new Client({
        name: "test-client",
        version: "1.0.0"
    }, {
        capabilities: {}
    });

    try {
        console.log("Connecting to MCP server...");
        await client.connect(transport);
        console.log("✓ Connected!\n");

        // List tools
        console.log("📋 Available Tools:");
        const { tools } = await client.listTools();
        for (const tool of tools) {
            console.log(`  - ${tool.name}: ${tool.description}`);
        }

        // Test search tool
        console.log("\n🔍 Testing 'search' tool...");
        const searchResult = await client.callTool({
            name: "search",
            arguments: { query: "authentication login session", limit: 3 }
        });

        console.log("Search Results:");
        const results = JSON.parse((searchResult.content[0] as any).text);
        for (const r of results) {
            const icon = r.type === "file" ? "📄" : r.type === "directory" ? "📁" : "🛠️";
            console.log(`  ${icon} ${r.path} (${(r.similarity * 100).toFixed(1)}%)`);
        }

        // Test get_context tool
        console.log("\n📄 Testing 'get_context' tool...");
        const contextResult = await client.callTool({
            name: "get_context",
            arguments: { path: "demo-project/src/services/auth.service.ts" }
        });

        console.log("Context Result:");
        const context = JSON.parse((contextResult.content[0] as any).text);
        console.log(`  Path: ${context.path}`);
        console.log(`  Type: ${context.type}`);
        console.log(`  Similarity: ${(context.similarity * 100).toFixed(1)}%`);

        console.log("\n✅ All MCP tests passed!");

    } catch (error) {
        console.error("❌ Error:", error);
        process.exit(1);
    } finally {
        await client.close();
    }
}

testMCP().catch(console.error);
