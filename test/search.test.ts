import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from "vitest";
import { SearchEngine } from "../src/search";
import { OllamaClient } from "../src/ollama";
import * as fs from "fs-extra";
import Database from "better-sqlite3";

vi.mock("../src/ollama");

// Helper to safely cleanup database file on Windows
async function safeCleanup(dbPath: string, maxRetries = 5) {
    for (let i = 0; i < maxRetries; i++) {
        try {
            if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
            return;
        } catch (e: any) {
            if (e.code === 'EBUSY' && i < maxRetries - 1) {
                await new Promise(resolve => setTimeout(resolve, 100));
            }
        }
    }
}

describe("SearchEngine", () => {
    const dbPath = "search-test.sqlite";

    beforeEach(async () => {
        await safeCleanup(dbPath);

        const db = new Database(dbPath);
        db.exec(`
            CREATE TABLE vectors (
                file TEXT,
                hash TEXT,
                range_start INTEGER,
                range_end INTEGER,
                embedding BLOB,
                cluster_id INTEGER,
                PRIMARY KEY (file, range_start, range_end)
            );

            CREATE TABLE directories (
                path TEXT PRIMARY KEY,
                embedding BLOB,
                summary TEXT
            );

            CREATE TABLE commits (
                hash TEXT PRIMARY KEY,
                author TEXT,
                date TEXT,
                message TEXT,
                summary TEXT,
                embedding BLOB
            );
        `);
        db.close();
    });

    afterEach(async () => {
        // Small delay to allow SQLite to release file handles
        await new Promise(resolve => setTimeout(resolve, 50));
    });

    afterAll(async () => {
        await safeCleanup(dbPath);
    });

    describe("search with files only", () => {
        it("should return file results sorted by similarity", async () => {
            const db = new Database(dbPath);
            const insert = db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding, cluster_id) VALUES (?, ?, ?, ?, ?, ?)");

            // Insert vectors with different DIRECTIONS for predictable cosine similarity
            // High similarity: vector aligned with query direction [1, 1, 1]
            const highSimilarity = Buffer.from(new Int8Array([100, 100, 100]).buffer);
            // Low similarity: vector perpendicular-ish to query [1, -1, 0]
            const lowSimilarity = Buffer.from(new Int8Array([100, -100, 0]).buffer);

            insert.run("high-match.ts", "hash1", 1, 10, highSimilarity, 1);
            insert.run("low-match.ts", "hash2", 1, 10, lowSimilarity, 2);
            db.close();

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            // Query embedding in direction [1, 1, 1] - aligns with highSimilarity
            mockOllama.embed.mockResolvedValue([0.8, 0.8, 0.8]);

            const searcher = new SearchEngine(dbPath, mockOllama);
            const config = { provider: "ollama", embeddingModel: "test-model" };
            const results = await searcher.search(config, "test query", 5);
            searcher.close();

            expect(results.length).toBe(2);
            expect(results[0].path).toBe("high-match.ts");
            expect(results[0].type).toBe("file");
            expect(results[0].similarity).toBeGreaterThan(results[1].similarity);
        });

        it("should include cluster_id and range in file results", async () => {
            const db = new Database(dbPath);
            const vec = Buffer.from(new Int8Array([50, 50, 50]).buffer);
            db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding, cluster_id) VALUES (?, ?, ?, ?, ?, ?)")
                .run("src/api.ts", "hash1", 15, 30, vec, 3);
            db.close();

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            mockOllama.embed.mockResolvedValue([0.5, 0.5, 0.5]);

            const searcher = new SearchEngine(dbPath, mockOllama);
            const results = await searcher.search({ provider: "ollama", embeddingModel: "test" }, "query", 5);
            searcher.close();

            expect(results[0].range_start).toBe(15);
            expect(results[0].range_end).toBe(30);
            expect(results[0].cluster_id).toBe(3);
        });
    });

    describe("search with directories", () => {
        it("should return directory results", async () => {
            const db = new Database(dbPath);
            const vec = Buffer.from(new Int8Array([80, 80, 80]).buffer);
            db.prepare("INSERT INTO directories (path, embedding, summary) VALUES (?, ?, ?)")
                .run("src/utils", vec, "Utility functions");
            db.close();

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            mockOllama.embed.mockResolvedValue([0.7, 0.7, 0.7]);

            const searcher = new SearchEngine(dbPath, mockOllama);
            const results = await searcher.search({ provider: "ollama", embeddingModel: "test" }, "utilities", 5);
            searcher.close();

            expect(results.length).toBe(1);
            expect(results[0].path).toBe("src/utils");
            expect(results[0].type).toBe("directory");
        });
    });

    describe("search with commits", () => {
        it("should return commit results with message as extra", async () => {
            const db = new Database(dbPath);
            const vec = Buffer.from(new Int8Array([90, 90, 90]).buffer);
            db.prepare("INSERT INTO commits (hash, author, date, message, summary, embedding) VALUES (?, ?, ?, ?, ?, ?)")
                .run("abc123def", "Developer", "2024-01-15", "Fix authentication bug", "Fixed auth", vec);
            db.close();

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            mockOllama.embed.mockResolvedValue([0.9, 0.9, 0.9]);

            const searcher = new SearchEngine(dbPath, mockOllama);
            const results = await searcher.search({ provider: "ollama", embeddingModel: "test" }, "auth fix", 5);
            searcher.close();

            expect(results.length).toBe(1);
            expect(results[0].path).toBe("abc123def");
            expect(results[0].type).toBe("commit");
            expect(results[0].extra).toBe("Fix authentication bug");
        });
    });

    describe("combined search", () => {
        it("should combine and sort results from all sources", async () => {
            const db = new Database(dbPath);

            // File with medium similarity (direction slightly off from query)
            const fileVec = Buffer.from(new Int8Array([80, 60, 40]).buffer);
            db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding) VALUES (?, ?, ?, ?, ?)")
                .run("src/file.ts", "hash1", 1, 10, fileVec);

            // Directory with high similarity (same direction as query)
            const dirVec = Buffer.from(new Int8Array([100, 100, 100]).buffer);
            db.prepare("INSERT INTO directories (path, embedding) VALUES (?, ?)")
                .run("src/core", dirVec);

            // Commit with low similarity (opposite-ish direction)
            const commitVec = Buffer.from(new Int8Array([-50, 20, 80]).buffer);
            db.prepare("INSERT INTO commits (hash, message, embedding) VALUES (?, ?, ?)")
                .run("commit123", "Some commit", commitVec);

            db.close();

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            // Query vector aligned with dirVec direction
            mockOllama.embed.mockResolvedValue([0.8, 0.8, 0.8]);

            const searcher = new SearchEngine(dbPath, mockOllama);
            const results = await searcher.search({ provider: "ollama", embeddingModel: "test" }, "query", 10);
            searcher.close();

            expect(results.length).toBe(3);
            // Directory should be first (highest similarity - same direction as query)
            expect(results[0].type).toBe("directory");
            expect(results[1].type).toBe("file");
            expect(results[2].type).toBe("commit");
        });

        it("should respect limit parameter", async () => {
            const db = new Database(dbPath);

            // Insert 10 files
            for (let i = 0; i < 10; i++) {
                const vec = Buffer.from(new Int8Array([50 + i, 50 + i, 50 + i]).buffer);
                db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding) VALUES (?, ?, ?, ?, ?)")
                    .run(`file${i}.ts`, `hash${i}`, 1, 10, vec);
            }
            db.close();

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            mockOllama.embed.mockResolvedValue([0.5, 0.5, 0.5]);

            const searcher = new SearchEngine(dbPath, mockOllama);

            const results3 = await searcher.search({ provider: "ollama", embeddingModel: "test" }, "query", 3);
            expect(results3.length).toBe(3);

            const results1 = await searcher.search({ provider: "ollama", embeddingModel: "test" }, "query", 1);
            expect(results1.length).toBe(1);

            searcher.close();
        });
    });

    describe("edge cases", () => {
        it("should return empty array when database is empty", async () => {
            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            mockOllama.embed.mockResolvedValue([0.5, 0.5, 0.5]);

            const searcher = new SearchEngine(dbPath, mockOllama);
            const results = await searcher.search({ provider: "ollama", embeddingModel: "test" }, "query", 5);
            searcher.close();

            expect(results).toEqual([]);
        });

        it("should handle files without cluster_id", async () => {
            const db = new Database(dbPath);
            const vec = Buffer.from(new Int8Array([50, 50, 50]).buffer);
            db.prepare("INSERT INTO vectors (file, hash, range_start, range_end, embedding) VALUES (?, ?, ?, ?, ?)")
                .run("unclustered.ts", "hash1", 1, 10, vec);
            db.close();

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            mockOllama.embed.mockResolvedValue([0.5, 0.5, 0.5]);

            const searcher = new SearchEngine(dbPath, mockOllama);
            const results = await searcher.search({ provider: "ollama", embeddingModel: "test" }, "query", 5);
            searcher.close();

            expect(results[0].cluster_id).toBeNull();
        });
    });
});
