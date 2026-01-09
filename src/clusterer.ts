import Database from "better-sqlite3";

export class Clusterer {
    private db: Database.Database;

    constructor(private dbPath: string = "rag.sqlite") {
        this.db = new Database(this.dbPath);
    }

    close() { this.db.close(); }

    async cluster(k: number = 5): Promise<void> {
        console.log(`Running K-Means clustering with k=${k}...`);
        const vectors = this.db.prepare("SELECT rowid, embedding FROM vectors").all() as any[];
        if (vectors.length < k) { console.log("Not enough vectors to cluster."); return; }

        const data = vectors.map(v => ({
            rowid: v.rowid,
            embedding: Array.from(new Int8Array(v.embedding.buffer, v.embedding.byteOffset, v.embedding.byteLength))
        }));

        const centroids = this.initializeCentroids(data.map(d => d.embedding), k);
        let assignments = new Array(data.length).fill(-1);

        for (let iter = 0; iter < 100; iter++) {
            const newAssignments = data.map(d => this.findNearestCentroid(d.embedding, centroids));
            if (JSON.stringify(assignments) === JSON.stringify(newAssignments)) {
                console.log(`Converged after ${iter + 1} iterations`);
                break;
            }
            assignments = newAssignments;
            for (let c = 0; c < k; c++) {
                const clusterPoints = data.filter((_, i) => assignments[i] === c).map(d => d.embedding);
                if (clusterPoints.length > 0) centroids[c] = this.calculateCentroid(clusterPoints);
            }
        }

        const updateStmt = this.db.prepare("UPDATE vectors SET cluster_id = ? WHERE rowid = ?");
        for (let i = 0; i < data.length; i++) updateStmt.run(assignments[i], data[i].rowid);
        console.log(`Clustering complete. Assigned ${data.length} vectors to ${k} clusters.`);
    }

    private initializeCentroids(vectors: number[][], k: number): number[][] {
        const centroids: number[][] = [];
        const usedIndices = new Set<number>();
        centroids.push([...vectors[Math.floor(Math.random() * vectors.length)]]);
        usedIndices.add(0);

        while (centroids.length < k) {
            const distances = vectors.map((v, i) => usedIndices.has(i) ? 0 : Math.min(...centroids.map(c => this.squaredDistance(v, c))));
            const totalDist = distances.reduce((a, b) => a + b, 0);
            let r = Math.random() * totalDist;
            for (let i = 0; i < vectors.length; i++) {
                r -= distances[i];
                if (r <= 0) { centroids.push([...vectors[i]]); usedIndices.add(i); break; }
            }
        }
        return centroids;
    }

    private findNearestCentroid(point: number[], centroids: number[][]): number {
        let minDist = Infinity, nearest = 0;
        for (let i = 0; i < centroids.length; i++) {
            const dist = this.squaredDistance(point, centroids[i]);
            if (dist < minDist) { minDist = dist; nearest = i; }
        }
        return nearest;
    }

    private squaredDistance(a: number[], b: number[]): number {
        let sum = 0;
        for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
        return sum;
    }

    private calculateCentroid(points: number[][]): number[] {
        const dim = points[0].length;
        const centroid = new Array(dim).fill(0);
        for (const point of points) for (let i = 0; i < dim; i++) centroid[i] += point[i];
        for (let i = 0; i < dim; i++) centroid[i] /= points.length;
        return centroid;
    }
}
