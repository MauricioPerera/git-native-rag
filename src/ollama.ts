import { EmbeddingProvider } from "./provider";

export class OllamaClient implements EmbeddingProvider {
    constructor(private baseUrl: string = "http://localhost:11434") {}

    async embed(model: string, text: string): Promise<number[]> {
        const response = await fetch(`${this.baseUrl}/api/embed`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ model, input: text })
        });

        if (!response.ok) {
            throw new Error(`Ollama embed failed: ${response.statusText}`);
        }

        const data = await response.json();
        return data.embeddings[0];
    }

    async generate(model: string, prompt: string): Promise<string> {
        const response = await fetch(`${this.baseUrl}/api/generate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ model, prompt, stream: false })
        });

        if (!response.ok) {
            throw new Error(`Ollama generate failed: ${response.statusText}`);
        }

        const data = await response.json();
        return data.response;
    }
}
