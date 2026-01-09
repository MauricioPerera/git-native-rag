import { z } from "zod";

export const ConfigSchema = z.object({
    embeddingModel: z.string().default("nomic-embed-text"),
    summaryModel: z.string().default("llama3.2"),
    provider: z.string().default("ollama"),
    maxContextTokens: z.number().default(512),
    embeddingDimension: z.number().default(768)
});

export const ChunkSchema = z.object({
    range: z.tuple([z.number(), z.number()]),
    summary: z.string().optional()
});

export const FileEntrySchema = z.object({
    file: z.string(),
    hash: z.string(),
    chunks: z.array(ChunkSchema)
});

export const DirectorySchema = z.object({
    path: z.string(),
    summary: z.string().optional()
});

export const DirectoryEntrySchema = z.object({
    path: z.string(),
    level: z.number(),
    summary: z.string().optional()
});

export const ManifestSchema = z.object({
    version: z.union([z.number(), z.string()]),
    tool: z.string(),
    config: ConfigSchema,
    entries: z.array(FileEntrySchema),
    directories: z.array(DirectoryEntrySchema)
});

export type Config = z.infer<typeof ConfigSchema>;
export type Chunk = z.infer<typeof ChunkSchema>;
export type FileEntry = z.infer<typeof FileEntrySchema>;
export type Directory = z.infer<typeof DirectorySchema>;
export type DirectoryEntry = z.infer<typeof DirectoryEntrySchema>;
export type Manifest = z.infer<typeof ManifestSchema>;
