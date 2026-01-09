import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { OllamaClient } from "../src/ollama";

describe("OllamaClient", () => {
    let originalFetch: typeof global.fetch;

    beforeEach(() => {
        originalFetch = global.fetch;
    });

    afterEach(() => {
        global.fetch = originalFetch;
        vi.restoreAllMocks();
    });

    describe("constructor", () => {
        it("should use default baseUrl", () => {
            const client = new OllamaClient();
            expect((client as any).baseUrl).toBe("http://localhost:11434");
        });

        it("should accept custom baseUrl", () => {
            const client = new OllamaClient("http://custom:8080");
            expect((client as any).baseUrl).toBe("http://custom:8080");
        });
    });

    describe("embed", () => {
        it("should call correct endpoint with model and input", async () => {
            const mockFetch = vi.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({ embeddings: [[0.1, 0.2, 0.3]] })
            });
            global.fetch = mockFetch;

            const client = new OllamaClient();
            await client.embed("nomic-embed", "test input");

            expect(mockFetch).toHaveBeenCalledWith(
                "http://localhost:11434/api/embed",
                expect.objectContaining({
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ model: "nomic-embed", input: "test input" })
                })
            );
        });

        it("should return embedding array from response", async () => {
            const expectedEmbedding = [0.1, 0.2, 0.3, 0.4, 0.5];
            global.fetch = vi.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({ embeddings: [expectedEmbedding] })
            });

            const client = new OllamaClient();
            const result = await client.embed("model", "input");

            expect(result).toEqual(expectedEmbedding);
        });

        it("should throw error on non-ok response", async () => {
            global.fetch = vi.fn().mockResolvedValue({
                ok: false,
                statusText: "Internal Server Error"
            });

            const client = new OllamaClient();

            await expect(client.embed("model", "input")).rejects.toThrow(
                "Ollama embed failed: Internal Server Error"
            );
        });

        it("should throw error on network failure", async () => {
            global.fetch = vi.fn().mockRejectedValue(new Error("Network error"));

            const client = new OllamaClient();

            await expect(client.embed("model", "input")).rejects.toThrow("Network error");
        });

        it("should use custom baseUrl for embed requests", async () => {
            const mockFetch = vi.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({ embeddings: [[0.1]] })
            });
            global.fetch = mockFetch;

            const client = new OllamaClient("http://remote:9000");
            await client.embed("model", "input");

            expect(mockFetch).toHaveBeenCalledWith(
                "http://remote:9000/api/embed",
                expect.anything()
            );
        });
    });

    describe("generate", () => {
        it("should call correct endpoint with model and prompt", async () => {
            const mockFetch = vi.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({ response: "Generated text" })
            });
            global.fetch = mockFetch;

            const client = new OllamaClient();
            await client.generate("gemma:2b", "Generate something");

            expect(mockFetch).toHaveBeenCalledWith(
                "http://localhost:11434/api/generate",
                expect.objectContaining({
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        model: "gemma:2b",
                        prompt: "Generate something",
                        stream: false
                    })
                })
            );
        });

        it("should return response text", async () => {
            const expectedResponse = "This is the generated response text.";
            global.fetch = vi.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({ response: expectedResponse })
            });

            const client = new OllamaClient();
            const result = await client.generate("model", "prompt");

            expect(result).toBe(expectedResponse);
        });

        it("should throw error on non-ok response", async () => {
            global.fetch = vi.fn().mockResolvedValue({
                ok: false,
                statusText: "Bad Request"
            });

            const client = new OllamaClient();

            await expect(client.generate("model", "prompt")).rejects.toThrow(
                "Ollama generate failed: Bad Request"
            );
        });

        it("should throw error on network failure", async () => {
            global.fetch = vi.fn().mockRejectedValue(new Error("Connection refused"));

            const client = new OllamaClient();

            await expect(client.generate("model", "prompt")).rejects.toThrow(
                "Connection refused"
            );
        });

        it("should disable streaming", async () => {
            const mockFetch = vi.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({ response: "text" })
            });
            global.fetch = mockFetch;

            const client = new OllamaClient();
            await client.generate("model", "prompt");

            const callBody = JSON.parse(mockFetch.mock.calls[0][1].body);
            expect(callBody.stream).toBe(false);
        });

        it("should use custom baseUrl for generate requests", async () => {
            const mockFetch = vi.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({ response: "text" })
            });
            global.fetch = mockFetch;

            const client = new OllamaClient("http://gpu-server:11434");
            await client.generate("model", "prompt");

            expect(mockFetch).toHaveBeenCalledWith(
                "http://gpu-server:11434/api/generate",
                expect.anything()
            );
        });
    });

    describe("error handling", () => {
        it("should handle 404 Not Found", async () => {
            global.fetch = vi.fn().mockResolvedValue({
                ok: false,
                statusText: "Not Found"
            });

            const client = new OllamaClient();

            await expect(client.embed("invalid-model", "input")).rejects.toThrow(
                "Ollama embed failed: Not Found"
            );
        });

        it("should handle 500 Internal Server Error", async () => {
            global.fetch = vi.fn().mockResolvedValue({
                ok: false,
                statusText: "Internal Server Error"
            });

            const client = new OllamaClient();

            await expect(client.generate("model", "prompt")).rejects.toThrow(
                "Ollama generate failed: Internal Server Error"
            );
        });

        it("should handle timeout errors", async () => {
            global.fetch = vi.fn().mockRejectedValue(new Error("Request timeout"));

            const client = new OllamaClient();

            await expect(client.embed("model", "input")).rejects.toThrow(
                "Request timeout"
            );
        });

        it("should handle connection refused", async () => {
            global.fetch = vi.fn().mockRejectedValue(
                new Error("connect ECONNREFUSED 127.0.0.1:11434")
            );

            const client = new OllamaClient();

            await expect(client.embed("model", "input")).rejects.toThrow(
                "connect ECONNREFUSED"
            );
        });
    });

    describe("different models", () => {
        it("should work with different embedding models", async () => {
            const mockFetch = vi.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({ embeddings: [[0.1]] })
            });
            global.fetch = mockFetch;

            const client = new OllamaClient();

            await client.embed("nomic-embed-text", "input");
            expect(JSON.parse(mockFetch.mock.calls[0][1].body).model).toBe("nomic-embed-text");

            await client.embed("mxbai-embed-large", "input");
            expect(JSON.parse(mockFetch.mock.calls[1][1].body).model).toBe("mxbai-embed-large");
        });

        it("should work with different generation models", async () => {
            const mockFetch = vi.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve({ response: "text" })
            });
            global.fetch = mockFetch;

            const client = new OllamaClient();

            await client.generate("gemma:2b", "prompt");
            expect(JSON.parse(mockFetch.mock.calls[0][1].body).model).toBe("gemma:2b");

            await client.generate("llama3:8b", "prompt");
            expect(JSON.parse(mockFetch.mock.calls[1][1].body).model).toBe("llama3:8b");
        });
    });
});
