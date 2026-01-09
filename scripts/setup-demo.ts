#!/usr/bin/env npx tsx
/**
 * Demo Setup Script
 * Creates sample data and initializes the RAG system for testing
 */
import * as fs from "fs-extra";
import Database from "better-sqlite3";
import { OllamaClient } from "../src/ollama";
import { Indexer } from "../src/indexer";

const MANIFEST_PATH = ".rag/manifest.json";
const DB_PATH = "rag.sqlite";
const DEMO_DIR = "demo-project";

async function isOllamaRunning(): Promise<boolean> {
    try {
        const response = await fetch("http://localhost:11434/api/tags");
        return response.ok;
    } catch {
        return false;
    }
}

async function setupDemo() {
    console.log("🚀 Git-Native RAG Demo Setup\n");

    // Check Ollama
    const ollamaOk = await isOllamaRunning();
    if (!ollamaOk) {
        console.error("❌ Ollama is not running. Please start it with: ollama serve");
        process.exit(1);
    }
    console.log("✓ Ollama is running");

    // Create demo project structure
    console.log("\n📁 Creating demo project...");

    await fs.ensureDir(DEMO_DIR);
    await fs.ensureDir(`${DEMO_DIR}/src`);
    await fs.ensureDir(`${DEMO_DIR}/src/services`);
    await fs.ensureDir(`${DEMO_DIR}/src/utils`);
    await fs.ensureDir(".rag");

    // Create sample files
    await fs.writeFile(`${DEMO_DIR}/src/services/auth.service.ts`, `
/**
 * Authentication Service
 * Handles user login, logout, and session management
 */
export class AuthService {
    private sessions: Map<string, UserSession> = new Map();

    async login(username: string, password: string): Promise<string | null> {
        const user = await this.validateCredentials(username, password);
        if (!user) return null;

        const sessionId = this.generateSessionId();
        this.sessions.set(sessionId, { userId: user.id, createdAt: new Date() });
        return sessionId;
    }

    async logout(sessionId: string): Promise<void> {
        this.sessions.delete(sessionId);
    }

    isAuthenticated(sessionId: string): boolean {
        return this.sessions.has(sessionId);
    }

    private async validateCredentials(username: string, password: string) {
        // Validate against database
        return { id: 1, username };
    }

    private generateSessionId(): string {
        return Math.random().toString(36).substring(2);
    }
}

interface UserSession {
    userId: number;
    createdAt: Date;
}
`);

    await fs.writeFile(`${DEMO_DIR}/src/services/database.service.ts`, `
/**
 * Database Service
 * PostgreSQL connection management and query execution
 */
export class DatabaseService {
    private pool: any;

    async connect(connectionString: string): Promise<void> {
        console.log("Connecting to PostgreSQL database...");
        // Initialize connection pool
    }

    async query<T>(sql: string, params?: any[]): Promise<T[]> {
        // Execute parameterized query
        return [];
    }

    async transaction<T>(callback: (client: any) => Promise<T>): Promise<T> {
        // Start transaction, execute callback, commit/rollback
        const client = await this.getClient();
        try {
            await client.query('BEGIN');
            const result = await callback(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
    }

    private async getClient() {
        return this.pool.connect();
    }
}
`);

    await fs.writeFile(`${DEMO_DIR}/src/services/api.controller.ts`, `
/**
 * REST API Controller
 * HTTP endpoint handlers for the application
 */
export class ApiController {
    constructor(
        private authService: AuthService,
        private userService: UserService
    ) {}

    // GET /api/users
    async getUsers(req: Request, res: Response) {
        const users = await this.userService.findAll();
        res.json(users);
    }

    // POST /api/users
    async createUser(req: Request, res: Response) {
        const { username, email, password } = req.body;
        const user = await this.userService.create({ username, email, password });
        res.status(201).json(user);
    }

    // GET /api/products
    async getProducts(req: Request, res: Response) {
        const products = await this.productService.findAll();
        res.json(products);
    }

    // POST /api/orders
    async createOrder(req: Request, res: Response) {
        const { items, shippingAddress } = req.body;
        const order = await this.orderService.create({ items, shippingAddress });
        res.status(201).json(order);
    }
}
`);

    await fs.writeFile(`${DEMO_DIR}/src/utils/validation.ts`, `
/**
 * Validation Utilities
 * Input validation and sanitization helpers
 */
export function isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
}

export function isValidPassword(password: string): boolean {
    // At least 8 chars, 1 uppercase, 1 lowercase, 1 number
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[a-zA-Z\d]{8,}$/;
    return passwordRegex.test(password);
}

export function sanitizeInput(input: string): string {
    return input.trim().replace(/[<>]/g, '');
}

export function validateUserInput(data: UserInput): ValidationResult {
    const errors: string[] = [];

    if (!data.username || data.username.length < 3) {
        errors.push("Username must be at least 3 characters");
    }

    if (!isValidEmail(data.email)) {
        errors.push("Invalid email format");
    }

    if (!isValidPassword(data.password)) {
        errors.push("Password must be at least 8 chars with uppercase, lowercase, and number");
    }

    return { valid: errors.length === 0, errors };
}
`);

    await fs.writeFile(`${DEMO_DIR}/src/utils/logger.ts`, `
/**
 * Logger Utility
 * Structured logging for the application
 */
export enum LogLevel {
    DEBUG = 0,
    INFO = 1,
    WARN = 2,
    ERROR = 3
}

export class Logger {
    constructor(private context: string, private minLevel: LogLevel = LogLevel.INFO) {}

    debug(message: string, data?: any) {
        this.log(LogLevel.DEBUG, message, data);
    }

    info(message: string, data?: any) {
        this.log(LogLevel.INFO, message, data);
    }

    warn(message: string, data?: any) {
        this.log(LogLevel.WARN, message, data);
    }

    error(message: string, error?: Error) {
        this.log(LogLevel.ERROR, message, { error: error?.message, stack: error?.stack });
    }

    private log(level: LogLevel, message: string, data?: any) {
        if (level < this.minLevel) return;

        const timestamp = new Date().toISOString();
        const levelName = LogLevel[level];
        console.log(JSON.stringify({ timestamp, level: levelName, context: this.context, message, ...data }));
    }
}
`);

    await fs.writeFile(`${DEMO_DIR}/README.md`, `
# Demo Project

This is a sample project demonstrating the Git-Native RAG system.

## Structure
- \`src/services/\` - Business logic services
  - auth.service.ts - User authentication
  - database.service.ts - Database operations
  - api.controller.ts - REST API endpoints
- \`src/utils/\` - Utility functions
  - validation.ts - Input validation
  - logger.ts - Logging utilities

## Features
- User authentication with session management
- PostgreSQL database integration
- RESTful API endpoints
- Input validation and sanitization
`);

    console.log("  ✓ Created demo project with sample files");

    // Create manifest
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
            { file: `${DEMO_DIR}/src/services/auth.service.ts`, hash: "auth-hash", chunks: [] },
            { file: `${DEMO_DIR}/src/services/database.service.ts`, hash: "db-hash", chunks: [] },
            { file: `${DEMO_DIR}/src/services/api.controller.ts`, hash: "api-hash", chunks: [] },
            { file: `${DEMO_DIR}/src/utils/validation.ts`, hash: "valid-hash", chunks: [] },
            { file: `${DEMO_DIR}/src/utils/logger.ts`, hash: "log-hash", chunks: [] }
        ],
        directories: [
            { path: `${DEMO_DIR}/src`, level: 0 },
            { path: `${DEMO_DIR}/src/services`, level: 1 },
            { path: `${DEMO_DIR}/src/utils`, level: 1 }
        ]
    };

    await fs.writeJSON(MANIFEST_PATH, manifest, { spaces: 2 });
    console.log("  ✓ Created manifest");

    // Build index with real embeddings
    console.log("\n🔧 Building RAG index with embeddinggemma...");
    console.log("  (This may take a minute)");

    const ollama = new OllamaClient();
    const indexer = new Indexer(DB_PATH, ollama);
    await indexer.build(manifest as any);
    indexer.close();

    console.log("  ✓ Index built successfully");

    // Show stats
    const db = new Database(DB_PATH);
    const vectorCount = db.prepare("SELECT COUNT(*) as count FROM vectors").get() as any;
    const dirCount = db.prepare("SELECT COUNT(*) as count FROM directories").get() as any;
    db.close();

    console.log(`\n📊 Demo Stats:`);
    console.log(`   Files indexed: ${manifest.entries.length}`);
    console.log(`   Vectors stored: ${vectorCount.count}`);
    console.log(`   Directories: ${dirCount.count}`);

    console.log(`\n✅ Demo setup complete!`);
    console.log(`\n📝 Next steps:`);
    console.log(`   1. Start the dashboard:  npx tsx src/cli.ts ui`);
    console.log(`   2. Search from CLI:      npx tsx src/cli.ts search "authentication login"`);
    console.log(`   3. Start MCP server:     npx tsx src/cli.ts mcp`);
}

setupDemo().catch(console.error);
