import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { ProviderFactory } from "../src/provider";
import { OllamaClient } from "../src/ollama";
import { Clusterer } from "../src/clusterer";
import { AgentAutomator } from "../src/automator";
import * as fs from "fs-extra";
import Database from "better-sqlite3";

vi.mock("../src/ollama");

describe("Feature Suite - Clusterer & Automator", () => {
    const dbPath = "features-actual.sqlite";
    const agentsPath = "AGENTS.md";

    beforeEach(async () => {
        if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
        if (fs.existsSync(agentsPath)) fs.unlinkSync(agentsPath);

        const db = new Database(dbPath);
        db.exec(`
            CREATE TABLE vectors (file TEXT, range_start INTEGER, range_end INTEGER, embedding BLOB, cluster_id INTEGER);
            CREATE TABLE directories (path TEXT, embedding BLOB, summary TEXT, level INTEGER);
            CREATE TABLE commits (hash TEXT, summary TEXT, date TEXT);
        `);
        db.close();
    });

    afterAll(() => {
        if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
        if (fs.existsSync(agentsPath)) fs.unlinkSync(agentsPath);
    });

    it("ProviderFactory should return OllamaClient", () => {
        const provider = ProviderFactory.getProvider("ollama");
        expect(provider).toBeInstanceOf(OllamaClient);
    });

    it("Clusterer should assign cluster IDs based on distance", async () => {
        const db = new Database(dbPath);
        const insert = db.prepare("INSERT INTO vectors (file, range_start, range_end, embedding) VALUES (?, ?, ?, ?)");

        // Mock 2 distinct groups of vectors
        const vec1 = Buffer.from(new Int8Array([10, 10, 10]).buffer);
        const vec2 = Buffer.from(new Int8Array([-10, -10, -10]).buffer);

        insert.run("a.ts", 1, 10, vec1);
        insert.run("b.ts", 1, 10, vec2);
        db.close();

        const clusterer = new Clusterer(dbPath);
        await clusterer.cluster(2); // 2 clusters (only k parameter)
        clusterer.close();

        const dbVerify = new Database(dbPath);
        const results = dbVerify.prepare("SELECT cluster_id FROM vectors").all() as any[];
        expect(results[0].cluster_id).not.toBe(results[1].cluster_id);
        dbVerify.close();
    });

    it("AgentAutomator should inject sections into AGENTS.md", async () => {
        // Setup minimal DB data with clusters
        const db = new Database(dbPath);
        db.prepare("INSERT INTO directories (path, level, summary) VALUES (?, ?, ?)").run("src", 0, "Core logic");
        db.prepare("INSERT INTO vectors (file, range_start, range_end, cluster_id) VALUES (?, ?, ?, ?)").run("src/api.ts", 1, 10, 1);
        db.close();

        const automator = new AgentAutomator(dbPath);

        const manifest = {
            entries: [{ file: "src/api.ts", hash: "abc", chunks: [] }],
            directories: [{ path: "src", level: 0 }]
        };

        await automator.enrich(manifest as any);
        automator.close();

        const content = await fs.readFile(agentsPath, "utf8");
        expect(content).toContain("## Project Overview");
        expect(content).toContain("tracked files");
    });
});
