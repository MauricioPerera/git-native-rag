
import * as ts from "typescript";

export interface ChunkInfo {
    text: string;
    start: number;
    end: number;
}

export interface Chunker {
    chunk(content: string, maxContextTokens: number): ChunkInfo[];
}

export class LineChunker implements Chunker {
    chunk(content: string, maxContextTokens: number): ChunkInfo[] {
        const lines = content.split("\n");
        const chunks: ChunkInfo[] = [];
        const maxCharsPerChunk = maxContextTokens * 4; // Approx 4 chars per token
        let currentStart = 1;
        let currentText = "";

        for (let i = 0; i < lines.length; i++) {
            const lineNum = i + 1;
            const line = lines[i];

            if (currentText.length + line.length + 1 > maxCharsPerChunk && currentText.length > 0) {
                chunks.push({ text: currentText, start: currentStart, end: lineNum - 1 });
                currentStart = lineNum;
                currentText = line;
            } else {
                currentText = currentText ? currentText + "\n" + line : line;
            }
        }
        if (currentText.length > 0) {
            chunks.push({ text: currentText, start: currentStart, end: lines.length });
        }
        return chunks;
    }
}

export class TSASTChunker implements Chunker {
    chunk(content: string, maxContextTokens: number): ChunkInfo[] {
        const sourceFile = ts.createSourceFile("temp.ts", content, ts.ScriptTarget.Latest, true);
        const chunks: ChunkInfo[] = [];
        const maxChars = maxContextTokens * 4;
        let currentChunkNodes: ts.Node[] = [];
        let currentChunkSize = 0;

        const flush = () => {
            if (currentChunkNodes.length === 0) return;
            const start = sourceFile.getLineAndCharacterOfPosition(currentChunkNodes[0].getStart()).line + 1;
            const end = sourceFile.getLineAndCharacterOfPosition(currentChunkNodes[currentChunkNodes.length - 1].getEnd()).line + 1;
            const text = currentChunkNodes.map(n => n.getText()).join("\n\n"); // Add spacing between nodes
            chunks.push({ text, start, end });
            currentChunkNodes = [];
            currentChunkSize = 0;
        };

        const visit = (node: ts.Node) => {
            if (ts.isSourceFile(node)) {
                ts.forEachChild(node, visit);
                flush();
                return;
            }

            // High-level nodes we want to keep together if possible
            const isBlock = ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isMethodDeclaration(node);
            const text = node.getText();

            if (isBlock && text.length > maxChars) {
                // If a single block is too big, we must break it down (recurse)
                // BUT, we should flush whatever we have accumulated first
                flush();

                // For big classes/functions, we might want to keep the signature?
                // For now, strict recursion
                ts.forEachChild(node, visit);
            } else {
                if (currentChunkSize + text.length > maxChars) {
                    flush();
                }
                currentChunkNodes.push(node);
                currentChunkSize += text.length;
            }
        };

        visit(sourceFile);
        flush();

        // Fallback: If AST yielded nothing (empty file or parse error), use LineChunker
        if (chunks.length === 0 && content.trim().length > 0) {
            return new LineChunker().chunk(content, maxContextTokens);
        }

        return chunks;
    }
}

export class ChunkFactory {
    static getChunker(file: string): Chunker {
        if (file.endsWith(".ts") || file.endsWith(".tsx") || file.endsWith(".js") || file.endsWith(".jsx")) {
            return new TSASTChunker();
        }
        return new LineChunker();
    }
}
