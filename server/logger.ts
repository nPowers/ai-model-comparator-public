/**
 * Centralized logging system with Winston
 * - Structured logging with levels (info, warn, error)
 * - Daily log rotation (keeps 2 weeks)
 * - Separate error logs from general logs
 * - JSON format for easy parsing
 */

import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import path from 'path';
import fs from 'fs';

// Create logs directory if it doesn't exist
const logsDir = path.join(process.cwd(), 'logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// Custom format for console output (human-readable)
const consoleFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.colorize(),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
    return `${timestamp} [${level}]: ${message} ${metaStr}`;
  })
);

// JSON format for file output (machine-readable)
const fileFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json()
);

// Transport: Console (development)
const consoleTransport = new winston.transports.Console({
  format: consoleFormat,
  level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
});

// Transport: All logs (daily rotation, 14 days retention)
const allLogsTransport = new DailyRotateFile({
  filename: path.join(logsDir, 'application-%DATE%.log'),
  datePattern: 'YYYY-MM-DD',
  maxFiles: '14d', // Keep 2 weeks
  maxSize: '20m', // Rotate if file exceeds 20MB
  format: fileFormat,
  level: 'info',
});

// Transport: Error logs only (daily rotation, 14 days retention)
const errorLogsTransport = new DailyRotateFile({
  filename: path.join(logsDir, 'error-%DATE%.log'),
  datePattern: 'YYYY-MM-DD',
  maxFiles: '14d',
  maxSize: '20m',
  format: fileFormat,
  level: 'error',
});

// Create Winston logger instance
export const logger = winston.createLogger({
  level: 'info',
  transports: [
    consoleTransport,
    allLogsTransport,
    errorLogsTransport,
  ],
  // Handle uncaught exceptions and rejections
  exceptionHandlers: [
    new DailyRotateFile({
      filename: path.join(logsDir, 'exceptions-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      maxFiles: '14d',
      format: fileFormat,
    }),
  ],
  rejectionHandlers: [
    new DailyRotateFile({
      filename: path.join(logsDir, 'rejections-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      maxFiles: '14d',
      format: fileFormat,
    }),
  ],
});

/**
 * Helper function to log errors with context
 */
export function logError(error: Error | unknown, context?: Record<string, any>) {
  if (error instanceof Error) {
    logger.error(error.message, {
      stack: error.stack,
      name: error.name,
      ...context,
    });
  } else {
    logger.error('Unknown error', {
      error: String(error),
      ...context,
    });
  }
}

/**
 * Helper function to log API requests
 */
export function logRequest(method: string, path: string, userId?: string, meta?: Record<string, any>) {
  logger.info('API Request', {
    method,
    path,
    userId,
    ...meta,
  });
}

/**
 * Helper function to log API responses
 */
export function logResponse(method: string, path: string, statusCode: number, duration: number, meta?: Record<string, any>) {
  logger.info('API Response', {
    method,
    path,
    statusCode,
    duration: `${duration}ms`,
    ...meta,
  });
}

/**
 * Helper function to log security events
 */
export function logSecurity(event: string, userId?: string, meta?: Record<string, any>) {
  logger.warn('Security Event', {
    event,
    userId,
    timestamp: new Date().toISOString(),
    ...meta,
  });
}

// Log startup
logger.info('Logger initialized', {
  environment: process.env.NODE_ENV || 'development',
  logsDirectory: logsDir,
  retention: '14 days',
});

export default logger;
