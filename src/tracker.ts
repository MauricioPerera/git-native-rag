import { execSync } from "child_process";
import * as fs from "fs-extra";
import * as path from "path";
import ignore, { Ignore } from "ignore";
import { ManifestSchema, Manifest, FileEntry, DirectoryEntry } from "./schema";

export class Tracker {
    private ignoreCache: Map<string, Ignore> = new Map();

    constructor(private manifestPath: string) {}

    async init(): Promise<void> {
        console.log("Initializing RAG manifest...");
        this.ensureRagIgnore();
        this.ensureAgentsMd();

        const config = {
            embeddingModel: "nomic-embed-text",
            summaryModel: "llama3.2",
            provider: "ollama",
            maxContextTokens: 4096,
            embeddingDimension: 768
        };

        const files = this.getGitFiles();
        const entries: FileEntry[] = files.map(file => ({
            file,
            hash: this.getFileHash(file),
            chunks: []
        }));

        const directories = this.discoverDirectories(files);
        const manifest = { version: 1, tool: "git-native-rag", config, entries, directories };

        await fs.ensureDir(path.dirname(this.manifestPath));
        await fs.writeJSON(this.manifestPath, manifest, { spaces: 2 });
        console.log(`Manifest created: ${this.manifestPath}`);
    }

    async sync(): Promise<void> {
        if (!fs.existsSync(this.manifestPath)) {
            throw new Error("Manifest not found. Run 'init' first.");
        }

        const manifest = ManifestSchema.parse(await fs.readJSON(this.manifestPath));
        const currentFiles = this.getGitFiles();
        const existingFiles = new Set(manifest.entries.map(e => e.file));

        for (const file of currentFiles) {
            if (!existingFiles.has(file)) {
                manifest.entries.push({ file, hash: this.getFileHash(file), chunks: [] });
            }
        }

        manifest.entries = manifest.entries.filter(entry => {
            if (!currentFiles.includes(entry.file)) return false;
            entry.hash = this.getFileHash(entry.file);
            return true;
        });

        manifest.directories = this.discoverDirectories(currentFiles);
        await fs.writeJSON(this.manifestPath, manifest, { spaces: 2 });
        console.log("Manifest synced.");
    }

    private ensureRagIgnore(): void {
        if (!fs.existsSync(".ragignore")) {
            fs.writeFileSync(".ragignore", "# Patterns to exclude from RAG indexing\nnode_modules\n.git\n");
        }
    }

    private ensureAgentsMd(): void {
        if (!fs.existsSync("AGENTS.md")) {
            fs.writeFileSync("AGENTS.md", "# AGENTS.md\n\nThis file provides context for AI agents working with this codebase.\n");
        }
    }

    private getGitFiles(): string[] {
        try {
            const output = execSync("git ls-files", { encoding: "utf-8" });
            const allFiles = output.trim().split("\n").filter(f => f.length > 0);
            return this.filterIgnoredFiles(allFiles);
        } catch {
            throw new Error("Failed to list git files. Is this a git repository?");
        }
    }

    private filterIgnoredFiles(files: string[]): string[] {
        return files.filter(file => {
            const parts = file.split("/");
            let currentPath = "";
            for (let i = 0; i < parts.length; i++) {
                const ragIgnorePath = currentPath ? `${currentPath}/.ragignore` : ".ragignore";
                const ig = this.getIgnoreForPath(ragIgnorePath, currentPath);
                const relativePath = parts.slice(i).join("/");
                if (ig && ig.ignores(relativePath)) return false;
                currentPath = currentPath ? `${currentPath}/${parts[i]}` : parts[i];
            }
            return true;
        });
    }

    private getIgnoreForPath(ragIgnorePath: string, basePath: string): Ignore | null {
        if (this.ignoreCache.has(ragIgnorePath)) return this.ignoreCache.get(ragIgnorePath)!;
        if (fs.existsSync(ragIgnorePath)) {
            const content = fs.readFileSync(ragIgnorePath, "utf-8");
            const ig = ignore().add(content);
            this.ignoreCache.set(ragIgnorePath, ig);
            return ig;
        }
        return null;
    }

    private getFileHash(file: string): string {
        try {
            return execSync(`git hash-object "${file}"`, { encoding: "utf-8" }).trim();
        } catch {
            return "deleted";
        }
    }

    private discoverDirectories(files: string[]): DirectoryEntry[] {
        const directories: DirectoryEntry[] = [];
        const seen = new Set<string>();

        for (const file of files) {
            const parts = file.split("/");
            let currentPath = "";
            for (let i = 0; i < parts.length - 1; i++) {
                currentPath = currentPath ? `${currentPath}/${parts[i]}` : parts[i];
                if (!seen.has(currentPath)) {
                    seen.add(currentPath);
                    const summary = this.extractAgentsSummary(currentPath);
                    directories.push({ path: currentPath, level: i, summary });
                }
            }
        }
        return directories;
    }

    private extractAgentsSummary(dir: string): string | undefined {
        const agentsPath = `${dir}/AGENTS.md`;
        if (fs.existsSync(agentsPath)) {
            const content = fs.readFileSync(agentsPath, "utf-8");
            const lines = content.split("\n");
            let inContent = false;
            for (const line of lines) {
                if (line.startsWith("#")) { if (inContent) break; inContent = true; continue; }
                if (inContent && line.trim()) return line.trim();
            }
        }
        return undefined;
    }
}
