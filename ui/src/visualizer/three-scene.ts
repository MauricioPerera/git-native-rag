/**
 * Three.js 3D Cluster Visualizer
 * Renders code embeddings as interactive 3D scatter plot
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Point3DData } from './types';

// Cluster color palette (matches dashboard theme)
const CLUSTER_COLORS = [
    0x6366f1, // 0: indigo (accent)
    0x10b981, // 1: emerald (success)
    0xf59e0b, // 2: amber
    0xef4444, // 3: red
    0x8b5cf6, // 4: violet
    0x06b6d4, // 5: cyan
    0xf97316, // 6: orange
    0xec4899, // 7: pink
    0x84cc16, // 8: lime
    0x64748b  // 9+/null: slate (unclustered)
];

export class ClusterVisualizer {
    private scene: THREE.Scene;
    private camera: THREE.PerspectiveCamera;
    private renderer: THREE.WebGLRenderer;
    private controls: OrbitControls;
    private pointCloud: THREE.Points | null = null;
    private raycaster: THREE.Raycaster;
    private mouse: THREE.Vector2;
    private points: Point3DData[] = [];
    private tooltip: HTMLDivElement;
    private container: HTMLElement;
    private animationId: number | null = null;

    constructor(container: HTMLElement) {
        this.container = container;

        // Scene setup
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x0a0a0c);

        // Camera
        const aspect = container.clientWidth / container.clientHeight;
        this.camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 1000);
        this.camera.position.set(50, 50, 50);

        // Renderer
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(container.clientWidth, container.clientHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        container.appendChild(this.renderer.domElement);

        // Orbit controls for rotation/zoom
        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.minDistance = 10;
        this.controls.maxDistance = 200;

        // Raycaster for hover detection
        this.raycaster = new THREE.Raycaster();
        this.raycaster.params.Points!.threshold = 1.5;
        this.mouse = new THREE.Vector2();

        // Tooltip element
        this.tooltip = document.createElement('div');
        this.tooltip.className = 'visualizer-tooltip';
        this.tooltip.style.display = 'none';
        container.appendChild(this.tooltip);

        // Add visual helpers
        this.addHelpers();

        // Event listeners
        container.addEventListener('mousemove', this.onMouseMove.bind(this));
        window.addEventListener('resize', this.onResize.bind(this));
    }

    private addHelpers(): void {
        // Grid helper
        const grid = new THREE.GridHelper(100, 20, 0x333333, 0x1a1a1a);
        grid.position.y = -25;
        this.scene.add(grid);

        // Axes helper (small, subtle)
        const axes = new THREE.AxesHelper(15);
        axes.position.set(-45, -24, -45);
        this.scene.add(axes);

        // Ambient light for subtle shading
        const ambient = new THREE.AmbientLight(0xffffff, 0.5);
        this.scene.add(ambient);
    }

    setPoints(points: Point3DData[]): void {
        this.points = points;

        // Remove existing point cloud
        if (this.pointCloud) {
            this.scene.remove(this.pointCloud);
            this.pointCloud.geometry.dispose();
            (this.pointCloud.material as THREE.Material).dispose();
        }

        if (points.length === 0) return;

        // Calculate bounds for normalization
        let minX = Infinity, maxX = -Infinity;
        let minY = Infinity, maxY = -Infinity;
        let minZ = Infinity, maxZ = -Infinity;

        for (const p of points) {
            minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
            minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
            minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
        }

        // Scale to fit in view (40 units)
        const range = Math.max(maxX - minX, maxY - minY, maxZ - minZ) || 1;
        const scale = 40 / range;

        // Build geometry buffers
        const positions: number[] = [];
        const colors: number[] = [];

        for (const p of points) {
            // Center and scale coordinates
            positions.push((p.x - (minX + maxX) / 2) * scale);
            positions.push((p.y - (minY + maxY) / 2) * scale);
            positions.push((p.z - (minZ + maxZ) / 2) * scale);

            // Color by cluster
            const colorIndex = p.cluster_id !== null ? p.cluster_id % 10 : 9;
            const color = new THREE.Color(CLUSTER_COLORS[colorIndex]);
            colors.push(color.r, color.g, color.b);
        }

        // Create buffer geometry (efficient for many points)
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

        // Point material with vertex colors
        const material = new THREE.PointsMaterial({
            size: 1.2,
            vertexColors: true,
            transparent: true,
            opacity: 0.9,
            sizeAttenuation: true
        });

        this.pointCloud = new THREE.Points(geometry, material);
        this.scene.add(this.pointCloud);

        // Reset camera to view all points
        this.camera.position.set(50, 40, 50);
        this.controls.target.set(0, 0, 0);
        this.controls.update();
    }

    private onMouseMove(event: MouseEvent): void {
        const rect = this.container.getBoundingClientRect();
        this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        if (!this.pointCloud) {
            this.tooltip.style.display = 'none';
            return;
        }

        this.raycaster.setFromCamera(this.mouse, this.camera);
        const intersects = this.raycaster.intersectObject(this.pointCloud);

        if (intersects.length > 0 && intersects[0].index !== undefined) {
            const idx = intersects[0].index;
            const point = this.points[idx];

            if (point) {
                this.tooltip.innerHTML = `
                    <strong>${point.file}</strong><br>
                    Lines: ${point.range_start}-${point.range_end}<br>
                    Cluster: ${point.cluster_id ?? 'None'}
                `;
                this.tooltip.style.display = 'block';
                this.tooltip.style.left = `${event.clientX - rect.left + 15}px`;
                this.tooltip.style.top = `${event.clientY - rect.top + 15}px`;
            }
        } else {
            this.tooltip.style.display = 'none';
        }
    }

    private onResize(): void {
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;

        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
    }

    animate(): void {
        this.animationId = requestAnimationFrame(() => this.animate());
        this.controls.update();
        this.renderer.render(this.scene, this.camera);
    }

    dispose(): void {
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }

        // Cleanup Three.js resources
        if (this.pointCloud) {
            this.pointCloud.geometry.dispose();
            (this.pointCloud.material as THREE.Material).dispose();
        }

        this.renderer.dispose();
        this.controls.dispose();

        // Remove DOM elements
        if (this.renderer.domElement.parentNode) {
            this.container.removeChild(this.renderer.domElement);
        }
        if (this.tooltip.parentNode) {
            this.container.removeChild(this.tooltip);
        }

        // Remove event listeners
        window.removeEventListener('resize', this.onResize.bind(this));
    }
}

// Export color palette for legend
export const CLUSTER_COLOR_HEX = [
    '#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
    '#06b6d4', '#f97316', '#ec4899', '#84cc16', '#64748b'
];
