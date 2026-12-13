'use strict';

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const config = require('../config/env');
const { PERMISSIONS, ROLES } = require('../config/constants');
const Role = require('../models/Role');
const User = require('../models/User');

const superAdminPermissions = Object.entries(PERMISSIONS)
  .filter(([, allowedRoles]) => allowedRoles.includes(ROLES.SUPER_ADMIN))
  .map(([perm]) => perm);

const bootstrapAdmin = async () => {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const name = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'Super Administrator';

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

  let superAdminRole = await Role.findOne({ name: ROLES.SUPER_ADMIN });
  if (!superAdminRole) {
    superAdminRole = await Role.create({ name: ROLES.SUPER_ADMIN, permissions: superAdminPermissions });
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await User.create({
    name,
    email,
    passwordHash,
    role: superAdminRole._id,
    branchId: null,
    isActive: true,
    isDeleted: false,
    refreshTokens: [],
    loginAttempts: 0,
  });

  console.log(`Super Admin account created for ${email}. Remove the bootstrap environment variables now.`);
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
