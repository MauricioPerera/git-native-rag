/**
 * Test suite for Gemma models (embedding and generation)
 * Requires: ollama pull embeddinggemma gemma3:270m functiongemma
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { OllamaClient } from "../src/ollama";
import { Indexer } from "../src/indexer";
import { SearchEngine } from "../src/search";
import * as fs from "fs-extra";
import Database from "better-sqlite3";

const OLLAMA_TIMEOUT = 180000; // 3 minutes for gemma models

const isOllamaRunning = async (): Promise<boolean> => {
    try {
        const response = await fetch("http://localhost:11434/api/tags");
        return response.ok;
    } catch {
        return false;
    }
};

// Cosine similarity helper
const cosineSim = (a: number[], b: number[]): number => {
    let dot = 0, magA = 0, magB = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        magA += a[i] * a[i];
        magB += b[i] * b[i];
    }
    return dot / (Math.sqrt(magA) * Math.sqrt(magB));
};

describe("Gemma Models Integration", async () => {
    const testDir = "gemma-test";
    const dbPath = `${testDir}/gemma-rag.sqlite`;

    let ollamaAvailable = false;
    let currentIndexer: Indexer | null = null;
    let currentSearcher: SearchEngine | null = null;
    let currentDb: Database.Database | null = null;

    const safeCleanup = async () => {
        if (currentSearcher) {
            try { currentSearcher.close(); } catch (e) { /* ignore */ }
            currentSearcher = null;
        }
        if (currentIndexer) {
            try { currentIndexer.close(); } catch (e) { /* ignore */ }
            currentIndexer = null;
        }
        if (currentDb) {
            try { currentDb.close(); } catch (e) { /* ignore */ }
            currentDb = null;
        }
        await new Promise(resolve => setTimeout(resolve, 100));
    };

    beforeAll(async () => {
        ollamaAvailable = await isOllamaRunning();
        if (!ollamaAvailable) {
            console.log("⚠️  Ollama not running, skipping Gemma tests");
            return;
        }

        await safeCleanup();
        if (fs.existsSync(testDir)) {
            try { await fs.remove(testDir); } catch (e) { /* ignore */ }
        }

        await fs.ensureDir(testDir);
        await fs.ensureDir(`${testDir}/src`);

        // Create sample files for testing
        await fs.writeFile(`${testDir}/src/auth.ts`, `
/**
 * Authentication module for user login and session management
 */
export class AuthService {
    async login(username: string, password: string): Promise<boolean> {
        const user = await this.findUser(username);
        if (!user) return false;
        return this.verifyPassword(password, user.passwordHash);
    }

    async logout(sessionId: string): Promise<void> {
        await this.invalidateSession(sessionId);
    }
}
`);

        await fs.writeFile(`${testDir}/src/database.ts`, `
/**
 * Database connection and query utilities for PostgreSQL
 */
export class DatabaseConnection {
    async connect(connectionString: string): Promise<void> {
        console.log("Connecting to PostgreSQL database...");
    }

    async query<T>(sql: string, params?: any[]): Promise<T[]> {
        return [];
    }

    async transaction<T>(callback: () => Promise<T>): Promise<T> {
        return callback();
    }
}
`);

        await fs.writeFile(`${testDir}/src/api.ts`, `
/**
 * REST API endpoints for the e-commerce application
 */
export class ApiRouter {
    routes = {
        "GET /users": this.getUsers,
        "POST /users": this.createUser,
        "GET /products": this.getProducts,
        "POST /orders": this.createOrder
    };
}
`);
    });

    afterAll(async () => {
        await safeCleanup();
        if (fs.existsSync(testDir)) {
            try { await fs.remove(testDir); } catch (e) { /* ignore */ }
        }
    });

    describe("embeddinggemma (Matryoshka)", () => {
        it("should generate embeddings with embeddinggemma", { timeout: OLLAMA_TIMEOUT }, async () => {
            if (!ollamaAvailable) return;

            const ollama = new OllamaClient();
            const embedding = await ollama.embed("embeddinggemma", "test query about authentication");

            expect(embedding).toBeDefined();
            expect(Array.isArray(embedding)).toBe(true);
            console.log(`\n  embeddinggemma dimension: ${embedding.length}`);
            expect(embedding.length).toBeGreaterThan(0);
        });

        it("should demonstrate semantic understanding with embeddinggemma", { timeout: OLLAMA_TIMEOUT }, async () => {
            if (!ollamaAvailable) return;

            const ollama = new OllamaClient();

            const loginEmbed = await ollama.embed("embeddinggemma", "user login credentials");
            const authEmbed = await ollama.embed("embeddinggemma", "authentication password verification");
            const dbEmbed = await ollama.embed("embeddinggemma", "SQL database connection query");
            const unrelatedEmbed = await ollama.embed("embeddinggemma", "pizza delivery restaurant menu");

            const loginAuthSim = cosineSim(loginEmbed, authEmbed);
            const loginDbSim = cosineSim(loginEmbed, dbEmbed);
            const loginPizzaSim = cosineSim(loginEmbed, unrelatedEmbed);

            console.log(`\n  embeddinggemma Semantic Analysis:`);
            console.log(`    login ↔ auth:     ${(loginAuthSim * 100).toFixed(1)}%`);
            console.log(`    login ↔ database: ${(loginDbSim * 100).toFixed(1)}%`);
            console.log(`    login ↔ pizza:    ${(loginPizzaSim * 100).toFixed(1)}%`);

            // Related concepts should score higher than unrelated
            expect(loginAuthSim).toBeGreaterThan(loginPizzaSim);
        });
    });

    describe("Model Comparison", () => {
        it("should compare nomic-embed-text vs embeddinggemma", { timeout: OLLAMA_TIMEOUT }, async () => {
            if (!ollamaAvailable) return;

            const ollama = new OllamaClient();
            const testQueries = [
                { query: "user authentication login", related: "password verification security", unrelated: "cooking recipes" },
                { query: "database SQL query", related: "PostgreSQL connection", unrelated: "weather forecast" },
                { query: "REST API endpoints", related: "HTTP routes controller", unrelated: "music playlist" }
            ];

            console.log("\n  Model Comparison (higher is better for related, lower for unrelated):");
            console.log("  ─".repeat(40));

            for (const model of ["nomic-embed-text", "embeddinggemma"]) {
                console.log(`\n  ${model}:`);

                let totalRelatedSim = 0;
                let totalUnrelatedSim = 0;

                for (const t of testQueries) {
                    const queryEmbed = await ollama.embed(model, t.query);
                    const relatedEmbed = await ollama.embed(model, t.related);
                    const unrelatedEmbed = await ollama.embed(model, t.unrelated);

                    const relatedSim = cosineSim(queryEmbed, relatedEmbed);
                    const unrelatedSim = cosineSim(queryEmbed, unrelatedEmbed);

                    totalRelatedSim += relatedSim;
                    totalUnrelatedSim += unrelatedSim;

                    console.log(`    "${t.query.substring(0, 20)}..." → related: ${(relatedSim * 100).toFixed(1)}%, unrelated: ${(unrelatedSim * 100).toFixed(1)}%`);
                }

                const avgRelated = totalRelatedSim / testQueries.length;
                const avgUnrelated = totalUnrelatedSim / testQueries.length;
                const discrimination = avgRelated - avgUnrelated;

                console.log(`    ── Average: related=${(avgRelated * 100).toFixed(1)}%, unrelated=${(avgUnrelated * 100).toFixed(1)}%, discrimination=${(discrimination * 100).toFixed(1)}%`);
            }
        });
    });

    describe("gemma3:270m Generation", () => {
        it("should generate text summaries with gemma3:270m", { timeout: OLLAMA_TIMEOUT }, async () => {
            if (!ollamaAvailable) return;

            const ollama = new OllamaClient();

            const codeSnippet = `
export class AuthService {
    async login(username: string, password: string): Promise<boolean> {
        const user = await this.findUser(username);
        return this.verifyPassword(password, user.passwordHash);
    }
}`;

            const prompt = `Describe this code in one sentence:\n${codeSnippet}`;
            const summary = await ollama.generate("gemma3:270m", prompt);

            console.log(`\n  gemma3:270m Code Summary:`);
            console.log(`    ${summary.substring(0, 200)}...`);

            expect(summary).toBeDefined();
            expect(summary.length).toBeGreaterThan(10);
            // Should mention something about authentication/login
            const lowerSummary = summary.toLowerCase();
            expect(
                lowerSummary.includes("auth") ||
                lowerSummary.includes("login") ||
                lowerSummary.includes("user") ||
                lowerSummary.includes("password") ||
                lowerSummary.includes("verify") ||
                lowerSummary.includes("class")
            ).toBe(true);
        });
    });

    describe("Full RAG Pipeline with embeddinggemma", () => {
        it("should index and search using embeddinggemma", { timeout: OLLAMA_TIMEOUT }, async () => {
            if (!ollamaAvailable) return;

            const ollama = new OllamaClient();

            // Get actual dimension from embeddinggemma
            const sampleEmbed = await ollama.embed("embeddinggemma", "test");
            const dimension = sampleEmbed.length;
            console.log(`\n  Using embeddinggemma with dimension: ${dimension}`);

            const manifest = {
                version: "1.0",
                tool: "git-native-rag",
                config: {
                    embeddingModel: "embeddinggemma",
                    summaryModel: "gemma3:270m",
                    provider: "ollama",
                    maxContextTokens: 512,
                    embeddingDimension: dimension
                },
                entries: [
                    { file: `${testDir}/src/auth.ts`, hash: "auth-hash", chunks: [] },
                    { file: `${testDir}/src/database.ts`, hash: "db-hash", chunks: [] },
                    { file: `${testDir}/src/api.ts`, hash: "api-hash", chunks: [] }
                ],
                directories: [
                    { path: `${testDir}/src`, level: 0 }
                ]
            };

            // Index files
            currentIndexer = new Indexer(dbPath, ollama);
            await currentIndexer.build(manifest as any);
            currentIndexer.close();
            currentIndexer = null;

            // Verify indexing
            currentDb = new Database(dbPath);
            const vectorCount = currentDb.prepare("SELECT COUNT(*) as count FROM vectors").get() as any;
            console.log(`  Indexed ${vectorCount.count} vectors`);
            expect(vectorCount.count).toBeGreaterThan(0);
            currentDb.close();
            currentDb = null;

            // Search tests
            currentSearcher = new SearchEngine(dbPath, ollama);

            // Test 1: Authentication query
            const authResults = await currentSearcher.search(manifest.config, "user login password", 3);
            console.log(`\n  Query: "user login password"`);
            authResults.forEach((r, i) => {
                console.log(`    ${i + 1}. ${r.path} (${(r.similarity * 100).toFixed(1)}%)`);
            });
            expect(authResults.some(r => r.path.includes("auth.ts"))).toBe(true);

            // Test 2: Database query
            const dbResults = await currentSearcher.search(manifest.config, "SQL PostgreSQL connection", 3);
            console.log(`\n  Query: "SQL PostgreSQL connection"`);
            dbResults.forEach((r, i) => {
                console.log(`    ${i + 1}. ${r.path} (${(r.similarity * 100).toFixed(1)}%)`);
            });
            expect(dbResults.some(r => r.path.includes("database.ts"))).toBe(true);

            // Test 3: API query
            const apiResults = await currentSearcher.search(manifest.config, "REST HTTP endpoints routes", 3);
            console.log(`\n  Query: "REST HTTP endpoints routes"`);
            apiResults.forEach((r, i) => {
                console.log(`    ${i + 1}. ${r.path} (${(r.similarity * 100).toFixed(1)}%)`);
            });
            expect(apiResults.some(r => r.path.includes("api.ts"))).toBe(true);

            currentSearcher.close();
            currentSearcher = null;
        });
    });
});
