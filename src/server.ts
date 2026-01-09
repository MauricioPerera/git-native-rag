import express from "express";
import path from "path";
import fs from "fs-extra";
import Database from "better-sqlite3";
import { SearchEngine } from "./search";
import { reduceTo3D, VectorData, ReductionMethod } from "./dimensionality";

export class DashboardServer {
    private app = express();
    private dbPath = "rag.sqlite";
    private manifestPath = ".rag/manifest.json";

    constructor(private config: any, private port: number = 3000) {
        this.app.use(express.json());
        this.app.use(express.static(path.join(process.cwd(), "ui", "dist")));
        this.setupEndpoints();
    }

    private setupEndpoints() {
        this.app.get("/api/metrics", (req, res) => {
            const db = new Database(this.dbPath);
            const manifest = fs.existsSync(this.manifestPath) ? fs.readJSONSync(this.manifestPath) : null;
            const fileCount = db.prepare("SELECT count(DISTINCT file) as count FROM vectors").get() as any;
            const groupCount = db.prepare("SELECT count(DISTINCT cluster_id) as count FROM vectors WHERE cluster_id IS NOT NULL").get() as any;
            const commitCount = db.prepare("SELECT count(*) as count FROM commits").get() as any;
            const stats = fs.statSync(this.dbPath);
            res.json({
                filesIndexed: fileCount.count,
                totalEntries: manifest?.entries?.length || 0,
                thematicClusters: groupCount.count,
                commitsAnalyzed: commitCount.count,
                dbSize: (stats.size / 1024 / 1024).toFixed(2) + " MB",
                provider: this.config.provider,
                model: this.config.embeddingModel
            });
            db.close();
        });

        this.app.get("/api/clusters", (req, res) => {
            const db = new Database(this.dbPath);
            const clusters = db.prepare("SELECT cluster_id, count(*) as size FROM vectors WHERE cluster_id IS NOT NULL GROUP BY cluster_id").all();
            db.close();
            res.json(clusters);
        });

        this.app.post("/api/search", async (req, res) => {
            const { query, limit } = req.body;
            const searcher = new SearchEngine(this.dbPath);
            const results = await searcher.search(this.config, query, limit || 5);
            searcher.close();
            res.json(results);
        });

        this.app.get("/api/config", (req, res) => { res.json(this.config); });

        // 3D Visualization endpoint - supports PCA (default) and UMAP
        this.app.get("/api/visualize/3d", (req, res) => {
            const db = new Database(this.dbPath);
            const limit = Math.min(parseInt(req.query.limit as string) || 2000, 5000);
            const method = (req.query.method as ReductionMethod) || 'pca';

            const vectors = db.prepare(`
                SELECT file, range_start, range_end, embedding, cluster_id
                FROM vectors
                WHERE embedding IS NOT NULL
                LIMIT ?
            `).all(limit) as VectorData[];

            db.close();

            if (vectors.length < 4) {
                return res.json({ points: [], variance_explained: [], total_points: 0, method });
            }

            try {
                const result = reduceTo3D(vectors, method);
                res.json(result);
            } catch (e) {
                console.error(`${method.toUpperCase()} reduction error:`, e);
                res.status(500).json({ error: `Failed to reduce dimensions using ${method}` });
            }
        });
    }

    start() {
        this.app.listen(this.port, () => { console.log(`\n🚀 RAG Dashboard active at http://localhost:${this.port}`); });
    }
}
