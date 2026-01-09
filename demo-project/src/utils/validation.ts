
/**
 * Validation Utilities
 * Input validation and sanitization helpers
 */
export function isValidEmail(email: string): boolean {
    const emailRegex = /^[^s@]+@[^s@]+.[^s@]+$/;
    return emailRegex.test(email);
}

export function isValidPassword(password: string): boolean {
    // At least 8 chars, 1 uppercase, 1 lowercase, 1 number
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*d)[a-zA-Zd]{8,}$/;
    return passwordRegex.test(password);
}

export function sanitizeInput(input: string): string {
    return input.trim().replace(/[<>]/g, '');
}

export function validateUserInput(data: UserInput): ValidationResult {
    const errors: string[] = [];

    if (!data.username || data.username.length < 3) {
        errors.push("Username must be at least 3 characters");
    }

    if (!isValidEmail(data.email)) {
        errors.push("Invalid email format");
    }

    if (!isValidPassword(data.password)) {
        errors.push("Password must be at least 8 chars with uppercase, lowercase, and number");
    }

    return { valid: errors.length === 0, errors };
}
