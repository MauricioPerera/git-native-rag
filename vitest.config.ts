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
        // Exclude slow Ollama/Gemma tests from regular runs
        exclude: [
            '**/node_modules/**',
            '**/real-ollama.test.ts',
            '**/gemma-models.test.ts'
        ]
    }
});
