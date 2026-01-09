#!/usr/bin/env npx tsx
/**
 * MCP Server Test Script
 * Tests the MCP server by simulating client requests
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { spawn } from "child_process";
import * as fs from "fs-extra";
import Database from "better-sqlite3";
import path from "path";

const MANIFEST_PATH = ".rag/manifest.json";
const DB_PATH = "rag.sqlite";

async function setupTestData() {
    console.log("📦 Setting up test data...");

    // Ensure .rag directory exists
    await fs.ensureDir(".rag");

    // Create a minimal manifest
    const manifest = {
        version: "1.0",
        tool: "git-native-rag",
        config: {
            embeddingModel: "embeddinggemma",
            summaryModel: "gemma3:270m",
            provider: "ollama",
            maxContextTokens: 512,
            embeddingDimension: 768
        },
        entries: [],
        directories: []
    };

    await fs.writeJSON(MANIFEST_PATH, manifest, { spaces: 2 });

    // Create test database if it doesn't exist
    if (!fs.existsSync(DB_PATH)) {
        const db = new Database(DB_PATH);
        db.exec(`
            CREATE TABLE IF NOT EXISTS vectors (
                file TEXT,
                hash TEXT,
                range_start INTEGER,
                range_end INTEGER,
                embedding BLOB,
                cluster_id INTEGER,
                PRIMARY KEY (file, range_start, range_end)
            );
            CREATE TABLE IF NOT EXISTS directories (
                path TEXT PRIMARY KEY,
                embedding BLOB,
                summary TEXT
            );
            CREATE TABLE IF NOT EXISTS commits (
                hash TEXT PRIMARY KEY,
                author TEXT,
                date TEXT,
                message TEXT,
                summary TEXT,
                embedding BLOB
            );
        `);

        // Insert some test vectors
        const vec = Buffer.from(new Int8Array(new Array(768).fill(50)).buffer);
        db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding, cluster_id) VALUES (?, ?, ?, ?, ?, ?)")
            .run("src/auth.ts", "hash1", 1, 20, vec, 1);
        db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding, cluster_id) VALUES (?, ?, ?, ?, ?, ?)")
            .run("src/api.ts", "hash2", 1, 15, vec, 2);
        db.prepare("INSERT INTO directories (path, embedding, summary) VALUES (?, ?, ?)")
            .run("src", vec, "Source code directory");

        db.close();
        console.log("  ✓ Created test database with sample vectors");
    } else {
        console.log("  ✓ Using existing database");
    }

    console.log("  ✓ Manifest created/updated");
}

async function testMCPServer() {
    console.log("\n🚀 Starting MCP Server Test...\n");

    await setupTestData();

    // Spawn the MCP server
    console.log("🔌 Spawning MCP server...");
    const serverProcess = spawn("npx", ["tsx", "src/cli.ts", "mcp"], {
        stdio: ["pipe", "pipe", "pipe"],
        shell: true
    });

    // Create MCP client
    const transport = new StdioClientTransport({
        command: "npx",
        args: ["tsx", "src/cli.ts", "mcp"]
    });

    const client = new Client({
        name: "test-client",
        version: "1.0.0"
    }, {
        capabilities: {}
    });

    try {
        console.log("🔗 Connecting to MCP server...");
        await client.connect(transport);
        console.log("  ✓ Connected!\n");

        // List available tools
        console.log("📋 Listing tools...");
        const tools = await client.listTools();
        console.log("  Available tools:");
        for (const tool of tools.tools) {
            console.log(`    - ${tool.name}: ${tool.description}`);
        }

        // Test search tool
        console.log("\n🔍 Testing search tool...");
        const searchResult = await client.callTool({
            name: "search",
            arguments: {
                query: "authentication login",
                limit: 3
            }
        });

        console.log("  Search results:");
        const results = JSON.parse((searchResult.content[0] as any).text);
        for (const r of results) {
            console.log(`    - ${r.path} (${(r.similarity * 100).toFixed(1)}%)`);
        }

        // Test get_context tool
        console.log("\n📄 Testing get_context tool...");
        const contextResult = await client.callTool({
            name: "get_context",
            arguments: {
                path: "src/auth.ts"
            }
        });

        console.log("  Context result:");
        console.log(`    ${(contextResult.content[0] as any).text.substring(0, 200)}...`);

        console.log("\n✅ All MCP tests passed!");

    } catch (error) {
        console.error("\n❌ Error:", error);
    } finally {
        await client.close();
        serverProcess.kill();
    }
}

// Run the test
testMCPServer().catch(console.error);
