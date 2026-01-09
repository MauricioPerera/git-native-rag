
/**
 * Logger Utility
 * Structured logging for the application
 */
export enum LogLevel {
    DEBUG = 0,
    INFO = 1,
    WARN = 2,
    ERROR = 3
}

export class Logger {
    constructor(private context: string, private minLevel: LogLevel = LogLevel.INFO) {}

    debug(message: string, data?: any) {
        this.log(LogLevel.DEBUG, message, data);
    }

    info(message: string, data?: any) {
        this.log(LogLevel.INFO, message, data);
    }

    warn(message: string, data?: any) {
        this.log(LogLevel.WARN, message, data);
    }

    error(message: string, error?: Error) {
        this.log(LogLevel.ERROR, message, { error: error?.message, stack: error?.stack });
    }

    private log(level: LogLevel, message: string, data?: any) {
        if (level < this.minLevel) return;

        const timestamp = new Date().toISOString();
        const levelName = LogLevel[level];
        console.log(JSON.stringify({ timestamp, level: levelName, context: this.context, message, ...data }));
    }
}
