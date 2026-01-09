import Database from "better-sqlite3";
import * as fs from "fs-extra";
import { Manifest } from "./schema";

export class AgentAutomator {
    private db: Database.Database;

    constructor(private dbPath: string = "rag.sqlite") {
        this.db = new Database(this.dbPath);
    }

    close() { this.db.close(); }

    async enrich(manifest: Manifest): Promise<void> {
        console.log("Enriching AGENTS.md with semantic context...");

        const clusters = this.db.prepare("SELECT cluster_id, count(*) as size FROM vectors WHERE cluster_id IS NOT NULL GROUP BY cluster_id ORDER BY size DESC").all() as any[];
        const clusterInfo = clusters.map(c => {
            const files = this.db.prepare("SELECT DISTINCT file FROM vectors WHERE cluster_id = ?").all(c.cluster_id) as any[];
            return { id: c.cluster_id, size: c.size, files: files.map(f => f.file) };
        });

        const projectOverview = this.generateProjectOverview(manifest, clusterInfo);
        await this.upsertSection("AGENTS.md", "## Project Overview", projectOverview);
        console.log("AGENTS.md enriched successfully.");
    }

    private generateProjectOverview(manifest: Manifest, clusters: any[]): string {
        let content = "\n\n";
        content += `This project contains ${manifest.entries.length} tracked files organized in ${manifest.directories.length} directories.\n\n`;
        if (clusters.length > 0) {
            content += "### Thematic Clusters\n\n";
            for (const cluster of clusters.slice(0, 5)) {
                content += `**Cluster ${cluster.id}** (${cluster.size} chunks):\n`;
                for (const file of cluster.files.slice(0, 5)) content += `- ${file}\n`;
                if (cluster.files.length > 5) content += `- ...and ${cluster.files.length - 5} more files\n`;
                content += "\n";
            }
        }
        return content;
    }

    async upsertSection(filePath: string, header: string, content: string): Promise<void> {
        if (!fs.existsSync(filePath)) {
            await fs.writeFile(filePath, `# AGENTS.md\n\n${header}${content}`);
            return;
        }
        const existing = await fs.readFile(filePath, "utf-8");
        const headerIndex = existing.indexOf(header);
        if (headerIndex === -1) {
            await fs.writeFile(filePath, existing + `\n${header}${content}`);
        } else {
            const nextHeaderMatch = existing.slice(headerIndex + header.length).match(/\n## /);
            const endIndex = nextHeaderMatch ? headerIndex + header.length + (nextHeaderMatch.index || 0) : existing.length;
            await fs.writeFile(filePath, existing.slice(0, headerIndex) + header + content + existing.slice(endIndex));
        }
    }
}
