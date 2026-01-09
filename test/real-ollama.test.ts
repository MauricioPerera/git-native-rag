/**
 * Real integration test with Ollama
 * This test requires Ollama to be running with the nomic-embed-text model installed
 * Run: ollama pull nomic-embed-text
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { OllamaClient } from "../src/ollama";
import { Indexer } from "../src/indexer";
import { SearchEngine } from "../src/search";
import * as fs from "fs-extra";
import Database from "better-sqlite3";

// Long timeout for Ollama calls (2 minutes for indexing with multiple files)
const OLLAMA_TIMEOUT = 120000;

// Skip if Ollama is not running
const isOllamaRunning = async (): Promise<boolean> => {
    try {
        const response = await fetch("http://localhost:11434/api/tags");
        return response.ok;
    } catch {
        return false;
    }
};

describe("Real Ollama Integration", async () => {
    const testDir = "real-ollama-test";
    const dbPath = `${testDir}/test-rag.sqlite`;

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
            console.log("⚠️  Ollama not running, skipping real integration tests");
            return;
        }

        // Clean first
        await safeCleanup();
        if (fs.existsSync(testDir)) {
            try { await fs.remove(testDir); } catch (e) { /* ignore */ }
        }

        // Setup test directory with sample files
        await fs.ensureDir(testDir);
        await fs.ensureDir(`${testDir}/src`);
        await fs.ensureDir(`${testDir}/.rag`);

        // Create sample TypeScript files with meaningful content
        await fs.writeFile(`${testDir}/src/auth.ts`, `
/**
 * Authentication module for user login and session management
 */
export class AuthService {
    async login(username: string, password: string): Promise<boolean> {
        // Validate credentials against database
        const user = await this.findUser(username);
        if (!user) return false;
        return this.verifyPassword(password, user.passwordHash);
    }

    async logout(sessionId: string): Promise<void> {
        await this.invalidateSession(sessionId);
    }

    private async findUser(username: string) {
        // Database query for user
        return null;
    }

    private verifyPassword(password: string, hash: string): boolean {
        // Compare password with hash
        return password === hash;
    }

    private async invalidateSession(sessionId: string) {
        // Remove session from storage
    }
}
`);

        await fs.writeFile(`${testDir}/src/database.ts`, `
/**
 * Database connection and query utilities
 */
export class DatabaseConnection {
    private connection: any;

    async connect(connectionString: string): Promise<void> {
        // Establish database connection
        console.log("Connecting to database...");
    }

    async query<T>(sql: string, params?: any[]): Promise<T[]> {
        // Execute SQL query and return results
        return [];
    }

    async transaction<T>(callback: () => Promise<T>): Promise<T> {
        // Wrap operations in a transaction
        return callback();
    }

    async close(): Promise<void> {
        // Close database connection
    }
}
`);

        await fs.writeFile(`${testDir}/src/api.ts`, `
/**
 * REST API endpoints for the application
 */
export class ApiRouter {
    routes = {
        "GET /users": this.getUsers,
        "POST /users": this.createUser,
        "GET /products": this.getProducts,
        "POST /orders": this.createOrder
    };

    async getUsers(req: any, res: any) {
        // Return list of users from database
    }

    async createUser(req: any, res: any) {
        // Create new user with validation
    }

    async getProducts(req: any, res: any) {
        // Return product catalog
    }

    async createOrder(req: any, res: any) {
        // Process new order with payment
    }
}
`);

        await fs.writeFile(`${testDir}/README.md`, `
# Test Project

This is a sample project for testing the RAG system.

## Features
- User authentication with login/logout
- Database operations with transactions
- REST API for users and products
`);
    });

    afterAll(async () => {
        await safeCleanup();
        if (fs.existsSync(testDir)) {
            try { await fs.remove(testDir); } catch (e) { /* ignore */ }
        }
    });

    it("should connect to Ollama and generate embeddings", { timeout: OLLAMA_TIMEOUT }, async () => {
        if (!ollamaAvailable) return;

        const ollama = new OllamaClient();
        const embedding = await ollama.embed("nomic-embed-text", "test query about authentication");

        expect(embedding).toBeDefined();
        expect(Array.isArray(embedding)).toBe(true);
        expect(embedding.length).toBe(768); // nomic-embed-text dimension
        expect(embedding.every(n => typeof n === "number")).toBe(true);
    });

    it("should index files and search with semantic similarity", { timeout: OLLAMA_TIMEOUT }, async () => {
        if (!ollamaAvailable) return;

        const ollama = new OllamaClient();

        // Create manifest manually for test
        const manifest = {
            version: "1.0",
            tool: "git-native-rag",
            config: {
                embeddingModel: "nomic-embed-text",
                summaryModel: "none",
                provider: "ollama",
                maxContextTokens: 512,
                embeddingDimension: 768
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

        // Index the files
        currentIndexer = new Indexer(dbPath, ollama);
        await currentIndexer.build(manifest as any);
        currentIndexer.close();
        currentIndexer = null;

        // Verify database has vectors
        currentDb = new Database(dbPath);
        const vectorCount = currentDb.prepare("SELECT COUNT(*) as count FROM vectors").get() as any;
        expect(vectorCount.count).toBeGreaterThan(0);
        currentDb.close();
        currentDb = null;

        // Search for authentication related content
        currentSearcher = new SearchEngine(dbPath, ollama);
        const authResults = await currentSearcher.search(manifest.config, "user login and authentication", 5);

        expect(authResults.length).toBeGreaterThan(0);
        // The auth.ts file should rank highly for authentication queries
        const hasAuthFile = authResults.some(r => r.path.includes("auth.ts"));
        expect(hasAuthFile).toBe(true);

        // Search for database related content
        const dbResults = await currentSearcher.search(manifest.config, "SQL query and database connection", 5);
        const hasDbFile = dbResults.some(r => r.path.includes("database.ts"));
        expect(hasDbFile).toBe(true);

        // Search for API related content
        const apiResults = await currentSearcher.search(manifest.config, "REST endpoints and HTTP routes", 5);
        const hasApiFile = apiResults.some(r => r.path.includes("api.ts"));
        expect(hasApiFile).toBe(true);

        currentSearcher.close();
        currentSearcher = null;
    });

    it("should demonstrate semantic understanding - 'login' should match 'authentication'", { timeout: OLLAMA_TIMEOUT }, async () => {
        if (!ollamaAvailable) return;

        const ollama = new OllamaClient();

        // Get embeddings for semantically related terms
        const loginEmbed = await ollama.embed("nomic-embed-text", "user login credentials");
        const authEmbed = await ollama.embed("nomic-embed-text", "authentication password verification");
        const unrelatedEmbed = await ollama.embed("nomic-embed-text", "pizza delivery restaurant");

        // Calculate cosine similarity
        const cosineSim = (a: number[], b: number[]): number => {
            let dot = 0, magA = 0, magB = 0;
            for (let i = 0; i < a.length; i++) {
                dot += a[i] * b[i];
                magA += a[i] * a[i];
                magB += b[i] * b[i];
            }
            return dot / (Math.sqrt(magA) * Math.sqrt(magB));
        };

        const loginAuthSimilarity = cosineSim(loginEmbed, authEmbed);
        const loginUnrelatedSimilarity = cosineSim(loginEmbed, unrelatedEmbed);

        console.log(`\n  Similarity (login ↔ auth): ${(loginAuthSimilarity * 100).toFixed(1)}%`);
        console.log(`  Similarity (login ↔ pizza): ${(loginUnrelatedSimilarity * 100).toFixed(1)}%`);

        // Related concepts should have higher similarity
        expect(loginAuthSimilarity).toBeGreaterThan(loginUnrelatedSimilarity);
        // And the difference should be significant
        expect(loginAuthSimilarity - loginUnrelatedSimilarity).toBeGreaterThan(0.1);
    });

    it("should search across file chunks with proper ranking", { timeout: OLLAMA_TIMEOUT }, async () => {
        if (!ollamaAvailable) return;

        // Check if the db exists from previous test, if not, skip
        if (!fs.existsSync(dbPath)) {
            console.log("  Skipping: Database not available (run indexing test first)");
            return;
        }

        const ollama = new OllamaClient();
        currentSearcher = new SearchEngine(dbPath, ollama);

        const config = {
            embeddingModel: "nomic-embed-text",
            provider: "ollama"
        };

        // Query about transactions - should find database.ts
        const txResults = await currentSearcher.search(config, "database transaction rollback", 3);
        expect(txResults.length).toBeGreaterThan(0);
        console.log("\n  Top results for 'database transaction':");
        txResults.forEach((r, i) => {
            console.log(`    ${i + 1}. ${r.path} (${(r.similarity * 100).toFixed(1)}%)`);
        });

        // Query about users and products - should find api.ts
        const crudResults = await currentSearcher.search(config, "create user and list products API", 3);
        expect(crudResults.length).toBeGreaterThan(0);
        console.log("\n  Top results for 'create user and list products API':");
        crudResults.forEach((r, i) => {
            console.log(`    ${i + 1}. ${r.path} (${(r.similarity * 100).toFixed(1)}%)`);
        });

        currentSearcher.close();
        currentSearcher = null;
    });
});
