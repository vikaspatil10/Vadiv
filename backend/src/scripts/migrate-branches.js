'use strict';
require('dotenv').config();
const mongoose = require('mongoose');
const config = require('../config/env');
const { PERMISSIONS, ROLES } = require('../config/constants');

const Role = require('../models/Role');
const Branch = require('../models/Branch');
const User = require('../models/User');
const Table = require('../models/Table');
const MenuCategory = require('../models/MenuCategory');
const MenuItem = require('../models/MenuItem');
const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const Bill = require('../models/Bill');
const Transaction = require('../models/Transaction');
const Setting = require('../models/Setting');
const AuditLog = require('../models/AuditLog');

const buildRolePermissions = (roleName) =>
  Object.entries(PERMISSIONS)
    .filter(([, allowedRoles]) => allowedRoles.includes(roleName))
    .map(([perm]) => perm);

const dropLegacyIndex = async (model, indexName) => {
  try {
    const indexes = await model.collection.indexes();
    if (indexes.some((idx) => idx.name === indexName)) {
      await model.collection.dropIndex(indexName);
      console.log(`Dropped legacy index ${indexName} on ${model.collection.name}`);
    }
  } catch (err) {
    if (err.codeName !== 'NamespaceNotFound') {
      console.warn(`Could not check/drop ${indexName} on ${model.collection.name}: ${err.message}`);
    }
  }
};

const migrate = async () => {
  await mongoose.connect(config.db.uri);
  console.log('Connected to MongoDB');

  // 1. Drop legacy single-field unique indexes before syncing branch-scoped compound indexes
  await dropLegacyIndex(Table, 'tableNumber_1');
  await dropLegacyIndex(Setting, 'key_1');
  await dropLegacyIndex(Order, 'orderNumber_1');
  await dropLegacyIndex(Order, 'idempotencyKey_1');
  await dropLegacyIndex(Bill, 'invoiceNumber_1');

  // 2. Ensure all roles (including super_admin) have up-to-date permissions
  const roleMap = {};
  for (const roleName of Object.values(ROLES)) {
    const permissions = buildRolePermissions(roleName);
    const role = await Role.findOneAndUpdate(
      { name: roleName },
      { $set: { name: roleName, permissions } },
      { upsert: true, new: true }
    );
    roleMap[roleName] = role._id;
    console.log(`Role synced: ${roleName}`);
  }

  // 3. Ensure at least one default branch exists
  let defaultBranch = await Branch.findOne({ isDeleted: false }).sort({ createdAt: 1 });
  if (!defaultBranch) {
    defaultBranch = await Branch.create({
      name: 'Main Branch',
      code: 'BR1',
      address: 'Primary Location',
      isActive: true,
    });
    console.log('Created default branch: Main Branch (BR1)');
  }

  // 4. Backfill branchId on existing documents missing branchId
  const missingBranchFilter = { $or: [{ branchId: { $exists: false } }, { branchId: null }] };
  const collections = [
    ['Table', Table],
    ['MenuCategory', MenuCategory],
    ['MenuItem', MenuItem],
    ['Order', Order],
    ['OrderItem', OrderItem],
    ['Bill', Bill],
    ['Transaction', Transaction],
    ['Setting', Setting],
    ['AuditLog', AuditLog],
  ];

  for (const [label, Model] of collections) {
    const res = await Model.updateMany(missingBranchFilter, { $set: { branchId: defaultBranch._id } });
    if (res.modifiedCount > 0) {
      console.log(`Backfilled branchId on ${res.modifiedCount} ${label} document(s)`);
    }
  }

  const userRes = await User.updateMany(
    { ...missingBranchFilter, role: { $ne: roleMap[ROLES.SUPER_ADMIN] } },
    { $set: { branchId: defaultBranch._id } }
  );
  if (userRes.modifiedCount > 0) {
    console.log(`Backfilled branchId on ${userRes.modifiedCount} User document(s)`);
  }

  // 5. Sync new compound indexes
  await Promise.all([
    Branch.syncIndexes(),
    User.syncIndexes(),
    Table.syncIndexes(),
    Setting.syncIndexes(),
    MenuCategory.syncIndexes(),
    MenuItem.syncIndexes(),
    Order.syncIndexes(),
    OrderItem.syncIndexes(),
    Bill.syncIndexes(),
    Transaction.syncIndexes(),
    AuditLog.syncIndexes(),
  ]);
  console.log('Synced all branch-scoped indexes');
};

migrate()
  .then(() => {
    console.log('✅ Multi-branch migration complete!');
  })
  .catch((err) => {
    console.error('Migration failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
