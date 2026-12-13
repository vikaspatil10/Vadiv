'use strict';

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const config = require('../config/env');
const User = require('../models/User');

const resetAdminPassword = async () => {
  const email = process.env.ADMIN_RESET_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_RESET_PASSWORD;

  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error('Set ADMIN_RESET_EMAIL to the existing admin email.');
  }
  if (!password || password.length < 16) {
    throw new Error('Set ADMIN_RESET_PASSWORD to a new unique password of at least 16 characters.');
  }

  await mongoose.connect(config.db.uri);

  const user = await User.findOne({ email, isDeleted: false }).populate('role');
  if (!user || !['admin', 'super_admin'].includes(user.role?.name)) {
    throw new Error('No non-deleted admin or super_admin account was found for that email. No account was changed.');
  }

  user.passwordHash = await bcrypt.hash(password, 12);
  user.loginAttempts = 0;
  user.lockUntil = undefined;
  user.refreshTokens = [];
  await user.save();

  console.log(`Password reset for admin account ${email}; existing sessions were revoked.`);
};

resetAdminPassword()
  .catch((error) => {
    console.error(`Admin password reset failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });