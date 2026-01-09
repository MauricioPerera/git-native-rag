import type { ClusterVisualizer } from './visualizer/three-scene';
import type { Visualize3DResponse, ReductionMethod } from './visualizer/types';

const viewTitle = document.getElementById('view-title');
const viewContent = document.getElementById('view-content');

// Active visualizer instance (for cleanup)
let activeVisualizer: ClusterVisualizer | null = null;
let currentMethod: ReductionMethod = 'pca';

async function fetchMetrics() {
    const res = await fetch('/api/metrics');
    return await res.json();
}

// Cleanup function for 3D visualizer
function cleanupVisualizer() {
    if (activeVisualizer) {
        activeVisualizer.dispose();
        activeVisualizer = null;
    }
}

async function renderOverview() {
    cleanupVisualizer();
    if (!viewContent || !viewTitle) return;
    viewTitle.innerText = "Dashboard Overview";
    viewContent.innerHTML = `<div class="loading">Fetching metrics...</div>`;

    try {
        const metrics = await fetchMetrics();
        viewContent.innerHTML = `
            <div class="metrics-grid">
                <div class="metric-card">
                    <h3>Files Indexed</h3>
                    <div class="metric-value">${metrics.filesIndexed}</div>
                </div>
                <div class="metric-card">
                    <h3>Thematic Clusters</h3>
                    <div class="metric-value">${metrics.thematicClusters}</div>
                </div>
                <div class="metric-card">
                    <h3>Commits Analyzed</h3>
                    <div class="metric-value">${metrics.commitsAnalyzed}</div>
                </div>
                <div class="metric-card">
                    <h3>DB Size</h3>
                    <div class="metric-value">${metrics.dbSize}</div>
                </div>
            </div>

            <div class="card-large">
                <h3>System Status</h3>
                <p>Provider: <strong>${metrics.provider}</strong></p>
                <p>Embedding Model: <strong>${metrics.model}</strong></p>
            </div>
        `;
    } catch (e) {
        viewContent.innerHTML = `<div class="error">Error connecting to local API server.</div>`;
    }
}

async function renderSearchLab() {
    cleanupVisualizer();
    if (!viewContent || !viewTitle) return;
    viewTitle.innerText = "Search Laboratory";
    viewContent.innerHTML = `
        <div class="search-container">
            <input type="text" id="lab-query" class="search-input" placeholder="Enter semantic query...">
            <button id="run-search" class="search-btn">Run Search</button>
        </div>
        <div id="search-results" style="margin-top: 2rem;"></div>
    `;

    document.getElementById('run-search')?.addEventListener('click', async () => {
        const query = (document.getElementById('lab-query') as HTMLInputElement).value;
        const resultsDiv = document.getElementById('search-results');
        if (!resultsDiv) return;

        resultsDiv.innerHTML = "Searching...";
        const res = await fetch('/api/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query, limit: 5 })
        });
        const results = await res.json();

        resultsDiv.innerHTML = results.map((r: any) => `
            <div class="result-card">
                <strong>${r.type.toUpperCase()}: ${r.path}</strong>
                <span style="float: right; font-size: 0.8rem; color: var(--success);">${(r.similarity * 100).toFixed(1)}% match</span>
                <pre>${r.extra || r.range_start ? 'Snippet/Commit details below' : ''}</pre>
            </div>
        `).join('');
    });
}

async function loadVisualization(method: ReductionMethod) {
    const container = document.getElementById('three-container');
    const statsDiv = document.getElementById('viz-stats');

    if (!container || !statsDiv) return;

    statsDiv.innerHTML = `<span class="loading-inline">Loading ${method.toUpperCase()}...</span>`;

    try {
        const response = await fetch(`/api/visualize/3d?method=${method}`);
        const data: Visualize3DResponse = await response.json();

        if (data.points.length === 0) {
            statsDiv.innerHTML = '<span class="error">No data available</span>';
            return;
        }

        // Update stats display
        if (method === 'pca' && data.variance_explained.length > 0) {
            const varianceStr = data.variance_explained
                .map(v => (v * 100).toFixed(1) + '%')
                .join(' + ');
            statsDiv.innerHTML = `
                <span>Points: <strong>${data.total_points}</strong></span>
                <span>Method: <strong>${method.toUpperCase()}</strong></span>
                <span>Variance: <strong>${varianceStr}</strong></span>
            `;
        } else {
            statsDiv.innerHTML = `
                <span>Points: <strong>${data.total_points}</strong></span>
                <span>Method: <strong>${method.toUpperCase()}</strong></span>
                <span class="umap-note">UMAP: Better cluster separation</span>
            `;
        }

        // Cleanup previous visualizer
        if (activeVisualizer) {
            activeVisualizer.dispose();
        }

        // Load and initialize Three.js visualizer
        const { ClusterVisualizer } = await import('./visualizer/three-scene');
        activeVisualizer = new ClusterVisualizer(container);
        activeVisualizer.setPoints(data.points);
        activeVisualizer.animate();

    } catch (e) {
        console.error('Visualization error:', e);
        statsDiv.innerHTML = '<span class="error">Error loading visualization</span>';
    }
}

async function renderSemanticMap() {
    cleanupVisualizer();
    if (!viewContent || !viewTitle) return;
    viewTitle.innerText = "Semantic Map";

    // Color palette (must match three-scene.ts)
    const colors = [
        '#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
        '#06b6d4', '#f97316', '#ec4899', '#84cc16', '#64748b'
    ];

    viewContent.innerHTML = `
        <div class="visualizer-controls">
            <div class="method-toggle">
                <button class="method-btn ${currentMethod === 'pca' ? 'active' : ''}" data-method="pca">
                    PCA
                    <span class="method-desc">Fast, deterministic</span>
                </button>
                <button class="method-btn ${currentMethod === 'umap' ? 'active' : ''}" data-method="umap">
                    UMAP
                    <span class="method-desc">Better clustering</span>
                </button>
            </div>
            <div id="viz-stats" class="viz-stats">
                <span class="loading-inline">Loading...</span>
            </div>
        </div>
        <div id="three-container" class="visualizer-container"></div>
        <div class="visualizer-legend" id="cluster-legend"></div>
        <p class="visualizer-hint">Drag to rotate, scroll to zoom, hover for details</p>
    `;

    // Setup method toggle buttons
    document.querySelectorAll('.method-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const method = (e.currentTarget as HTMLElement).dataset.method as ReductionMethod;
            if (method === currentMethod) return;

            currentMethod = method;
            document.querySelectorAll('.method-btn').forEach(b => b.classList.remove('active'));
            (e.currentTarget as HTMLElement).classList.add('active');

            await loadVisualization(method);
        });
    });

    // Load initial visualization
    try {
        const response = await fetch(`/api/visualize/3d?method=${currentMethod}`);
        const data: Visualize3DResponse = await response.json();

        if (data.points.length === 0) {
            viewContent.innerHTML = `
                <div class="card-large">
                    <h3>No Data to Visualize</h3>
                    <p>Run <code>rag build</code> and <code>rag cluster -k 5</code> first to index and cluster your codebase.</p>
                </div>
            `;
            return;
        }

        // Build legend
        const clusters = [...new Set(data.points.map(p => p.cluster_id))].sort((a, b) => {
            if (a === null) return 1;
            if (b === null) return -1;
            return a - b;
        });

        const legendDiv = document.getElementById('cluster-legend');
        if (legendDiv) {
            legendDiv.innerHTML = clusters.map(c => {
                const colorIndex = c !== null ? c % 10 : 9;
                return `
                    <div class="legend-item">
                        <span class="legend-color" style="background: ${colors[colorIndex]}; color: ${colors[colorIndex]}"></span>
                        Cluster ${c ?? 'None'}
                    </div>
                `;
            }).join('');
        }

        await loadVisualization(currentMethod);

    } catch (e) {
        console.error('Visualization error:', e);
        viewContent.innerHTML = `<div class="error">Error loading 3D visualization. Check console for details.</div>`;
    }
}

async function renderConfig() {
    cleanupVisualizer();
    if (!viewContent || !viewTitle) return;
    viewTitle.innerText = "Configuration";
    viewContent.innerHTML = `<div class="loading">Loading configuration...</div>`;

    try {
        const config = await fetch('/api/config').then(r => r.json());

        viewContent.innerHTML = `
            <div class="card-large">
                <h3>Current Configuration</h3>
                <div class="config-grid" style="margin-top: 1.5rem;">
                    <div class="config-item">
                        <label>Provider</label>
                        <span class="config-value">${config.provider}</span>
                    </div>
                    <div class="config-item">
                        <label>Embedding Model</label>
                        <span class="config-value">${config.embeddingModel}</span>
                    </div>
                    <div class="config-item">
                        <label>Summary Model</label>
                        <span class="config-value">${config.summaryModel || 'none'}</span>
                    </div>
                    <div class="config-item">
                        <label>Max Context Tokens</label>
                        <span class="config-value">${config.maxContextTokens}</span>
                    </div>
                    <div class="config-item">
                        <label>Embedding Dimension</label>
                        <span class="config-value">${config.embeddingDimension}</span>
                    </div>
                </div>
            </div>
            <div class="card-large" style="margin-top: 1.5rem;">
                <h3>CLI Commands</h3>
                <div class="code-block">
                    <code>rag init</code> - Initialize RAG manifest<br>
                    <code>rag sync</code> - Sync with Git state<br>
                    <code>rag build</code> - Build vector index<br>
                    <code>rag search "query"</code> - Semantic search<br>
                    <code>rag cluster -k 5</code> - Create clusters<br>
                    <code>rag mcp</code> - Start MCP server<br>
                    <code>rag ui</code> - Launch this UI<br>
                    <code>rag config embeddingModel gemma</code> - Update config
                </div>
            </div>
        `;
    } catch (e) {
        viewContent.innerHTML = `<div class="error">Error loading configuration.</div>`;
    }
}

// Simple Router
document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', (e) => {
        const view = (e.target as HTMLElement).dataset.view;
        document.querySelector('.nav-item.active')?.classList.remove('active');
        (e.target as HTMLElement).classList.add('active');

        if (view === 'overview') renderOverview();
        if (view === 'search') renderSearchLab();
        if (view === 'semantic') renderSemanticMap();
        if (view === 'config') renderConfig();
    });
});

// Initial Load
renderOverview();
