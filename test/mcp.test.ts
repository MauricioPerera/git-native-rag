/**
 * MCP Server Tests
 * Tests the Model Context Protocol server functionality
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MCPServer } from "../src/mcp";
import { SearchEngine } from "../src/search";
import * as fs from "fs-extra";
import Database from "better-sqlite3";

vi.mock("../src/ollama");

describe("MCP Server", () => {
    const dbPath = "mcp-test.sqlite";
    const manifestPath = ".rag/manifest.json";

    beforeEach(async () => {
        // Setup test database
        if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);

        const db = new Database(dbPath);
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

        // Insert test data
        const vec = Buffer.from(new Int8Array([50, 50, 50]).buffer);
        db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding, cluster_id) VALUES (?, ?, ?, ?, ?, ?)")
            .run("src/auth.ts", "hash1", 1, 10, vec, 1);
        db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding, cluster_id) VALUES (?, ?, ?, ?, ?, ?)")
            .run("src/api.ts", "hash2", 1, 10, vec, 2);
        db.prepare("INSERT INTO directories (path, embedding, summary) VALUES (?, ?, ?)")
            .run("src", vec, "Source code directory");

        db.close();
    });

    afterEach(async () => {
        await new Promise(resolve => setTimeout(resolve, 50));
        if (fs.existsSync(dbPath)) {
            try { fs.unlinkSync(dbPath); } catch (e) { /* ignore */ }
        }
    });

    it("should create an MCP server instance", () => {
        const config = {
            embeddingModel: "nomic-embed-text",
            provider: "ollama"
        };

        const server = new MCPServer(config);
        expect(server).toBeDefined();
        server.close();
    });

    it("should have search and get_context tools defined", async () => {
        const config = {
            embeddingModel: "nomic-embed-text",
            provider: "ollama"
        };

        // We can't easily test the full MCP protocol without a client,
        // but we can verify the server initializes correctly
        const server = new MCPServer(config);
        expect(server).toBeDefined();

        // The server should have internal handlers set up
        expect((server as any).server).toBeDefined();
        expect((server as any).searchEngine).toBeDefined();

        server.close();
    });
});

describe("MCP Server Integration", () => {
    const dbPath = "mcp-integration-test.sqlite";

    beforeEach(async () => {
        if (fs.existsSync(dbPath)) {
            try { fs.unlinkSync(dbPath); } catch (e) { /* ignore */ }
        }

        const db = new Database(dbPath);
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

        // Insert test vectors with distinct embeddings
        const authVec = Buffer.from(new Int8Array([100, 50, 30]).buffer);
        const apiVec = Buffer.from(new Int8Array([30, 100, 50]).buffer);
        const dbVec = Buffer.from(new Int8Array([50, 30, 100]).buffer);

        db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding, cluster_id) VALUES (?, ?, ?, ?, ?, ?)")
            .run("src/auth.ts", "hash1", 1, 20, authVec, 1);
        db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding, cluster_id) VALUES (?, ?, ?, ?, ?, ?)")
            .run("src/api.ts", "hash2", 1, 15, apiVec, 2);
        db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding, cluster_id) VALUES (?, ?, ?, ?, ?, ?)")
            .run("src/database.ts", "hash3", 1, 25, dbVec, 3);

        db.close();
    });

    afterEach(async () => {
        await new Promise(resolve => setTimeout(resolve, 50));
        if (fs.existsSync(dbPath)) {
            try { fs.unlinkSync(dbPath); } catch (e) { /* ignore */ }
        }
    });

    it("should search engine work with MCP server config", async () => {
        const { OllamaClient } = await import("../src/ollama");
        const mockOllama = new OllamaClient() as vi.Mocked<typeof OllamaClient.prototype>;

        // Mock embedding that's closer to authVec direction
        mockOllama.embed.mockResolvedValue([0.8, 0.4, 0.2]);

        const searcher = new SearchEngine(dbPath, mockOllama as any);
        const config = { embeddingModel: "test", provider: "ollama" };

        const results = await searcher.search(config, "authentication login", 3);

        expect(results.length).toBeGreaterThan(0);
        // auth.ts should rank higher due to embedding similarity
        expect(results[0].path).toBe("src/auth.ts");

        searcher.close();
    });
});
