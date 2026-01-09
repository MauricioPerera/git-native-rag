#!/usr/bin/env node
import { Command } from "commander";
import * as fs from "fs-extra";
import { Tracker } from "./tracker";
import { Indexer } from "./indexer";
import { SearchEngine } from "./search";
import { Clusterer } from "./clusterer";
import { AgentAutomator } from "./automator";
import { CommitAnalyzer } from "./commits";
import { MCPServer } from "./mcp";
import { DashboardServer } from "./server";
import { ManifestSchema } from "./schema";
import { ProviderFactory } from "./provider";
import open from "open";

const program = new Command();
const MANIFEST_PATH = ".rag/manifest.json";

program.name("rag").description("Git-Native RAG CLI").version("1.0.0");

program.command("init").description("Initialize a new RAG manifest").action(async () => {
    const tracker = new Tracker(MANIFEST_PATH);
    await tracker.init();
});

program.command("sync").description("Sync manifest with current Git state").action(async () => {
    const tracker = new Tracker(MANIFEST_PATH);
    await tracker.sync();
});

program.command("build").description("Build the RAG index from the manifest").action(async () => {
    if (!fs.existsSync(MANIFEST_PATH)) { console.error("Manifest not found. Run 'rag init' first."); return; }
    const manifest = ManifestSchema.parse(await fs.readJSON(MANIFEST_PATH));
    try {
        const provider = ProviderFactory.getProvider(manifest.config.provider);
        const indexer = new Indexer("rag.sqlite", provider);
        await indexer.build(manifest);
        indexer.close();
    } catch (e: any) {
        console.error(`Error: ${e.message}`);
    }
});

program.command("search <query>").description("Search the RAG index")
    .option("-l, --limit <number>", "Maximum results", "5")
    .action(async (query, options) => {
        if (!fs.existsSync(MANIFEST_PATH)) { console.error("Manifest not found. Run 'rag init' and 'rag build' first."); return; }
        const manifest = ManifestSchema.parse(await fs.readJSON(MANIFEST_PATH));
        try {
            const provider = ProviderFactory.getProvider(manifest.config.provider);
            const searcher = new SearchEngine("rag.sqlite", provider);
            const results = await searcher.search(manifest.config, query, parseInt(options.limit));
            console.log(`\n🔍 Results for: "${query}"\n`);
            for (const r of results) {
                const icon = r.type === "file" ? "📄" : r.type === "directory" ? "📁" : "🛠️";
                const label = r.type === "commit" ? "[COMMIT]" : r.type === "directory" ? "[DIR]" : "[FILE]";
                console.log(`${icon} ${label} ${r.path} (${(r.similarity * 100).toFixed(1)}% match)`);
                if (r.extra) console.log(`   ${r.extra}`);
            }
            searcher.close();
        } catch (e: any) {
            console.error(`Error: ${e.message}`);
        }
    });

program.command("config <key> [value]").description("Get or set config").action(async (key, value) => {
    if (!fs.existsSync(MANIFEST_PATH)) { console.error("Manifest not found. Run 'rag init' first."); return; }
    const manifest = ManifestSchema.parse(await fs.readJSON(MANIFEST_PATH));
    const validKeys = ["embeddingModel", "summaryModel", "provider", "maxContextTokens", "embeddingDimension"];
    if (validKeys.includes(key)) {
        if (value === undefined) { console.log(`${key}: ${manifest.config[key as keyof typeof manifest.config]}`); }
        else {
            (manifest.config as any)[key] = (key.includes("Tokens") || key.includes("Dimension")) ? parseInt(value) as any : value as any;
            await fs.writeJSON(MANIFEST_PATH, manifest, { spaces: 2 });
            console.log(`Updated config.${key} to ${value}`);
        }
    } else { console.error(`Unknown config key: ${key}`); }
});

program.command("cluster").description("Run K-Means clustering")
    .option("-k, --clusters <number>", "Number of clusters", "5")
    .action(async (options) => {
        const clusterer = new Clusterer();
        await clusterer.cluster(parseInt(options.clusters));
        clusterer.close();
        const automator = new AgentAutomator();
        if (fs.existsSync(MANIFEST_PATH)) {
            const manifest = ManifestSchema.parse(await fs.readJSON(MANIFEST_PATH));
            await automator.enrich(manifest);
        }
        automator.close();
    });

program.command("commit [hash]").description("Analyze a git commit")
    .option("--last", "Analyze the latest commit", false)
    .action(async (hash, options) => {
        if (!fs.existsSync(MANIFEST_PATH)) { console.error("Manifest not found. Run 'rag init' first."); return; }
        const manifest = ManifestSchema.parse(await fs.readJSON(MANIFEST_PATH));
        const analyzer = new CommitAnalyzer(manifest.config);
        await analyzer.analyze(options.last ? "HEAD" : (hash || "HEAD"));
        const automator = new AgentAutomator();
        await automator.enrich(manifest);
        automator.close();
        analyzer.close();
    });

program.command("mcp").description("Start the MCP server").action(async () => {
    if (!fs.existsSync(MANIFEST_PATH)) { console.error("Manifest not found. Run 'rag init' first."); return; }
    const manifest = ManifestSchema.parse(await fs.readJSON(MANIFEST_PATH));
    const mcp = new MCPServer(manifest.config);
    await mcp.run();
});

program.command("ui").description("Launch the dashboard")
    .option("-p, --port <number>", "Port", "3000")
    .action(async (options) => {
        if (!fs.existsSync(MANIFEST_PATH)) { console.error("Manifest not found. Run 'rag init' first."); return; }
        const manifest = ManifestSchema.parse(await fs.readJSON(MANIFEST_PATH));
        const server = new DashboardServer(manifest.config, parseInt(options.port));
        server.start();
        await open(`http://localhost:${options.port}`);
    });

program.parse();
