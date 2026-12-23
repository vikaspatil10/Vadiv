'use strict';
const Joi = require('joi');
require('dotenv').config();

const envSchema = Joi.object({
  PORT: Joi.number().default(3000),
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  DB_URI: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.string().min(1).required(),
    otherwise: Joi.string().optional().allow('').default('mongodb://127.0.0.1:27017/vadhiv'),
  }),
  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_EXPIRY: Joi.string().default('15m'),
  JWT_REFRESH_EXPIRY: Joi.string().default('7d'),
  REDIS_URL: Joi.string().default('redis://localhost:6379'),
  ALLOWED_ORIGINS: Joi.string().default('http://localhost:4200'),
  UPLOAD_DIR: Joi.string().default('uploads'),
  MAX_FILE_SIZE: Joi.number().default(5242880),
  MAX_DISCOUNT_PCT: Joi.number().min(0).max(100).default(50),
  LOG_LEVEL: Joi.string().default('info'),
  LOG_DIR: Joi.string().default('logs'),
}).unknown(true);

const { error, value: envVars } = envSchema.validate(process.env);
if (error) {
  throw new Error(`Config validation error: ${error.message}`);
}

if (envVars.NODE_ENV === 'production') {
  const exampleSecrets = [
    'your_access_secret_here_min_32_chars',
    'your_refresh_secret_here_min_32_chars',
  ];
  if (
    envVars.JWT_ACCESS_SECRET === envVars.JWT_REFRESH_SECRET ||
    exampleSecrets.includes(envVars.JWT_ACCESS_SECRET) ||
    exampleSecrets.includes(envVars.JWT_REFRESH_SECRET)
  ) {
    throw new Error('Production JWT secrets must be distinct and must not use example placeholders.');
  }
}

const allowedOrigins = [...new Set(
  envVars.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean)
)];

// In non-production, also allow dev localhost/LAN and Capacitor mobile origins.
// In production, explicitly list every allowed origin in ALLOWED_ORIGINS (including https://localhost or capacitor://localhost if using the Android app).
if (envVars.NODE_ENV !== 'production') {
  for (const devOrigin of ['https://localhost', 'http://localhost', 'capacitor://localhost']) {
    if (!allowedOrigins.includes(devOrigin)) allowedOrigins.push(devOrigin);
  }
}

const DEV_LAN_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i;

const isOriginAllowed = (origin) => {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  return envVars.NODE_ENV !== 'production' && DEV_LAN_ORIGIN_RE.test(origin);
};

const config = Object.freeze({
  port: envVars.PORT,
  nodeEnv: envVars.NODE_ENV,
  isProduction: envVars.NODE_ENV === 'production',
  db: { uri: envVars.DB_URI },
  jwt: {
    accessSecret: envVars.JWT_ACCESS_SECRET,
    refreshSecret: envVars.JWT_REFRESH_SECRET,
    accessExpiry: envVars.JWT_ACCESS_EXPIRY,
    refreshExpiry: envVars.JWT_REFRESH_EXPIRY,
  },
  redis: { url: envVars.REDIS_URL },
  cors: {
    allowedOrigins,
    isOriginAllowed,
  },
  upload: { dir: envVars.UPLOAD_DIR, maxFileSize: envVars.MAX_FILE_SIZE },
  billing: { maxDiscountPct: envVars.MAX_DISCOUNT_PCT },
  logging: { level: envVars.LOG_LEVEL, dir: envVars.LOG_DIR },
});

module.exports = config;
