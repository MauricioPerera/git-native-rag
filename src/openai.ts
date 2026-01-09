
import { EmbeddingProvider } from "./provider";

export class OpenAIClient implements EmbeddingProvider {
    private apiKey: string;
    private baseUrl: string = "https://api.openai.com/v1";

    constructor() {
        const key = process.env.OPENAI_API_KEY;
        if (!key) {
            throw new Error("OPENAI_API_KEY environment variable is not set.");
        }
        this.apiKey = key;
    }

    async embed(model: string, text: string): Promise<number[]> {
        // OpenAI expects "input" as string or array of tokens
        const response = await fetch(`${this.baseUrl}/embeddings`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${this.apiKey}`
            },
            body: JSON.stringify({ model, input: text })
        });

        if (!response.ok) {
            const err = await response.text();
            throw new Error(`OpenAI embed failed: ${response.status} ${err}`);
        }

        const data = await response.json();
        return data.data[0].embedding;
    }

    async generate(model: string, prompt: string): Promise<string> {
        const response = await fetch(`${this.baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${this.apiKey}`
            },
            body: JSON.stringify({
                model,
                messages: [{ role: "user", content: prompt }],
                stream: false
            })
        });

        if (!response.ok) {
            const err = await response.text();
            throw new Error(`OpenAI generate failed: ${response.status} ${err}`);
        }

        const data = await response.json();
        return data.choices[0].message.content;
    }
}
