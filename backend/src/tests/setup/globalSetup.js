'use strict';
const { MongoMemoryServer } = require('mongodb-memory-server');

module.exports = async () => {
  const mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  process.env.DB_URI = uri;
  process.env.JWT_ACCESS_SECRET = 'test-access-secret-32-chars-minimum!!';
  process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-32-chars-minimum!';
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.NODE_ENV = 'test';
  process.env.UPLOAD_DIR = 'uploads';
  global.__MONGOD__ = mongod;
};
