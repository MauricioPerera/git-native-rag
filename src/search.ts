import Database from "better-sqlite3";
import { EmbeddingProvider, ProviderFactory } from "./provider";
import { dequantizeInt8, cosineSimilarity, quantizeInt8 } from "./utils";

export interface SearchResult {
    path: string;
    type: "file" | "directory" | "commit";
    similarity: number;
    extra?: string;
    range_start?: number;
    range_end?: number;
    cluster_id?: number | null;
}

export class SearchEngine {
    private db: Database.Database;
    private provider: EmbeddingProvider;

    constructor(dbPath: string = "rag.sqlite", provider?: EmbeddingProvider) {
        this.db = new Database(dbPath);
        this.provider = provider || ProviderFactory.getProvider("ollama");
    }

    close() { this.db.close(); }

    async search(config: any, query: string, limit: number = 5): Promise<SearchResult[]> {
        const queryEmbedding = await this.provider.embed(config.embeddingModel, query);
        const slicedQuery = queryEmbedding.slice(0, config.embeddingDimension);
        const queryInt8 = quantizeInt8(slicedQuery);
        const queryVector = dequantizeInt8(queryInt8);
        const results: SearchResult[] = [];

        const vectors = this.db.prepare("SELECT file, range_start, range_end, embedding, cluster_id FROM vectors").all() as any[];
        for (const row of vectors) {
            const storedInt8 = new Int8Array(row.embedding.buffer, row.embedding.byteOffset, row.embedding.byteLength);
            const storedVector = dequantizeInt8(storedInt8);
            const similarity = cosineSimilarity(queryVector, storedVector);
            results.push({ path: row.file, type: "file", similarity, range_start: row.range_start, range_end: row.range_end, cluster_id: row.cluster_id });
        }

        const dirs = this.db.prepare("SELECT path, embedding FROM directories WHERE embedding IS NOT NULL").all() as any[];
        for (const dir of dirs) {
            const storedInt8 = new Int8Array(dir.embedding.buffer, dir.embedding.byteOffset, dir.embedding.byteLength);
            const storedVector = dequantizeInt8(storedInt8);
            const similarity = cosineSimilarity(queryVector, storedVector);
            results.push({ path: dir.path, type: "directory", similarity });
        }

        const commits = this.db.prepare("SELECT hash, message, embedding FROM commits WHERE embedding IS NOT NULL").all() as any[];
        for (const commit of commits) {
            const storedInt8 = new Int8Array(commit.embedding.buffer, commit.embedding.byteOffset, commit.embedding.byteLength);
            const storedVector = dequantizeInt8(storedInt8);
            const similarity = cosineSimilarity(queryVector, storedVector);
            results.push({ path: commit.hash, type: "commit", similarity, extra: commit.message });
        }

        return results.sort((a, b) => b.similarity - a.similarity).slice(0, limit);
    }
}
