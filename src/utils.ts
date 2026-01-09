export function normalize(vector: number[]): number[] {
    const magnitude = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
    if (magnitude === 0) return vector;
    return vector.map(val => val / magnitude);
}

export function cosineSimilarity(a: number[], b: number[]): number {
    const normA = normalize(a);
    const normB = normalize(b);
    return normA.reduce((sum, val, i) => sum + val * normB[i], 0);
}

export function quantize(vector: number[]): Int8Array {
    const int8 = new Int8Array(vector.length);
    for (let i = 0; i < vector.length; i++) {
        const scaled = Math.round(vector[i] * 127);
        int8[i] = Math.max(-128, Math.min(127, scaled));
    }
    return int8;
}

export function quantizeInt8(vector: number[]): Int8Array {
    const normalized = normalize(vector);
    const int8 = new Int8Array(normalized.length);
    for (let i = 0; i < normalized.length; i++) {
        int8[i] = Math.round(normalized[i] * 127);
    }
    return int8;
}

export function dequantizeInt8(int8: Int8Array): number[] {
    const result: number[] = [];
    for (let i = 0; i < int8.length; i++) {
        result.push(int8[i] / 127);
    }
    return result;
}

export function chunkText(text: string, maxChunkSize: number = 1000): string[] {
    const lines = text.split("\n");
    const chunks: string[] = [];
    let currentChunk = "";

    for (const line of lines) {
        if (currentChunk.length + line.length > maxChunkSize && currentChunk.length > 0) {
            chunks.push(currentChunk.trim());
            currentChunk = "";
        }
        currentChunk += line + "\n";
    }

    if (currentChunk.trim().length > 0) {
        chunks.push(currentChunk.trim());
    }

    return chunks;
}
