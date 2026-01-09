/**
 * Dashboard Server Integration Tests
 * Tests the Express API endpoints
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { DashboardServer } from "../src/server";
import { OllamaClient } from "../src/ollama";
import * as fs from "fs-extra";
import Database from "better-sqlite3";

const TEST_PORT = 3999;
const DB_PATH = "server-test.sqlite";
const MANIFEST_PATH = ".rag/manifest.json";

describe("Dashboard Server API", () => {
    let server: any;
    let serverInstance: DashboardServer;

    beforeAll(async () => {
        // Setup test manifest
        await fs.ensureDir(".rag");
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
            entries: [
                { file: "src/auth.ts", hash: "hash1", chunks: [] },
                { file: "src/api.ts", hash: "hash2", chunks: [] }
            ],
            directories: [{ path: "src", level: 0 }]
        };
        await fs.writeJSON(MANIFEST_PATH, manifest, { spaces: 2 });

        // Setup test database
        if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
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

        // Insert test data
        const vec = Buffer.from(new Int8Array([50, 50, 50]).buffer);
        db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding, cluster_id) VALUES (?, ?, ?, ?, ?, ?)")
            .run("src/auth.ts", "hash1", 1, 20, vec, 1);
        db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding, cluster_id) VALUES (?, ?, ?, ?, ?, ?)")
            .run("src/api.ts", "hash2", 1, 15, vec, 2);
        db.prepare("INSERT INTO directories (path, embedding, summary) VALUES (?, ?, ?)")
            .run("src", vec, "Source code directory");
        db.prepare("INSERT INTO commits (hash, author, date, message, summary, embedding) VALUES (?, ?, ?, ?, ?, ?)")
            .run("abc123", "Developer", "2024-01-01", "Initial commit", "First version", vec);

        db.close();

        // Patch the server to use our test db
        const originalDb = (DashboardServer.prototype as any).dbPath;

        // Start server
        serverInstance = new DashboardServer(manifest.config, TEST_PORT);
        (serverInstance as any).dbPath = DB_PATH;
        (serverInstance as any).manifestPath = MANIFEST_PATH;

        // Start without blocking
        await new Promise<void>((resolve) => {
            server = (serverInstance as any).app.listen(TEST_PORT, () => {
                console.log(`Test server started on port ${TEST_PORT}`);
                resolve();
            });
        });
    });

    afterAll(async () => {
        if (server) {
            await new Promise<void>((resolve) => server.close(resolve));
        }
        await new Promise(resolve => setTimeout(resolve, 100));
        if (fs.existsSync(DB_PATH)) {
            try { fs.unlinkSync(DB_PATH); } catch (e) { /* ignore */ }
        }
    });

    it("should return metrics from /api/metrics", async () => {
        const response = await fetch(`http://localhost:${TEST_PORT}/api/metrics`);
        expect(response.ok).toBe(true);

        const metrics = await response.json();
        expect(metrics).toHaveProperty("filesIndexed");
        expect(metrics).toHaveProperty("thematicClusters");
        expect(metrics).toHaveProperty("commitsAnalyzed");
        expect(metrics).toHaveProperty("dbSize");
        expect(metrics).toHaveProperty("provider");
        expect(metrics).toHaveProperty("model");

        console.log("Metrics:", metrics);
    });

    it("should return clusters from /api/clusters", async () => {
        const response = await fetch(`http://localhost:${TEST_PORT}/api/clusters`);
        expect(response.ok).toBe(true);

        const clusters = await response.json();
        expect(Array.isArray(clusters)).toBe(true);
        console.log("Clusters:", clusters);
    });

    it("should return config from /api/config", async () => {
        const response = await fetch(`http://localhost:${TEST_PORT}/api/config`);
        expect(response.ok).toBe(true);

        const config = await response.json();
        expect(config).toHaveProperty("embeddingModel");
        expect(config).toHaveProperty("provider");
        console.log("Config:", config);
    });
});
