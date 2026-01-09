/**
 * Type definitions for 3D cluster visualization
 */

export interface Point3DData {
    x: number;
    y: number;
    z: number;
    file: string;
    range_start: number;
    range_end: number;
    cluster_id: number | null;
}

export type ReductionMethod = 'pca' | 'umap';

export interface Visualize3DResponse {
    points: Point3DData[];
    variance_explained: number[];
    total_points: number;
    method: ReductionMethod;
}
