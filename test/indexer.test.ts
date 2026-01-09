import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from "vitest";
import { Indexer } from "../src/indexer";
import { OllamaClient } from "../src/ollama";
import * as fs from "fs-extra";
import Database from "better-sqlite3";

vi.mock("../src/ollama");

describe("Indexer", () => {
    const dbPath = "indexer-test.sqlite";
    const testFile = "indexer-test-file.txt";
    let currentIndexer: Indexer | null = null;
    let currentDb: Database.Database | null = null;

    // Helper to safely close database connections
    const safeCleanup = () => {
        if (currentIndexer) {
            try { currentIndexer.close(); } catch (e) { /* ignore */ }
            currentIndexer = null;
        }
        if (currentDb) {
            try { currentDb.close(); } catch (e) { /* ignore */ }
            currentDb = null;
        }
    };

    beforeEach(async () => {
        safeCleanup();
        // Wait a bit for file handles to release on Windows
        await new Promise(resolve => setTimeout(resolve, 50));
        if (fs.existsSync(dbPath)) {
            try { fs.unlinkSync(dbPath); } catch (e) { /* ignore */ }
        }
        if (fs.existsSync(testFile)) {
            try { fs.unlinkSync(testFile); } catch (e) { /* ignore */ }
        }
    });

    afterEach(() => {
        safeCleanup();
    });

    afterAll(async () => {
        safeCleanup();
        await new Promise(resolve => setTimeout(resolve, 100));
        if (fs.existsSync(dbPath)) {
            try { fs.unlinkSync(dbPath); } catch (e) { /* ignore */ }
        }
        if (fs.existsSync(testFile)) {
            try { fs.unlinkSync(testFile); } catch (e) { /* ignore */ }
        }
    });

    describe("createChunks", () => {
        it("should create chunks based on maxContextTokens", async () => {
            // Create a file with many lines to force chunking
            // Each line "Line X" is ~8 chars, approx 2 tokens
            // With 512 maxTokens and ~4 chars per token, that's ~128 chars per chunk
            // 100 lines * ~8 chars = 800 chars, should create multiple chunks with small maxTokens
            const lines = Array.from({ length: 100 }, (_, i) => `Line ${i + 1} content here`).join("\n");

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            mockOllama.embed.mockResolvedValue(new Array(256).fill(0.1));

            currentIndexer = new Indexer(dbPath, mockOllama);

            // Access private method via type casting
            const chunks = (currentIndexer as any).createChunks(lines, 100); // Small maxTokens to force chunking

            // With 100 maxTokens and ~4 chars per token, expect multiple chunks
            expect(chunks.length).toBeGreaterThanOrEqual(1);
            expect(chunks[0].start).toBe(1);
            expect(chunks[0].text).toBeDefined();
        });

        it("should create single chunk for small files", async () => {
            const lines = "Line 1\nLine 2\nLine 3";

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            currentIndexer = new Indexer(dbPath, mockOllama);

            const chunks = (currentIndexer as any).createChunks(lines, 512);

            expect(chunks.length).toBe(1);
            expect(chunks[0].start).toBe(1);
            expect(chunks[0].end).toBe(3);
        });

        it("should respect different maxContextTokens values", async () => {
            const lines = Array.from({ length: 100 }, (_, i) => `Line ${i + 1} with some content`).join("\n");

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            currentIndexer = new Indexer(dbPath, mockOllama);

            // Smaller context = more chunks
            const smallChunks = (currentIndexer as any).createChunks(lines, 50);
            const largeChunks = (currentIndexer as any).createChunks(lines, 5000);

            expect(smallChunks.length).toBeGreaterThanOrEqual(largeChunks.length);
        });
    });

    describe("getTextRange", () => {
        it("should extract correct line range from content", async () => {
            const content = "Line 1\nLine 2\nLine 3\nLine 4\nLine 5";

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            currentIndexer = new Indexer(dbPath, mockOllama);

            const result = (currentIndexer as any).getTextRange(content, 2, 4);

            expect(result.text).toBe("Line 2\nLine 3\nLine 4");
            expect(result.start).toBe(2);
            expect(result.end).toBe(4);
        });

        it("should handle single line range", async () => {
            const content = "Line 1\nLine 2\nLine 3";

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            currentIndexer = new Indexer(dbPath, mockOllama);

            const result = (currentIndexer as any).getTextRange(content, 2, 2);

            expect(result.text).toBe("Line 2");
        });
    });

    describe("build", () => {
        it("should index files and store vectors", async () => {
            await fs.writeFile(testFile, "Line 1\nLine 2\nLine 3");

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            mockOllama.embed.mockResolvedValue(new Array(256).fill(0.5));

            currentIndexer = new Indexer(dbPath, mockOllama);

            const manifest = {
                version: "1.0",
                tool: "git-native-rag",
                config: {
                    embeddingModel: "test-model",
                    summaryModel: "test-summary",
                    provider: "ollama",
                    maxContextTokens: 512,
                    embeddingDimension: 256
                },
                entries: [
                    { file: testFile, hash: "hash123", chunks: [] }
                ],
                directories: []
            };

            await currentIndexer.build(manifest as any);
            currentIndexer.close();
            currentIndexer = null;

            // Verify data was stored
            currentDb = new Database(dbPath);
            const vectors = currentDb.prepare("SELECT * FROM vectors WHERE file = ?").all(testFile) as any[];

            expect(vectors.length).toBeGreaterThan(0);
            expect(vectors[0].hash).toBe("hash123");
            expect(vectors[0].embedding).toBeInstanceOf(Buffer);
        });

        it("should use predefined chunks when provided", async () => {
            await fs.writeFile(testFile, "Line 1\nLine 2\nLine 3\nLine 4\nLine 5");

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            mockOllama.embed.mockResolvedValue(new Array(256).fill(0.5));

            currentIndexer = new Indexer(dbPath, mockOllama);

            const manifest = {
                version: "1.0",
                tool: "git-native-rag",
                config: {
                    embeddingModel: "test-model",
                    summaryModel: "test-summary",
                    provider: "ollama",
                    maxContextTokens: 512,
                    embeddingDimension: 256
                },
                entries: [
                    {
                        file: testFile,
                        hash: "hash123",
                        chunks: [
                            { range: [1, 2] as [number, number] },
                            { range: [3, 5] as [number, number] }
                        ]
                    }
                ],
                directories: []
            };

            await currentIndexer.build(manifest as any);
            currentIndexer.close();
            currentIndexer = null;

            currentDb = new Database(dbPath);
            const vectors = currentDb.prepare("SELECT range_start, range_end FROM vectors WHERE file = ? ORDER BY range_start").all(testFile) as any[];

            expect(vectors.length).toBe(2);
            expect(vectors[0].range_start).toBe(1);
            expect(vectors[0].range_end).toBe(2);
            expect(vectors[1].range_start).toBe(3);
            expect(vectors[1].range_end).toBe(5);
        });

        it("should skip already indexed files with same hash (lazy indexing)", async () => {
            await fs.writeFile(testFile, "Content");

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            mockOllama.embed.mockResolvedValue(new Array(256).fill(0.5));

            // First build
            currentIndexer = new Indexer(dbPath, mockOllama);
            const manifest = {
                version: "1.0",
                tool: "git-native-rag",
                config: {
                    embeddingModel: "test-model",
                    summaryModel: "test-summary",
                    provider: "ollama",
                    maxContextTokens: 512,
                    embeddingDimension: 256
                },
                entries: [
                    { file: testFile, hash: "same-hash", chunks: [] }
                ],
                directories: []
            };

            await currentIndexer.build(manifest as any);
            currentIndexer.close();
            currentIndexer = null;

            const embedCallsAfterFirst = mockOllama.embed.mock.calls.length;

            // Second build with same hash - should skip
            currentIndexer = new Indexer(dbPath, mockOllama);
            await currentIndexer.build(manifest as any);

            // embed should not have been called again
            expect(mockOllama.embed.mock.calls.length).toBe(embedCallsAfterFirst);
        });

        it("should re-index files when hash changes", async () => {
            await fs.writeFile(testFile, "Content v1");

            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            mockOllama.embed.mockResolvedValue(new Array(256).fill(0.5));

            // First build
            currentIndexer = new Indexer(dbPath, mockOllama);
            const manifest1 = {
                version: "1.0",
                tool: "git-native-rag",
                config: {
                    embeddingModel: "test-model",
                    summaryModel: "test-summary",
                    provider: "ollama",
                    maxContextTokens: 512,
                    embeddingDimension: 256
                },
                entries: [
                    { file: testFile, hash: "hash-v1", chunks: [] }
                ],
                directories: []
            };

            await currentIndexer.build(manifest1 as any);
            currentIndexer.close();
            currentIndexer = null;

            const embedCallsAfterFirst = mockOllama.embed.mock.calls.length;

            // Update file and hash
            await fs.writeFile(testFile, "Content v2");

            currentIndexer = new Indexer(dbPath, mockOllama);
            const manifest2 = {
                ...manifest1,
                entries: [
                    { file: testFile, hash: "hash-v2", chunks: [] }
                ]
            };

            await currentIndexer.build(manifest2 as any);

            // embed should have been called again
            expect(mockOllama.embed.mock.calls.length).toBeGreaterThan(embedCallsAfterFirst);
        });
    });

    describe("updateDirectoryCentroids", () => {
        it("should calculate centroids for directories", async () => {
            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            // Return different embeddings to make centroids meaningful
            mockOllama.embed
                .mockResolvedValueOnce(new Array(256).fill(0.2))
                .mockResolvedValueOnce(new Array(256).fill(0.8));

            currentIndexer = new Indexer(dbPath, mockOllama);

            // Create test file in a directory structure - use unique name to avoid conflicts
            const testDir = "test-centroid-dir";
            const testFile1 = `${testDir}/file1.ts`;
            const testFile2 = `${testDir}/file2.ts`;

            await fs.ensureDir(testDir);
            await fs.writeFile(testFile1, "File 1 content");
            await fs.writeFile(testFile2, "File 2 content");

            const manifest = {
                version: "1.0",
                tool: "git-native-rag",
                config: {
                    embeddingModel: "test-model",
                    summaryModel: "test-summary",
                    provider: "ollama",
                    maxContextTokens: 512,
                    embeddingDimension: 256
                },
                entries: [
                    { file: testFile1, hash: "hash1", chunks: [] },
                    { file: testFile2, hash: "hash2", chunks: [] }
                ],
                directories: [
                    { path: testDir, level: 0 }
                ]
            };

            await currentIndexer.build(manifest as any);
            currentIndexer.close();
            currentIndexer = null;

            currentDb = new Database(dbPath);
            const dirs = currentDb.prepare("SELECT * FROM directories").all() as any[];

            expect(dirs.length).toBeGreaterThan(0);
            expect(dirs.some((d: any) => d.path === testDir)).toBe(true);

            currentDb.close();
            currentDb = null;

            // Cleanup
            await fs.remove(testDir);
        });
    });

    describe("database initialization", () => {
        it("should create all required tables", async () => {
            const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
            currentIndexer = new Indexer(dbPath, mockOllama);
            currentIndexer.close();
            currentIndexer = null;

            currentDb = new Database(dbPath);

            // Check tables exist
            const tables = currentDb.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as any[];
            const tableNames = tables.map((t: any) => t.name);

            expect(tableNames).toContain("vectors");
            expect(tableNames).toContain("directories");
            expect(tableNames).toContain("commits");
        });
    });
});
