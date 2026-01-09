/**
 * Dimensionality Reduction for 3D Visualization
 * Supports PCA (fast, deterministic) and UMAP (better cluster separation)
 */
import { PCA } from 'ml-pca';
import { UMAP } from 'umap-js';
import { dequantizeInt8 } from './utils';

export type ReductionMethod = 'pca' | 'umap';

export interface Point3D {
    x: number;
    y: number;
    z: number;
    file: string;
    range_start: number;
    range_end: number;
    cluster_id: number | null;
}

export interface VectorData {
    embedding: Buffer;
    file: string;
    range_start: number;
    range_end: number;
    cluster_id: number | null;
}

export interface ReductionResult {
    points: Point3D[];
    variance_explained: number[];
    total_points: number;
    method: ReductionMethod;
}

/**
 * Dequantize vectors from Int8 buffer to float arrays
 */
function dequantizeVectors(vectors: VectorData[]): number[][] {
    return vectors.map(v => {
        const int8 = new Int8Array(
            v.embedding.buffer,
            v.embedding.byteOffset,
            v.embedding.byteLength
        );
        return dequantizeInt8(int8);
    });
}

/**
 * Reduces embeddings to 3D using PCA
 * Fast, deterministic, preserves global structure
 */
function reducePCA(data: number[][]): { coords: number[][]; variance: number[] } {
    const pca = new PCA(data);
    const reduced = pca.predict(data, { nComponents: 3 });
    const variance = pca.getExplainedVariance().slice(0, 3);

    const coords: number[][] = [];
    for (let i = 0; i < data.length; i++) {
        coords.push([reduced.get(i, 0), reduced.get(i, 1), reduced.get(i, 2)]);
    }

    return { coords, variance };
}

/**
 * Reduces embeddings to 3D using UMAP
 * Better cluster separation, non-deterministic
 */
function reduceUMAP(data: number[][]): { coords: number[][]; variance: number[] } {
    const umap = new UMAP({
        nComponents: 3,
        nNeighbors: Math.min(15, Math.floor(data.length / 2)),
        minDist: 0.1,
        spread: 1.0,
    });

    const coords = umap.fit(data);

    // UMAP doesn't have variance explained, return empty
    return { coords, variance: [] };
}

/**
 * Reduces high-dimensional embeddings to 3D coordinates
 * @param vectors - Array of vector data with embeddings
 * @param method - 'pca' (default) or 'umap'
 */
export function reduceTo3D(vectors: VectorData[], method: ReductionMethod = 'pca'): ReductionResult {
    if (vectors.length < 3) {
        return { points: [], variance_explained: [], total_points: 0, method };
    }

    // Dequantize all embeddings
    const data = dequantizeVectors(vectors);

    // Apply reduction method
    const { coords, variance } = method === 'umap'
        ? reduceUMAP(data)
        : reducePCA(data);

    // Build response points
    const points: Point3D[] = vectors.map((v, i) => ({
        x: coords[i][0],
        y: coords[i][1],
        z: coords[i][2],
        file: v.file,
        range_start: v.range_start,
        range_end: v.range_end,
        cluster_id: v.cluster_id
    }));

    return {
        points,
        variance_explained: variance,
        total_points: vectors.length,
        method
    };
}
