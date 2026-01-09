import { execSync } from "child_process";
import Database from "better-sqlite3";
import { OllamaClient } from "./ollama";
import { quantizeInt8 } from "./utils";
import { Config } from "./schema";

export class CommitAnalyzer {
    private db: Database.Database;
    private ollama: OllamaClient;

    constructor(private config: Config, dbPath: string = "rag.sqlite", ollama?: OllamaClient) {
        this.db = new Database(dbPath);
        this.ollama = ollama || new OllamaClient();
        this.db.exec("CREATE TABLE IF NOT EXISTS commits (hash TEXT PRIMARY KEY, author TEXT, date TEXT, message TEXT, summary TEXT, embedding BLOB)");
    }

    close() { this.db.close(); }

    async analyze(ref: string = "HEAD"): Promise<void> {
        const commitInfo = this.getCommitInfo(ref);
        const textToEmbed = `${commitInfo.message}\n\nFiles changed:\n${commitInfo.files.join("\n")}`;
        const embedding = await this.ollama.embed(this.config.embeddingModel, textToEmbed);
        const int8Embedding = quantizeInt8(embedding);
        this.db.prepare("INSERT OR REPLACE INTO commits (hash, author, date, message, embedding) VALUES (?, ?, ?, ?, ?)")
            .run(commitInfo.hash, commitInfo.author, commitInfo.date, commitInfo.message, Buffer.from(int8Embedding.buffer));
        console.log(`Analyzed commit ${commitInfo.hash.substring(0, 7)}: ${commitInfo.message.substring(0, 50)}`);
    }

    private getCommitInfo(ref: string): { hash: string; author: string; date: string; message: string; files: string[] } {
        const info = execSync(`git show --format="%H|%an|%ai|%s" --name-only ${ref}`, { encoding: "utf-8" });
        const lines = info.trim().split("\n");
        const [hash, author, date, message] = lines[0].split("|");
        return { hash, author, date, message, files: lines.slice(2).filter(f => f.length > 0) };
    }
}
