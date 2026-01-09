# Git-Native RAG

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Tests](https://img.shields.io/badge/Tests-102%20passing-brightgreen)](./test)
[![Ollama](https://img.shields.io/badge/Ollama-Supported-blue)](https://ollama.com/)

A lightweight, **privacy-first**, and **deterministic** CLI tool for managing RAG (Retrieval-Augmented Generation) context using Git metadata. Designed to be 100% local and independent of any cloud infrastructure.

---

## Why Git-Native RAG?

Most RAG systems are bulky, require complex databases, and store opaque binary data that pollutes your Git history. **Git-Native RAG** changes that by using a **Two-Stage Architecture**:

1.  **Stage 1: The Tracker (Zero-AI)**: Record file hashes. Fast, deterministic, Git-friendly.
2.  **Stage 2: The Indexer (Local AI)**: Generate embeddings locally via **Ollama**. Vectors stored in SQLite.

### Key Benefits:
- **Clean Git History**: No multi-megabyte binary vector files in your PRs.
- **Privacy First**: Your code never leaves your machine.
- **Agent Standard**: Native support for **AGENTS.md** for AI agent guidance.
- **Efficient**: Int8 quantization keeps the vector database tiny and fast.
- **MCP Ready**: Expose your RAG index as MCP tools for AI agents.

---

## Features

- **Pluggable Providers**: Ollama (local) with support for multiple embedding models
- **AGENTS.md Integration**: Auto-generates guidance files for AI collaborators
- **.ragignore Support**: Exclude files using glob patterns
- **Thematic Clustering**: K-Means grouping for architectural mapping
- **Lazy Indexing**: Only re-index changed files
- **MCP Server**: Model Context Protocol integration for AI agents
- **Web Dashboard**: Visual interface for metrics, search, and cluster exploration
- **Commit Analysis**: Semantic indexing of Git commit history
- **Matryoshka Support**: Variable embedding dimensions (MRL) for efficient storage
- **AST Chunking**: Structure-aware code splitting for TypeScript/JavaScript (cAST)

---

## Quick Start

### 1. Installation
```bash
git clone https://github.com/your-username/git-native-rag.git
cd git-native-rag
npm install
npm run build
```

### 2. Prerequisites
Install [Ollama](https://ollama.com/) and pull an embedding model:
```bash
ollama pull nomic-embed-text
# Or for better quality:
ollama pull embeddinggemma
```

### 3. Initialize your Project
```bash
npx rag init
```

### 4. Build the Vector Index
```bash
npx rag build
```

### 5. Search Semantically
```bash
npx rag search "how is authentication implemented?"
```

### 6. Cluster Themes
```bash
npx rag cluster -k 5
```

### 7. Configure Efficiency (MRL)
Reduce storage by using 256 dimensions instead of 768:
```bash
npx rag config embeddingDimension 256
npx rag build
```

### 8. Use OpenAI Provider
To use OpenAI models instead of local Ollama:

1. Set your API Key:
   ```bash
   # Windows
   set OPENAI_API_KEY=sk-...
   # Linux/Mac
   export OPENAI_API_KEY=sk-...
   ```

2. Configure RAG:
   ```bash
   npx rag config provider openai
   npx rag config embeddingModel text-embedding-3-small
   npx rag config embeddingDimension 1536
   ```

---

## CLI Commands

| Command | Description |
|---------|-------------|
| `rag init` | Initialize RAG manifest in current directory |
| `rag sync` | Sync manifest with Git state |
| `rag build` | Build vector index from tracked files |
| `rag search "query"` | Semantic search across codebase |
| `rag cluster -k N` | Group code into N thematic clusters |
| `rag mcp` | Start MCP server for agent integration |
| `rag ui` | Launch web UI on port 3000 |
| `rag config KEY VALUE` | Update configuration |

---

## MCP Integration

Git-Native RAG exposes two MCP tools for AI agent integration:

### Tools Available
- **search**: Semantic search across files, directories, and commits
- **get_context**: Retrieve file content for specific line ranges

### Starting the MCP Server
```bash
npx rag mcp
```

### Claude Desktop Configuration
Add to `claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "git-rag": {
      "command": "npx",
      "args": ["rag", "mcp"],
      "cwd": "/path/to/your/project"
    }
  }
}
```

---

## Web Dashboard

Launch the visual dashboard:
```bash
npx rag ui
```

**Features:**
- **Overview**: Indexed files, clusters, commits, DB size
- **Semantic Map**: Visual cluster distribution
- **Search Lab**: Interactive semantic search
- **Configuration**: Current settings and CLI reference

---

## Embedding Models

### Recommended Models (Ollama)

| Model | Dimensions | Quality | Speed |
|-------|-----------|---------|-------|
| `nomic-embed-text` | 768 | Good | Fast |
| `embeddinggemma` | 768 | Better | Medium |

### Configuring Models
```bash
npx rag config embeddingModel embeddinggemma
npx rag config summaryModel gemma3:270m
```

### Model Comparison (Real Tests)
Using semantic discrimination tests (login vs auth vs pizza):
- **embeddinggemma**: 24.4% discrimination gap (better)
- **nomic-embed-text**: 18.8% discrimination gap

---

## Architecture

```
your-project/
├── .rag/
│   └── manifest.json    # File hashes (commit to Git)
├── rag.sqlite           # Vector DB (gitignored)
├── AGENTS.md            # AI agent guidance
└── .ragignore           # Exclusion patterns
```

### Storage
- **Manifest**: `.rag/manifest.json` — Human-readable JSON. **Add to Git.**
- **Vector DB**: `rag.sqlite` — SQLite with better-sqlite3. **Gitignored.**
- **Configuration**: Stored in AGENTS.md and manifest.

---

## Testing

```bash
# Run unit tests (102 tests)
npm test

# Run with Ollama integration tests
npm run test:ollama

# Run Gemma model comparison tests
npm run test:gemma

# Run all tests including slow ones
npm run test:all
```

### Test Coverage
- Indexer: Chunking, lazy indexing, centroids
- Search: Files, directories, commits, combined results
- Tracker: Manifest sync, hierarchical directories
- MCP: Server initialization, tool handlers
- Features: Clustering, AGENTS.md automation

---

## Development

```bash
# Build TypeScript
npm run build

# Run in development
npx tsx src/cli.ts <command>

# Type checking
npx tsc --noEmit
```

---

## Technical Details

### AST-Aware Chunking (cAST)

For TypeScript/JavaScript files, the chunker uses the TypeScript compiler API to create semantically meaningful chunks:

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   source.ts     │────▶│   TSASTChunker   │────▶│  Chunk 1: class │
│                 │     │                  │     │  Chunk 2: func  │
│  class Foo {}   │     │  Keeps blocks    │     │  Chunk 3: iface │
│  function bar() │     │  intact          │     └─────────────────┘
│  interface Baz  │     └──────────────────┘
└─────────────────┘
```

**Benefits:**
- Functions, classes, and interfaces stay intact
- Large blocks are recursively subdivided
- Non-JS/TS files fall back to line-based chunking
- Better embedding quality due to semantic coherence

**Supported file types:**
- `.ts`, `.tsx` → AST chunking
- `.js`, `.jsx` → AST chunking
- Other files → Line-based chunking

---

### Matryoshka Embeddings (MRL)

Models like `embeddinggemma` support Matryoshka Representation Learning, where the first N dimensions preserve semantic meaning:

| Dimension | Storage | Quality | Use Case |
|-----------|---------|---------|----------|
| 768 | 768 bytes/vec | Best | Default, high precision |
| 512 | 512 bytes/vec | Good | Balanced |
| 256 | 256 bytes/vec | Acceptable | Large codebases, speed |

**Configure dimension:**
```bash
# Use 256 dimensions (3x less storage)
npx rag config embeddingDimension 256
npx rag build  # Re-index with new dimension
```

**How it works:**
```
Full embedding (768D):  [0.12, 0.45, 0.78, ..., 0.33]
                         ↓ slice(0, 256)
Reduced (256D):         [0.12, 0.45, 0.78, ..., 0.91]
                         └── First 256 dims preserve ~85% semantic info
```

---

### 3D Visualization (PCA & UMAP)

The Semantic Map view supports two dimensionality reduction methods to project high-dimensional embeddings to 3D:

| Method | Speed | Deterministic | Best For |
|--------|-------|---------------|----------|
| **PCA** | Fast | Yes | Quick exploration, global structure |
| **UMAP** | Slower | No | Better cluster separation, local structure |

```
768D embedding → PCA/UMAP → 3D coordinates (x, y, z)
```

**PCA** (Principal Component Analysis):
- Variance explained: PC1 + PC2 + PC3 ≈ 60-80%
- Deterministic results

**UMAP** (Uniform Manifold Approximation):
- Better at preserving local cluster structure
- Non-deterministic (results may vary)

**Features:**
- Toggle between PCA and UMAP in the UI
- Interactive rotation and zoom (Three.js + OrbitControls)
- Color-coded by cluster assignment
- Hover tooltips with file info
- Lazy-loaded (~130KB gzipped)

---

## Roadmap

- [x] Multiple embedding models (Ollama)
- [x] Hierarchical directory support
- [x] AGENTS.md enrichment
- [x] Semantic commit analysis
- [x] MCP server integration
- [x] Web dashboard
- [x] 3D cluster visualizer
- [x] AST-aware chunking
- [x] Matryoshka embedding support
- [x] UMAP visualization option
- [ ] VS Code extension
- [ ] OpenAI provider support

---

## License

MIT License. See `LICENSE` for details.
