import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { CommitAnalyzer } from "../src/commits";
import { OllamaClient } from "../src/ollama";
import { AgentAutomator } from "../src/automator";
import * as fs from "fs-extra";
import { execSync } from "child_process";
import Database from "better-sqlite3";

vi.mock("../src/ollama");
vi.mock("child_process", () => ({
    execSync: vi.fn(),
}));

describe("Commit Analyzer", () => {
    const dbPath = "commits-test.sqlite";
    let currentAnalyzer: CommitAnalyzer | null = null;
    let currentDb: Database.Database | null = null;

    const safeCleanup = async () => {
        if (currentAnalyzer) {
            try { currentAnalyzer.close(); } catch (e) { /* ignore */ }
            currentAnalyzer = null;
        }
        if (currentDb) {
            try { currentDb.close(); } catch (e) { /* ignore */ }
            currentDb = null;
        }
        // Wait for file handles to release on Windows
        await new Promise(resolve => setTimeout(resolve, 50));
    };

    beforeEach(async () => {
        await safeCleanup();
        if (fs.existsSync(dbPath)) {
            try { fs.unlinkSync(dbPath); } catch (e) { /* ignore */ }
        }
        currentDb = new Database(dbPath);
        currentDb.exec(`
            CREATE TABLE IF NOT EXISTS commits (
                hash TEXT PRIMARY KEY,
                author TEXT,
                date TEXT,
                message TEXT,
                summary TEXT,
                embedding BLOB
            );
            CREATE TABLE IF NOT EXISTS vectors (file TEXT, range_start INTEGER, range_end INTEGER, embedding BLOB, cluster_id INTEGER);
            CREATE TABLE IF NOT EXISTS directories (path TEXT, embedding BLOB, summary TEXT, level INTEGER);
        `);
        currentDb.close();
        currentDb = null;
    });

    afterAll(async () => {
        await safeCleanup();
        if (fs.existsSync(dbPath)) {
            try { fs.unlinkSync(dbPath); } catch (e) { /* ignore */ }
        }
    });

    it("should analyze a commit and store it in the database", async () => {
        const mockOllama = new OllamaClient() as vi.Mocked<OllamaClient>;
        mockOllama.generate.mockResolvedValue("This is a semantic summary.");
        mockOllama.embed.mockResolvedValue(new Array(256).fill(0.1));

        (execSync as any).mockReturnValueOnce("abc123hash|Author Name|Date String|Commit Message"); // git show
        (execSync as any).mockReturnValueOnce("diff content"); // git diff

        const config = {
            provider: "ollama",
            summaryModel: "gemma",
            embeddingModel: "nomic"
        } as any;

        currentAnalyzer = new CommitAnalyzer(config, dbPath, mockOllama);

        await currentAnalyzer.analyze("abc123hash");
        currentAnalyzer.close();
        currentAnalyzer = null;

        currentDb = new Database(dbPath);
        const commit = currentDb.prepare("SELECT * FROM commits WHERE hash = ?").get("abc123hash") as any;
        expect(commit).toBeDefined();
        expect(commit.message).toBe("Commit Message");
        currentDb.close();
        currentDb = null;
    });
});
