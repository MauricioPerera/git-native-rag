import { OllamaClient } from "./ollama";

export interface EmbeddingProvider {
    embed(model: string, text: string): Promise<number[]>;
    generate(model: string, prompt: string): Promise<string>;
}

import { OpenAIClient } from "./openai";

export class ProviderFactory {
    static getProvider(type: string): EmbeddingProvider {
        if (type === "ollama") {
            return new OllamaClient();
        }
        if (type === "openai") {
            return new OpenAIClient();
        }
        throw new Error(`Unsupported provider: ${type}`);
    }
}
