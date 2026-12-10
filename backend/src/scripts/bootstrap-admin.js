'use strict';

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const config = require('../config/env');
const Role = require('../models/Role');
const User = require('../models/User');

const adminPermissions = [
  'users:read', 'users:create', 'users:update', 'users:delete',
  'tables:read', 'tables:create', 'tables:update', 'tables:delete',
  'menu:read', 'menu:create', 'menu:update', 'menu:delete',
  'orders:read', 'orders:create', 'orders:update', 'orders:delete',
  'kds:read', 'kds:update',
  'billing:read', 'billing:create', 'billing:update', 'billing:refund',
  'dashboard:read', 'reports:read', 'audit:read',
  'settings:read', 'settings:update',
];

const bootstrapAdmin = async () => {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const name = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'Administrator';

  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error('Set BOOTSTRAP_ADMIN_EMAIL to a valid email address.');
  }
  if (!password || password.length < 16) {
    throw new Error('Set BOOTSTRAP_ADMIN_PASSWORD to a unique password of at least 16 characters.');
  }

  await mongoose.connect(config.db.uri);

  const existingUser = await User.findOne({ email }).select('_id isDeleted');
  if (existingUser) {
    throw new Error('A user with that email already exists. No account was changed.');
  }

  let adminRole = await Role.findOne({ name: 'admin' });
  if (!adminRole) {
    adminRole = await Role.create({ name: 'admin', permissions: adminPermissions });
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await User.create({
    name,
    email,
    passwordHash,
    role: adminRole._id,
    isActive: true,
    isDeleted: false,
    refreshTokens: [],
    loginAttempts: 0,
  });

  console.log(`Admin account created for ${email}. Remove the bootstrap environment variables now.`);
};

bootstrapAdmin()
  .catch((error) => {
    console.error(`Admin bootstrap failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });