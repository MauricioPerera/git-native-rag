import { describe, it, expect } from "vitest";
import {
    ChunkSchema,
    FileEntrySchema,
    DirectoryEntrySchema,
    ManifestSchema
} from "../src/schema";

describe("Schema Validation", () => {
    describe("ChunkSchema", () => {
        it("should accept valid chunk with range", () => {
            const chunk = {
                range: [1, 50] as [number, number]
            };

            const result = ChunkSchema.parse(chunk);
            expect(result.range).toEqual([1, 50]);
        });

        it("should accept chunk with optional summary", () => {
            const chunk = {
                range: [10, 20] as [number, number],
                summary: "Function definition"
            };

            const result = ChunkSchema.parse(chunk);
            expect(result.summary).toBe("Function definition");
        });

        it("should reject chunk without range", () => {
            const chunk = {
                summary: "No range"
            };

            expect(() => ChunkSchema.parse(chunk)).toThrow();
        });

        it("should reject range with non-numbers", () => {
            const chunk = {
                range: ["start", "end"]
            };

            expect(() => ChunkSchema.parse(chunk)).toThrow();
        });

        it("should reject range with wrong tuple size", () => {
            const chunk = {
                range: [1, 2, 3]
            };

            expect(() => ChunkSchema.parse(chunk)).toThrow();
        });
    });

    describe("FileEntrySchema", () => {
        it("should accept valid entry", () => {
            const entry = {
                file: "src/api.ts",
                hash: "abc123def456",
                chunks: []
            };

            const result = FileEntrySchema.parse(entry);
            expect(result.file).toBe("src/api.ts");
            expect(result.hash).toBe("abc123def456");
        });

        it("should accept entry with chunks", () => {
            const entry = {
                file: "src/api.ts",
                hash: "abc123",
                chunks: [
                    { range: [1, 25] as [number, number] },
                    { range: [26, 50] as [number, number], summary: "exports" }
                ]
            };

            const result = FileEntrySchema.parse(entry);
            expect(result.chunks.length).toBe(2);
        });

        it("should reject entry without file", () => {
            const entry = {
                hash: "abc123",
                chunks: []
            };

            expect(() => FileEntrySchema.parse(entry)).toThrow();
        });

        it("should reject entry without hash", () => {
            const entry = {
                file: "src/api.ts",
                chunks: []
            };

            expect(() => FileEntrySchema.parse(entry)).toThrow();
        });

        it("should reject entry without chunks array", () => {
            const entry = {
                file: "src/api.ts",
                hash: "abc123"
            };

            expect(() => FileEntrySchema.parse(entry)).toThrow();
        });
    });

    describe("DirectoryEntrySchema", () => {
        it("should accept valid directory entry", () => {
            const dir = {
                path: "src/utils",
                level: 1
            };

            const result = DirectoryEntrySchema.parse(dir);
            expect(result.path).toBe("src/utils");
            expect(result.level).toBe(1);
        });

        it("should accept directory with summary", () => {
            const dir = {
                path: "src",
                summary: "Main source code directory",
                level: 0
            };

            const result = DirectoryEntrySchema.parse(dir);
            expect(result.summary).toBe("Main source code directory");
        });

        it("should reject directory without path", () => {
            const dir = {
                level: 1
            };

            expect(() => DirectoryEntrySchema.parse(dir)).toThrow();
        });

        it("should reject directory without level", () => {
            const dir = {
                path: "lib"
            };

            expect(() => DirectoryEntrySchema.parse(dir)).toThrow();
        });
    });

    describe("ManifestSchema", () => {
        it("should accept complete valid manifest", () => {
            const manifest = {
                version: "1.0",
                tool: "git-native-rag",
                config: {
                    embeddingModel: "nomic-embed",
                    summaryModel: "gemma:2b",
                    provider: "ollama",
                    maxContextTokens: 512,
                    embeddingDimension: 768
                },
                entries: [
                    { file: "src/api.ts", hash: "abc123", chunks: [] }
                ],
                directories: [
                    { path: "src", level: 0 }
                ]
            };

            const result = ManifestSchema.parse(manifest);
            expect(result.version).toBe("1.0");
            expect(result.entries.length).toBe(1);
            expect(result.directories.length).toBe(1);
        });

        it("should apply defaults for config fields", () => {
            const manifest = {
                version: "1.0",
                tool: "git-native-rag",
                config: {
                    embeddingModel: "test",
                    summaryModel: "test"
                },
                entries: [],
                directories: []
            };

            const result = ManifestSchema.parse(manifest);
            expect(result.config.provider).toBe("ollama");
            expect(result.config.maxContextTokens).toBe(512);
            expect(result.config.embeddingDimension).toBe(768);
        });

        it("should reject manifest without version", () => {
            const manifest = {
                tool: "git-native-rag",
                config: {
                    embeddingModel: "test",
                    summaryModel: "test"
                },
                entries: [],
                directories: []
            };

            expect(() => ManifestSchema.parse(manifest)).toThrow();
        });

        it("should reject manifest without tool", () => {
            const manifest = {
                version: "1.0",
                config: {
                    embeddingModel: "test",
                    summaryModel: "test"
                },
                entries: [],
                directories: []
            };

            expect(() => ManifestSchema.parse(manifest)).toThrow();
        });

        it("should reject manifest without config", () => {
            const manifest = {
                version: "1.0",
                tool: "git-native-rag",
                entries: [],
                directories: []
            };

            expect(() => ManifestSchema.parse(manifest)).toThrow();
        });

        it("should reject manifest without entries", () => {
            const manifest = {
                version: "1.0",
                tool: "git-native-rag",
                config: {
                    embeddingModel: "test",
                    summaryModel: "test"
                },
                directories: []
            };

            expect(() => ManifestSchema.parse(manifest)).toThrow();
        });

        it("should reject manifest without directories", () => {
            const manifest = {
                version: "1.0",
                tool: "git-native-rag",
                config: {
                    embeddingModel: "test",
                    summaryModel: "test"
                },
                entries: []
            };

            expect(() => ManifestSchema.parse(manifest)).toThrow();
        });

        it("should validate nested entries", () => {
            const manifest = {
                version: "1.0",
                tool: "git-native-rag",
                config: {
                    embeddingModel: "test",
                    summaryModel: "test"
                },
                entries: [
                    { file: "valid.ts", hash: "abc", chunks: [] },
                    { invalid: "entry" } // Missing required fields
                ],
                directories: []
            };

            expect(() => ManifestSchema.parse(manifest)).toThrow();
        });

        it("should accept any string as provider", () => {
            const manifest = {
                version: "1.0",
                tool: "git-native-rag",
                config: {
                    embeddingModel: "test",
                    summaryModel: "test",
                    provider: "custom-provider"
                },
                entries: [],
                directories: []
            };

            const result = ManifestSchema.parse(manifest);
            expect(result.config.provider).toBe("custom-provider");
        });
    });
});
