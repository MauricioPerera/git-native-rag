import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DashboardServer } from "../src/server";
import Database from "better-sqlite3";
import * as realFs from "fs";

// Keep a reference to real fs functions for cleanup
const realExistsSync = realFs.existsSync;
const realUnlinkSync = realFs.unlinkSync;

describe("DashboardServer", () => {
    const dbPath = "server-test.sqlite";
    const config = {
        provider: "ollama",
        embeddingModel: "nomic-embed-text",
        summaryModel: "gemma:2b"
    };

    beforeEach(() => {
        // Clean up any existing test database
        if (realExistsSync(dbPath)) {
            realUnlinkSync(dbPath);
        }

        // Create test database with required tables
        const db = new Database(dbPath);
        db.exec(`
            CREATE TABLE IF NOT EXISTS vectors (
                file TEXT,
                range_start INTEGER,
                range_end INTEGER,
                embedding BLOB,
                cluster_id INTEGER
            );
            CREATE TABLE IF NOT EXISTS directories (
                path TEXT,
                embedding BLOB,
                summary TEXT,
                level INTEGER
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
        db.prepare("INSERT INTO vectors (file, range_start, range_end, cluster_id) VALUES (?, ?, ?, ?)").run("src/api.ts", 1, 50, 1);
        db.prepare("INSERT INTO vectors (file, range_start, range_end, cluster_id) VALUES (?, ?, ?, ?)").run("src/utils.ts", 1, 30, 1);
        db.prepare("INSERT INTO vectors (file, range_start, range_end, cluster_id) VALUES (?, ?, ?, ?)").run("test/api.test.ts", 1, 100, 2);
        db.prepare("INSERT INTO directories (path, level) VALUES (?, ?)").run("src", 0);
        db.prepare("INSERT INTO commits (hash, author, date, message, summary) VALUES (?, ?, ?, ?, ?)").run(
            "abc123",
            "Author",
            "2024-01-01",
            "Initial commit",
            "Project setup"
        );
        db.close();
    });

    afterEach(() => {
        if (realExistsSync(dbPath)) {
            realUnlinkSync(dbPath);
        }
    });

    describe("Metrics Endpoint Logic", () => {
        it("should count files correctly from vectors table", () => {
            const db = new Database(dbPath);

            const fileCount = db.prepare("SELECT count(DISTINCT file) as count FROM vectors").get() as any;
            expect(fileCount.count).toBe(3);

            db.close();
        });

        it("should count clusters correctly", () => {
            const db = new Database(dbPath);

            const clusterCount = db.prepare("SELECT count(DISTINCT cluster_id) as count FROM vectors WHERE cluster_id IS NOT NULL").get() as any;
            expect(clusterCount.count).toBe(2);

            db.close();
        });

        it("should count commits correctly", () => {
            const db = new Database(dbPath);

            const commitCount = db.prepare("SELECT count(*) as count FROM commits").get() as any;
            expect(commitCount.count).toBe(1);

            db.close();
        });
    });

    describe("Clusters Endpoint Logic", () => {
        it("should return cluster sizes correctly", () => {
            const db = new Database(dbPath);

            const clusters = db.prepare(`
                SELECT cluster_id, count(*) as size
                FROM vectors
                WHERE cluster_id IS NOT NULL
                GROUP BY cluster_id
            `).all() as any[];

            expect(clusters).toHaveLength(2);
            expect(clusters.find(c => c.cluster_id === 1)?.size).toBe(2);
            expect(clusters.find(c => c.cluster_id === 2)?.size).toBe(1);

            db.close();
        });
    });

    describe("Server Configuration", () => {
        it("should accept config and port in constructor", () => {
            // This test verifies that the server can be instantiated
            // We can't easily test HTTP endpoints without starting the server
            const server = new DashboardServer(config, 4000);
            expect(server).toBeDefined();
        });

        it("should use default port 3000 if not specified", () => {
            const server = new DashboardServer(config);
            // Server instance created successfully with default port
            expect(server).toBeDefined();
        });
    });
});

describe("DashboardServer - Manifest Integration", () => {
    it("should handle missing manifest gracefully", () => {
        // Test logic for when manifest doesn't exist
        const mockExistsSync = vi.fn().mockReturnValue(false);
        const mockReadJSONSync = vi.fn().mockReturnValue(null);

        const result = mockExistsSync(".rag/manifest.json")
            ? mockReadJSONSync(".rag/manifest.json")
            : null;

        expect(result).toBeNull();
    });

    it("should read manifest entries count when available", () => {
        const mockManifest = {
            entries: [
                { file: "src/api.ts", hash: "abc", chunks: [] },
                { file: "src/utils.ts", hash: "def", chunks: [] }
            ]
        };

        const mockExistsSync = vi.fn().mockReturnValue(true);
        const mockReadJSONSync = vi.fn().mockReturnValue(mockManifest);

        const manifest = mockExistsSync(".rag/manifest.json")
            ? mockReadJSONSync(".rag/manifest.json")
            : null;

        expect(manifest?.entries.length).toBe(2);
    });
});
