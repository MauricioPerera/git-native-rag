import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        // Run tests sequentially to avoid SQLite file locking issues on Windows
        pool: 'forks',
        poolOptions: {
            forks: {
                singleFork: true
            }
        },
        // Increase timeout for Ollama tests
        testTimeout: 120000,
        // Include all tests
        include: ['test/**/*.test.ts']
    }
});
