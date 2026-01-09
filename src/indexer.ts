import Database from "better-sqlite3";
import * as fs from "fs-extra";
import { EmbeddingProvider, ProviderFactory } from "./provider";
import { quantizeInt8 } from "./utils";
import { Manifest } from "./schema";

import { ChunkInfo, ChunkFactory } from "./chunker";

export class Indexer {
    private db: Database.Database;
    private provider: EmbeddingProvider;

    constructor(dbPath: string = "rag.sqlite", provider?: EmbeddingProvider) {
        this.db = new Database(dbPath);
        this.provider = provider || ProviderFactory.getProvider("ollama");
        this.initSchema();
    }

    private initSchema() {
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS vectors (file TEXT, hash TEXT, range_start INTEGER, range_end INTEGER, embedding BLOB, cluster_id INTEGER, PRIMARY KEY (file, range_start, range_end));
            CREATE TABLE IF NOT EXISTS commits (hash TEXT PRIMARY KEY, author TEXT, date TEXT, message TEXT, summary TEXT, embedding BLOB);
            CREATE TABLE IF NOT EXISTS directories (path TEXT PRIMARY KEY, embedding BLOB, summary TEXT);
        `);
    }

    close() { this.db.close(); }

    async build(manifest: Manifest): Promise<void> {
        for (const entry of manifest.entries) {
            const existing = this.db.prepare("SELECT hash FROM vectors WHERE file = ? LIMIT 1").get(entry.file) as any;
            if (existing?.hash === entry.hash) { console.log(`Skipping ${entry.file} (Already indexed)`); continue; }
            this.db.prepare("DELETE FROM vectors WHERE file = ?").run(entry.file);
            console.log(`Indexing ${entry.file}...`);
            if (!fs.existsSync(entry.file)) continue;

            const content = await fs.readFile(entry.file, "utf-8");
            const chunks = this.getChunksForEntry(content, entry, manifest.config.maxContextTokens);

            for (const chunk of chunks) {
                const embedding = await this.provider.embed(manifest.config.embeddingModel, chunk.text);
                const slicedEmbedding = embedding.slice(0, manifest.config.embeddingDimension);
                const int8Embedding = quantizeInt8(slicedEmbedding);
                this.db.prepare("INSERT OR REPLACE INTO vectors (file, hash, range_start, range_end, embedding) VALUES (?, ?, ?, ?, ?)")
                    .run(entry.file, entry.hash, chunk.start, chunk.end, Buffer.from(int8Embedding.buffer));
            }
        }
        await this.updateDirectoryCentroids(manifest);
        console.log("Local RAG database built successfully.");
    }

    private getChunksForEntry(content: string, entry: any, maxContextTokens: number): ChunkInfo[] {
        if (entry.chunks?.length > 0) {
            return entry.chunks.map((chunk: any) => this.getTextRange(content, chunk.range[0], chunk.range[1]));
        }
        const chunker = ChunkFactory.getChunker(entry.file);
        return chunker.chunk(content, maxContextTokens);
    }

    private getTextRange(content: string, start: number, end: number): ChunkInfo {
        const lines = content.split("\n");
        return { text: lines.slice(start - 1, end).join("\n"), start, end };
    }

    async updateDirectoryCentroids(manifest: Manifest): Promise<void> {
        for (const dir of manifest.directories) {
            const vectors = this.db.prepare("SELECT embedding FROM vectors WHERE file LIKE ?").all(`${dir.path}/%`) as any[];
            if (vectors.length === 0) continue;
            const dimension = vectors[0].embedding.length;
            const centroid = new Float64Array(dimension);
            for (const v of vectors) {
                const int8 = new Int8Array(v.embedding.buffer, v.embedding.byteOffset, v.embedding.byteLength);
                for (let i = 0; i < dimension; i++) centroid[i] += int8[i] / 127;
            }
            for (let i = 0; i < dimension; i++) centroid[i] /= vectors.length;
            const int8Centroid = quantizeInt8(Array.from(centroid));
            this.db.prepare("INSERT OR REPLACE INTO directories (path, embedding) VALUES (?, ?)").run(dir.path, Buffer.from(int8Centroid.buffer));
        }
    }
}
