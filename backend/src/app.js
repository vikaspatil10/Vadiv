'use strict';
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const mongoSanitize = require('express-mongo-sanitize');
const xssClean = require('xss-clean');

const config = require('./config/env');
const { globalLimiter } = require('./middlewares/rateLimiter');
const errorHandler = require('./middlewares/errorHandler');
const apiRouter = require('./routes/index');
const { errorResponse } = require('./utils/response');

/**
 * Express application factory.
 * Applies all middleware in the correct order, mounts the API router,
 * and attaches the global error handler.
 *
 * @returns {import('express').Application}
 */
const createApp = () => {
  const app = express();

  // Render sits behind one trusted proxy; trust it so rate limiting uses the client IP.
  if (config.isProduction) {
    app.set('trust proxy', 1);
  }

  // ── Security headers ──────────────────────────────────────────────────────
  app.use(helmet());

  // ── CORS ──────────────────────────────────────────────────────────────────
  app.use(
    cors({
      origin: (origin, callback) => {
        // Requests without an Origin header are not subject to browser CORS.
        if (!origin) return callback(null, true);
        if (config.cors.allowedOrigins.includes(origin)) return callback(null, true);
        callback(new Error(`CORS: origin '${origin}' not allowed`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Branch-Id'],
    })
  );

  // ── Compression ───────────────────────────────────────────────────────────
  // Only compress responses larger than 1 KB (Requirement 22.7)
  app.use(compression({ threshold: 1024 }));

  // ── Body parsing ──────────────────────────────────────────────────────────
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // ── Input sanitisation ────────────────────────────────────────────────────
  // Strip XSS payloads from request bodies (Requirement 21.2)
  app.use(xssClean());
  // Prevent NoSQL injection by sanitising MongoDB operators (Requirement 21.3)
  app.use(mongoSanitize());

  // ── Global rate limiter ───────────────────────────────────────────────────
  app.use(globalLimiter);

  // ── Static file serving for uploads ──────────────────────────────────────
  app.use('/uploads', express.static(config.upload.dir));

  // ── Health check ─────────────────────────────────────────────────────────
  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // ── API routes ────────────────────────────────────────────────────────────
  app.use('/api/v1', apiRouter);

  // ── 404 handler for unmatched routes ─────────────────────────────────────
  app.use((req, res) => {
    errorResponse(res, 404, `Route ${req.method} ${req.originalUrl} not found`, null);
  });

  // ── Global error handler (must be last) ──────────────────────────────────
  app.use(errorHandler);

  return app;
};

module.exports = createApp;
