import { describe, it, expect } from "vitest";
import { quantize, normalize } from "../src/utils";

describe("Utilities", () => {
    describe("quantize", () => {
        it("should correctly quantize a vector to int8", () => {
            const vector = [1.0, -1.0, 0.5, 0.0, -0.5];
            const expected = new Int8Array([127, -127, 64, 0, -63]);
            expect(quantize(vector)).toEqual(expected);
        });

        it("should clamp values outside [-1, 1]", () => {
            const vector = [2.0, -2.0];
            const expected = new Int8Array([127, -128]);
            expect(quantize(vector)).toEqual(expected);
        });
    });

    describe("normalize", () => {
        it("should normalize a vector to unit length", () => {
            const vector = [3.0, 4.0];
            const normalized = normalize(vector);
            const magnitude = Math.sqrt(normalized[0] ** 2 + normalized[1] ** 2);
            expect(magnitude).toBeCloseTo(1.0);
            expect(normalized[0]).toBeCloseTo(0.6);
            expect(normalized[1]).toBeCloseTo(0.8);
        });

        it("should return the same vector if magnitude is zero", () => {
            const vector = [0, 0];
            expect(normalize(vector)).toEqual([0, 0]);
        });
    });
});
