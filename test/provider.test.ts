import { describe, it, expect, vi } from "vitest";
import { ProviderFactory, EmbeddingProvider } from "../src/provider";
import { OllamaClient } from "../src/ollama";

// Don't mock OllamaClient for these tests - we want to test the factory behavior
vi.unmock("../src/ollama");

describe("ProviderFactory", () => {
    describe("getProvider", () => {
        it("should return OllamaClient for 'ollama' type", () => {
            const provider = ProviderFactory.getProvider("ollama");

            expect(provider).toBeInstanceOf(OllamaClient);
        });

        it("should return a provider that implements EmbeddingProvider interface", () => {
            const provider = ProviderFactory.getProvider("ollama");

            // Check interface methods exist
            expect(typeof provider.embed).toBe("function");
            expect(typeof provider.generate).toBe("function");
        });

        it("should throw error for unsupported provider type", () => {
            expect(() => ProviderFactory.getProvider("openai")).toThrow(
                "Unsupported provider: openai"
            );
        });

        it("should throw error for unknown provider type", () => {
            expect(() => ProviderFactory.getProvider("unknown")).toThrow(
                "Unsupported provider: unknown"
            );
        });

        it("should create new instance on each call", () => {
            const provider1 = ProviderFactory.getProvider("ollama");
            const provider2 = ProviderFactory.getProvider("ollama");

            // Each call should return a new instance
            expect(provider1).not.toBe(provider2);
        });
    });
});

describe("EmbeddingProvider Interface", () => {
    it("embed method should accept model and input parameters", async () => {
        const provider = ProviderFactory.getProvider("ollama");

        // This would fail at runtime without Ollama, but we're testing the interface
        expect(provider.embed).toBeDefined();
        expect(provider.embed.length).toBe(2); // Two parameters
    });

    it("generate method should accept model and prompt parameters", async () => {
        const provider = ProviderFactory.getProvider("ollama");

        expect(provider.generate).toBeDefined();
        expect(provider.generate.length).toBe(2); // Two parameters
    });
});
