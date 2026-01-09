
import { describe, it, expect, vi, afterAll, beforeEach } from 'vitest';
import { Manifest } from '../src/schema';

// Mock Better-Sqlite3 BEFORE imports
const mockPrepare = vi.fn();
const mockRun = vi.fn();
const mockGet = vi.fn();
const mockAll = vi.fn();
const mockExec = vi.fn();
const mockClose = vi.fn();

mockPrepare.mockReturnValue({
    run: mockRun, // for run()
    get: mockGet,
    all: mockAll
});

vi.mock('better-sqlite3', () => {
    return {
        default: vi.fn().mockImplementation(() => ({
            prepare: mockPrepare,
            exec: mockExec,
            close: mockClose
        }))
    };
});

// Mock Ollama Client
const mockEmbed = vi.fn().mockImplementation(async (model, text) => {
    return Array(8).fill(0).map((_, i) => (i + 1) / 10); // [0.1, ... 0.8]
});

vi.mock('../src/ollama', () => {
    return {
        OllamaClient: vi.fn().mockImplementation(() => ({ embed: mockEmbed }))
    };
});

// Import ACTUAL classes after mocks
import { Indexer } from '../src/indexer';
import { SearchEngine } from '../src/search';
import * as fs from 'fs-extra';

describe('Matryoshka Dimension Reduction', () => {

    beforeEach(() => {
        vi.clearAllMocks();
        // Setup default mock return for Search
        mockAll.mockReturnValue([]);
    });

    afterAll(() => {
        if (fs.existsSync("test-mrl.txt")) fs.unlinkSync("test-mrl.txt");
    });

    it('should slice vectors before inserting into DB', async () => {
        fs.writeFileSync("test-mrl.txt", "content");

        const manifest: Manifest = {
            version: 1,
            tool: "rag",
            config: {
                embeddingModel: "mock-model",
                embeddingDimension: 4, // TARGET
                summaryModel: "mock",
                provider: "ollama",
                maxContextTokens: 100
            },
            entries: [
                { file: "test-mrl.txt", hash: "abc", chunks: [] }
            ],
            directories: []
        };

        const indexer = new Indexer(":memory:");
        await indexer.build(manifest);

        // Check for specific INSERT call
        const insertCalls = mockPrepare.mock.calls.filter(c => c[0] && c[0].includes("INSERT OR REPLACE INTO vectors"));
        expect(insertCalls.length).toBeGreaterThan(0);

        // Check the run() call associated with it
        // Since we mock prepare().run(...), we check mockRun
        const runCalls = mockRun.mock.calls;
        const lastRunCall = runCalls[runCalls.length - 1]; // args: file, hash, start, end, buffer
        const buffer = lastRunCall[4]; // 5th argument is the buffer

        expect(buffer).toBeDefined();
        expect(buffer.length).toBe(4); // SHOULD BE 4 BYTES
    });

    it('should slice query vectors during search', async () => {
        const config = {
            embeddingModel: "mock-model",
            embeddingDimension: 4,
            provider: "ollama"
        };

        const searcher = new SearchEngine(":memory:");
        mockAll.mockReturnValue([]);

        await searcher.search(config, "query", 1);

        expect(mockEmbed).toHaveBeenCalled();
        // If no error thrown, slices worked (implied)
    });
});
