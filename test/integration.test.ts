import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { Indexer } from "../src/indexer";
import { SearchEngine } from "../src/search";
import { OllamaClient } from "../src/ollama";
import * as fs from "fs-extra";

vi.mock("../src/ollama");

describe("Integration - DB & Search", () => {
    const dbPath = "test-rag.sqlite";
    const mockFile = "test-file.txt";

    beforeEach(async () => {
        if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
        await fs.writeFile(mockFile, "Line 1\nLine 2\nLine 3");
    });

    afterAll(() => {
        if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
        if (fs.existsSync(mockFile)) fs.unlinkSync(mockFile);
    });

    it("should index a file and search for content", async () => {
        const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
        mockOllama.embed.mockResolvedValue(new Array(256).fill(0.1));

        const indexer = new Indexer(dbPath, mockOllama);
        const manifest = {
            version: "1.0",
            tool: "git-native-rag",
            config: {
                embeddingModel: "gemma",
                summaryModel: "none",
                provider: "ollama",
                maxContextTokens: 512,
                embeddingDimension: 256
            },
            entries: [
                { file: mockFile, hash: "h1", chunks: [{ range: [1, 2] as [number, number] }] }
            ],
            directories: []
        };

        await indexer.build(manifest as any);
        indexer.close();

        const searcher = new SearchEngine(dbPath, mockOllama);
        const results = await searcher.search(manifest.config, "search query");

        expect(results.length).toBeGreaterThan(0);
        expect(results[0].path).toBe(mockFile);
        expect(results[0].similarity).toBeGreaterThan(0.9);
        searcher.close();
    });
});
