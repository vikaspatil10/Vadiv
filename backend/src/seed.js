'use strict';
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const config = require('../config/env');
const { PERMISSIONS, ROLES } = require('../config/constants');

const Role = require('../models/Role');
const Branch = require('../models/Branch');
const User = require('../models/User');
const MenuCategory = require('../models/MenuCategory');
const MenuItem = require('../models/MenuItem');
const Table = require('../models/Table');
const Setting = require('../models/Setting');

const buildRolePermissions = (roleName) =>
  Object.entries(PERMISSIONS)
    .filter(([, allowedRoles]) => allowedRoles.includes(roleName))
    .map(([perm]) => perm);

const dropLegacyIndex = async (model, indexName) => {
  try {
    const indexes = await model.collection.indexes();
    if (indexes.some((idx) => idx.name === indexName)) {
      await model.collection.dropIndex(indexName);
    }
  } catch {
    // Collection may not exist yet
  }
};

const BRANCHES = [
  {
    name: 'Main Branch',
    code: 'BR1',
    address: '101 MG Road, City Center',
    phone: '+91-9000000001',
    priceDelta: 0,
  },
  {
    name: 'Westside Branch',
    code: 'BR2',
    address: '42 West Avenue, Baner',
    phone: '+91-9000000002',
    priceDelta: 20,
  },
  {
    name: 'Highway Branch',
    code: 'BR3',
    address: 'NH-48 Food Plaza, Express Highway',
    phone: '+91-9000000003',
    priceDelta: -10,
  },
];

const CATEGORIES = [
  { name: 'Starters', description: 'Appetizers and starters', displayOrder: 1 },
  { name: 'Main Course', description: 'Main dishes', displayOrder: 2 },
  { name: 'Beverages', description: 'Drinks and beverages', displayOrder: 3 },
];

const BASE_MENU_ITEMS = [
  { name: 'Paneer Tikka', category: 'Starters', price: 280, foodType: 'veg', gstRate: 0.05 },
  { name: 'Chicken Wings', category: 'Starters', price: 320, foodType: 'non-veg', gstRate: 0.05 },
  { name: 'Veg Spring Rolls', category: 'Starters', price: 180, foodType: 'vegan', gstRate: 0.05 },
  { name: 'Butter Chicken', category: 'Main Course', price: 380, foodType: 'non-veg', gstRate: 0.12 },
  { name: 'Dal Makhani', category: 'Main Course', price: 260, foodType: 'veg', gstRate: 0.12 },
  { name: 'Paneer Butter Masala', category: 'Main Course', price: 300, foodType: 'veg', gstRate: 0.12 },
  { name: 'Biryani', category: 'Main Course', price: 350, foodType: 'non-veg', gstRate: 0.12 },
  { name: 'Masala Chai', category: 'Beverages', price: 60, foodType: 'veg', gstRate: 0.05 },
  { name: 'Fresh Lime Soda', category: 'Beverages', price: 80, foodType: 'vegan', gstRate: 0.05 },
  { name: 'Mango Lassi', category: 'Beverages', price: 120, foodType: 'veg', gstRate: 0.05 },
];

const seed = async () => {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PRODUCTION_SEED !== 'true') {
    throw new Error('Refusing to run seed script in production. Set ALLOW_PRODUCTION_SEED=true only if intentional.');
  }

  await mongoose.connect(config.db.uri);
  console.log('Connected to MongoDB');

  await dropLegacyIndex(Table, 'tableNumber_1');
  await dropLegacyIndex(Setting, 'key_1');

  // ── Roles ──────────────────────────────────────────────────────────────────
  const roleMap = {};
  for (const roleName of Object.values(ROLES)) {
    const permissions = buildRolePermissions(roleName);
    const role = await Role.findOneAndUpdate(
      { name: roleName },
      { $set: { name: roleName, permissions } },
      { upsert: true, new: true }
    );
    roleMap[roleName] = role._id;
    console.log(`Role upserted: ${roleName}`);
  }

  // ── Super Admin ────────────────────────────────────────────────────────────
  const superAdminHash = await bcrypt.hash('SuperAdmin@123', 12);
  await User.findOneAndUpdate(
    { email: 'superadmin@hotel.com' },
    {
      $set: {
        name: 'Super Admin',
        email: 'superadmin@hotel.com',
        passwordHash: superAdminHash,
        role: roleMap[ROLES.SUPER_ADMIN],
        branchId: null,
        isActive: true,
        isDeleted: false,
        refreshTokens: [],
        loginAttempts: 0,
      },
    },
    { upsert: true, new: true }
  );
  console.log('User upserted: superadmin@hotel.com');

  const adminHash = await bcrypt.hash('Admin@123', 12);
  const staffHash = await bcrypt.hash('Waiter@123', 12);

  // ── Branches & Branch-Scoped Data ──────────────────────────────────────────
  const seededLogins = [];

  for (const b of BRANCHES) {
    const branch = await Branch.findOneAndUpdate(
      { code: b.code },
      {
        $set: {
          name: b.name,
          code: b.code,
          address: b.address,
          phone: b.phone,
          isActive: true,
          isDeleted: false,
        },
      },
      { upsert: true, new: true }
    );
    console.log(`\nBranch upserted: ${branch.name} (${branch.code})`);

    const slug = b.code.toLowerCase();
    const branchUsers = [
      { name: `${b.name} Admin`, email: `admin.${slug}@hotel.com`, passwordHash: adminHash, role: roleMap[ROLES.ADMIN] },
      { name: `${b.name} Waiter`, email: `waiter1.${slug}@hotel.com`, passwordHash: staffHash, role: roleMap[ROLES.WAITER] },
      { name: `${b.name} Chef`, email: `chef.${slug}@hotel.com`, passwordHash: staffHash, role: roleMap[ROLES.CHEF] },
      { name: `${b.name} Counter`, email: `counter.${slug}@hotel.com`, passwordHash: staffHash, role: roleMap[ROLES.COUNTER_STAFF] },
    ];

    for (const u of branchUsers) {
      await User.findOneAndUpdate(
        { email: u.email },
        {
          $set: {
            ...u,
            branchId: branch._id,
            isActive: true,
            isDeleted: false,
            refreshTokens: [],
            loginAttempts: 0,
          },
        },
        { upsert: true, new: true }
      );
      seededLogins.push({ branch: b.code, email: u.email, password: u.role === roleMap[ROLES.ADMIN] ? 'Admin@123' : 'Waiter@123' });
    }

    // Categories
    const catMap = {};
    for (const cat of CATEGORIES) {
      const doc = await MenuCategory.findOneAndUpdate(
        { branchId: branch._id, name: cat.name },
        { $set: { ...cat, branchId: branch._id, isActive: true, isDeleted: false } },
        { upsert: true, new: true }
      );
      catMap[cat.name] = doc._id;
    }

    // Menu Items (each branch has independent pricing)
    for (const item of BASE_MENU_ITEMS) {
      const price = Math.max(20, item.price + b.priceDelta);
      await MenuItem.findOneAndUpdate(
        { branchId: branch._id, name: item.name, categoryId: catMap[item.category] },
        {
          $setOnInsert: {
            branchId: branch._id,
            name: item.name,
            categoryId: catMap[item.category],
            price,
            foodType: item.foodType,
            gstRate: item.gstRate,
            available: true,
            isDeleted: false,
          },
        },
        { upsert: true, new: true }
      );
    }

    // Tables (T1..T5 per branch)
    const tables = [
      { tableNumber: 'T1', capacity: 2, section: 'Ground Floor' },
      { tableNumber: 'T2', capacity: 4, section: 'Ground Floor' },
      { tableNumber: 'T3', capacity: 4, section: 'Ground Floor' },
      { tableNumber: 'T4', capacity: 6, section: 'First Floor' },
      { tableNumber: 'T5', capacity: 8, section: 'Terrace' },
    ];
    for (const t of tables) {
      await Table.findOneAndUpdate(
        { branchId: branch._id, tableNumber: t.tableNumber },
        { $setOnInsert: { ...t, branchId: branch._id, status: 'available', isDeleted: false } },
        { upsert: true, new: true }
      );
    }

    // Settings
    const settings = [
      { key: 'restaurantName', value: b.name, description: 'Restaurant / Branch display name' },
      { key: 'currencySymbol', value: '₹', description: 'Currency symbol' },
      { key: 'maxDiscountPercentage', value: 20, description: 'Maximum discount percentage allowed on bills' },
      { key: 'gstSlabs', value: [0, 0.05, 0.12, 0.18], description: 'Available GST rate slabs' },
      { key: 'invoiceFooter', value: `Thank you for dining at ${b.name}! Visit again.`, description: 'Invoice footer text' },
    ];
    for (const s of settings) {
      await Setting.findOneAndUpdate(
        { branchId: branch._id, key: s.key },
        { $set: { ...s, branchId: branch._id } },
        { upsert: true, new: true }
      );
    }
  }

  console.log('\n✅ Multi-branch seed complete!');
  console.log('\nSuper Admin:');
  console.log('  superadmin@hotel.com / SuperAdmin@123');
  console.log('\nBranch Logins:');
  for (const l of seededLogins) {
    console.log(`  [${l.branch}] ${l.email} / ${l.password}`);
  }

  await mongoose.disconnect();
};

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
