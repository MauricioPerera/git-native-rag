import { describe, it, expect, vi, beforeEach } from "vitest";
import { Tracker } from "../src/tracker";
import { execSync } from "child_process";
import * as fs from "fs-extra";
import ignore from "ignore";

vi.mock("child_process", () => ({
    execSync: vi.fn(),
}));

vi.mock("fs-extra", async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...(actual as any),
        writeJSON: vi.fn(),
        ensureDir: vi.fn(),
        readJSON: vi.fn(),
        existsSync: vi.fn(),
        writeFile: vi.fn(),
        readFileSync: vi.fn(),
    };
});

describe("Tracker - Core & Hierarchical", () => {
    let tracker: Tracker;

    beforeEach(() => {
        vi.clearAllMocks();
        tracker = new Tracker("test-manifest.json");
    });

    it("should initialize a manifest and discover directories", async () => {
        // Mocks for ensureRagIgnore and ensureAgentsMd
        (fs.existsSync as any).mockReturnValue(true);
        (fs.readFileSync as any).mockReturnValue("");

        // Mocks for git operations
        (execSync as any).mockReturnValueOnce("src/api.ts\nsrc/utils/math.ts\nREADME.md\n"); // git ls-files
        (execSync as any).mockReturnValue("hash-val"); // git hash-object

        await tracker.init();

        expect(fs.writeJSON).toHaveBeenCalledWith(
            "test-manifest.json",
            expect.objectContaining({
                entries: expect.arrayContaining([
                    expect.objectContaining({ file: "src/api.ts" }),
                    expect.objectContaining({ file: "README.md" })
                ]),
                directories: expect.arrayContaining([
                    expect.objectContaining({ path: "src" }),
                    expect.objectContaining({ path: "src/utils" })
                ])
            }),
            expect.anything()
        );
    });

    it("should respect recursive .ragignore", async () => {
        (fs.existsSync as any).mockImplementation((p: string) => {
            if (p === ".ragignore" || p === "src/ignored/.ragignore") return true;
            return false;
        });

        (fs.readFileSync as any).mockImplementation((p: string) => {
            if (p === ".ragignore") return "node_modules\n";
            if (p === "src/ignored/.ragignore") return "*\n"; // Ignore everything in this dir
            return "";
        });

        (execSync as any).mockReturnValueOnce("src/api.ts\nsrc/ignored/secret.ts\nnode_modules/pkg/index.ts\n");
        (execSync as any).mockReturnValue("hash");

        // We need to clear cache since Tracker uses an internal Map
        (tracker as any).ignoreCache.clear();

        const files = (tracker as any).getGitFiles();
        expect(files).toContain("src/api.ts");
        expect(files).not.toContain("src/ignored/secret.ts");
        expect(files).not.toContain("node_modules/pkg/index.ts");
    });
});

describe("Tracker - Sync", () => {
    let tracker: Tracker;

    beforeEach(() => {
        vi.clearAllMocks();
        tracker = new Tracker("test-manifest.json");
    });

    it("should throw error when manifest does not exist", async () => {
        (fs.existsSync as any).mockReturnValue(false);

        await expect(tracker.sync()).rejects.toThrow("Manifest not found. Run 'init' first.");
    });

    it("should update hash for existing files", async () => {
        const existingManifest = {
            version: "1.0",
            tool: "git-native-rag",
            config: {
                embeddingModel: "test",
                summaryModel: "test"
            },
            entries: [
                { file: "src/api.ts", hash: "old-hash", chunks: [] }
            ],
            directories: []
        };

        (fs.existsSync as any).mockImplementation((p: string) => {
            if (p === "test-manifest.json") return true;
            if (p === ".ragignore") return true;
            return false;
        });
        (fs.readJSON as any).mockResolvedValue(existingManifest);
        (fs.readFileSync as any).mockReturnValue("");

        (execSync as any).mockReturnValueOnce("src/api.ts\n"); // git ls-files
        (execSync as any).mockReturnValue("new-hash"); // git hash-object

        (tracker as any).ignoreCache.clear();
        await tracker.sync();

        expect(fs.writeJSON).toHaveBeenCalledWith(
            "test-manifest.json",
            expect.objectContaining({
                entries: expect.arrayContaining([
                    expect.objectContaining({ file: "src/api.ts", hash: "new-hash" })
                ])
            }),
            expect.anything()
        );
    });

    it("should add new files to manifest", async () => {
        const existingManifest = {
            version: "1.0",
            tool: "git-native-rag",
            config: {
                embeddingModel: "test",
                summaryModel: "test"
            },
            entries: [
                { file: "src/api.ts", hash: "hash1", chunks: [] }
            ],
            directories: []
        };

        (fs.existsSync as any).mockImplementation((p: string) => {
            if (p === "test-manifest.json") return true;
            if (p === ".ragignore") return true;
            return false;
        });
        (fs.readJSON as any).mockResolvedValue(existingManifest);
        (fs.readFileSync as any).mockReturnValue("");

        // Git now returns two files
        (execSync as any).mockReturnValueOnce("src/api.ts\nsrc/new-file.ts\n");
        (execSync as any).mockReturnValue("hash-val");

        (tracker as any).ignoreCache.clear();
        await tracker.sync();

        expect(fs.writeJSON).toHaveBeenCalledWith(
            "test-manifest.json",
            expect.objectContaining({
                entries: expect.arrayContaining([
                    expect.objectContaining({ file: "src/api.ts" }),
                    expect.objectContaining({ file: "src/new-file.ts" })
                ])
            }),
            expect.anything()
        );
    });

    it("should remove deleted files from manifest", async () => {
        const existingManifest = {
            version: "1.0",
            tool: "git-native-rag",
            config: {
                embeddingModel: "test",
                summaryModel: "test"
            },
            entries: [
                { file: "src/api.ts", hash: "hash1", chunks: [] },
                { file: "src/deleted.ts", hash: "hash2", chunks: [] }
            ],
            directories: []
        };

        (fs.existsSync as any).mockImplementation((p: string) => {
            if (p === "test-manifest.json") return true;
            if (p === ".ragignore") return true;
            return false;
        });
        (fs.readJSON as any).mockResolvedValue(existingManifest);
        (fs.readFileSync as any).mockReturnValue("");

        // Git only returns one file now (deleted.ts was removed)
        (execSync as any).mockReturnValueOnce("src/api.ts\n");
        (execSync as any).mockReturnValue("hash-val");

        (tracker as any).ignoreCache.clear();
        await tracker.sync();

        const writeCall = (fs.writeJSON as any).mock.calls[0][1];
        expect(writeCall.entries).toHaveLength(1);
        expect(writeCall.entries[0].file).toBe("src/api.ts");
    });

    it("should update directories on sync", async () => {
        const existingManifest = {
            version: "1.0",
            tool: "git-native-rag",
            config: {
                embeddingModel: "test",
                summaryModel: "test"
            },
            entries: [],
            directories: [{ path: "old-dir", level: 0 }]
        };

        (fs.existsSync as any).mockImplementation((p: string) => {
            if (p === "test-manifest.json") return true;
            if (p === ".ragignore") return true;
            return false;
        });
        (fs.readJSON as any).mockResolvedValue(existingManifest);
        (fs.readFileSync as any).mockReturnValue("");

        (execSync as any).mockReturnValueOnce("src/utils/helper.ts\n");
        (execSync as any).mockReturnValue("hash-val");

        (tracker as any).ignoreCache.clear();
        await tracker.sync();

        expect(fs.writeJSON).toHaveBeenCalledWith(
            "test-manifest.json",
            expect.objectContaining({
                directories: expect.arrayContaining([
                    expect.objectContaining({ path: "src" }),
                    expect.objectContaining({ path: "src/utils" })
                ])
            }),
            expect.anything()
        );
    });
});

describe("Tracker - Git Error Handling", () => {
    let tracker: Tracker;

    beforeEach(() => {
        vi.clearAllMocks();
        tracker = new Tracker("test-manifest.json");
    });

    it("should throw error when not a git repository", async () => {
        (fs.existsSync as any).mockReturnValue(true);
        (fs.readFileSync as any).mockReturnValue("");
        (execSync as any).mockImplementation(() => {
            throw new Error("fatal: not a git repository");
        });

        await expect(tracker.init()).rejects.toThrow("Failed to list git files. Is this a git repository?");
    });

    it("should return 'deleted' hash when file cannot be hashed", async () => {
        (fs.existsSync as any).mockReturnValue(true);
        (fs.readFileSync as any).mockReturnValue("");

        (execSync as any).mockImplementation((cmd: string) => {
            if (cmd === "git ls-files") return "existing.ts\n";
            if (cmd.includes("git hash-object")) throw new Error("File not found");
            return "";
        });

        (tracker as any).ignoreCache.clear();
        await tracker.init();

        expect(fs.writeJSON).toHaveBeenCalledWith(
            "test-manifest.json",
            expect.objectContaining({
                entries: expect.arrayContaining([
                    expect.objectContaining({ file: "existing.ts", hash: "deleted" })
                ])
            }),
            expect.anything()
        );
    });
});

describe("Tracker - Directory Discovery with AGENTS.md", () => {
    let tracker: Tracker;

    beforeEach(() => {
        vi.clearAllMocks();
        tracker = new Tracker("test-manifest.json");
    });

    it("should extract summary from subdirectory AGENTS.md", async () => {
        (fs.existsSync as any).mockImplementation((p: string) => {
            if (p === ".ragignore") return true;
            if (p === "AGENTS.md") return true;
            if (p === "src/AGENTS.md") return true;
            return false;
        });

        (fs.readFileSync as any).mockImplementation((p: string) => {
            if (p === ".ragignore") return "";
            if (p === "src/AGENTS.md") return "# Source Code\n\nThis directory contains the main application logic.\n\n## Details";
            return "";
        });

        (execSync as any).mockReturnValueOnce("src/api.ts\n");
        (execSync as any).mockReturnValue("hash-val");

        (tracker as any).ignoreCache.clear();
        await tracker.init();

        expect(fs.writeJSON).toHaveBeenCalledWith(
            "test-manifest.json",
            expect.objectContaining({
                directories: expect.arrayContaining([
                    expect.objectContaining({
                        path: "src",
                        summary: "This directory contains the main application logic."
                    })
                ])
            }),
            expect.anything()
        );
    });

    it("should handle directories without AGENTS.md", async () => {
        (fs.existsSync as any).mockImplementation((p: string) => {
            if (p === ".ragignore") return true;
            if (p === "AGENTS.md") return true;
            return false;
        });
        (fs.readFileSync as any).mockReturnValue("");

        (execSync as any).mockReturnValueOnce("src/api.ts\n");
        (execSync as any).mockReturnValue("hash-val");

        (tracker as any).ignoreCache.clear();
        await tracker.init();

        expect(fs.writeJSON).toHaveBeenCalledWith(
            "test-manifest.json",
            expect.objectContaining({
                directories: expect.arrayContaining([
                    expect.objectContaining({
                        path: "src",
                        summary: undefined
                    })
                ])
            }),
            expect.anything()
        );
    });
});
