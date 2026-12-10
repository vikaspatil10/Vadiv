'use strict';
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const config = require('./config/env');

const Role = require('./models/Role');
const User = require('./models/User');
const MenuCategory = require('./models/MenuCategory');
const MenuItem = require('./models/MenuItem');
const Table = require('./models/Table');
const Setting = require('./models/Setting');

const ROLES = [
  {
    name: 'admin',
    permissions: [
      'users:read','users:create','users:update','users:delete',
      'tables:read','tables:create','tables:update','tables:delete',
      'menu:read','menu:create','menu:update','menu:delete',
      'orders:read','orders:create','orders:update','orders:delete',
      'kds:read','kds:update',
      'billing:read','billing:create','billing:update','billing:refund',
      'dashboard:read','reports:read','audit:read',
      'settings:read','settings:update',
    ],
  },
  {
    name: 'waiter',
    permissions: ['tables:read','menu:read','orders:read','orders:create','orders:update','orders:delete'],
  },  {
    name: 'chef',
    permissions: ['menu:read','orders:read','orders:update','kds:read','kds:update'],
  },
  {
    name: 'counter_staff',
    permissions: ['tables:read','menu:read','orders:read','billing:read','billing:create','billing:update'],
  },
];

const CATEGORIES = [
  { name: 'Starters', description: 'Appetizers and starters', displayOrder: 1 },
  { name: 'Main Course', description: 'Main dishes', displayOrder: 2 },
  { name: 'Beverages', description: 'Drinks and beverages', displayOrder: 3 },
];

const SETTINGS = [
  { key: 'maxDiscountPercentage', value: 20, description: 'Maximum discount percentage allowed on bills' },
  { key: 'restaurantName', value: 'The Grand Restaurant', description: 'Restaurant display name' },
  { key: 'currencySymbol', value: '', description: 'Currency symbol' },
  { key: 'gstSlabs', value: [0, 0.05, 0.12, 0.18], description: 'Available GST rate slabs' },
  { key: 'invoiceFooter', value: 'Thank you for dining with us! Visit again.', description: 'Invoice footer text' },
];

const seed = async () => {
  await mongoose.connect(config.db.uri);
  console.log('Connected to MongoDB');

  // ── Roles ──────────────────────────────────────────────────────────────────
  const roleMap = {};
  for (const roleData of ROLES) {
    const role = await Role.findOneAndUpdate(
      { name: roleData.name },
      { $set: roleData },
      { upsert: true, new: true }
    );
    roleMap[roleData.name] = role._id;
    console.log(`Role upserted: ${roleData.name}`);
  }

  // ── Users ──────────────────────────────────────────────────────────────────
  const passwordHash = await bcrypt.hash('Admin@123', 12);
  const waiterHash = await bcrypt.hash('Waiter@123', 12);

  const users = [
    { name: 'Admin User', email: 'admin@restaurant.com', passwordHash, role: roleMap.admin, isActive: true, isDeleted: false, refreshTokens: [], loginAttempts: 0 },
    { name: 'Waiter One', email: 'waiter1@restaurant.com', passwordHash: waiterHash, role: roleMap.waiter, isActive: true, isDeleted: false, refreshTokens: [], loginAttempts: 0 },
    { name: 'Waiter Two', email: 'waiter2@restaurant.com', passwordHash: waiterHash, role: roleMap.waiter, isActive: true, isDeleted: false, refreshTokens: [], loginAttempts: 0 },
    { name: 'Chef Kumar', email: 'chef@restaurant.com', passwordHash: waiterHash, role: roleMap.chef, isActive: true, isDeleted: false, refreshTokens: [], loginAttempts: 0 },
    { name: 'Counter Staff', email: 'counter@restaurant.com', passwordHash: waiterHash, role: roleMap.counter_staff, isActive: true, isDeleted: false, refreshTokens: [], loginAttempts: 0 },
  ];

  for (const u of users) {
    await User.findOneAndUpdate({ email: u.email }, { $set: u }, { upsert: true, new: true });
    console.log(`User upserted: ${u.email}`);
  }

  // ── Menu Categories ────────────────────────────────────────────────────────
  const catMap = {};
  for (const cat of CATEGORIES) {
    const doc = await MenuCategory.findOneAndUpdate(
      { name: cat.name },
      { $set: cat },
      { upsert: true, new: true }
    );
    catMap[cat.name] = doc._id;
    console.log(`Category upserted: ${cat.name}`);
  }

  // ── Menu Items ─────────────────────────────────────────────────────────────
  const menuItems = [
    { name: 'Paneer Tikka', categoryId: catMap['Starters'], price: 280, foodType: 'veg', gstRate: 0.05 },
    { name: 'Chicken Wings', categoryId: catMap['Starters'], price: 320, foodType: 'non-veg', gstRate: 0.05 },
    { name: 'Veg Spring Rolls', categoryId: catMap['Starters'], price: 180, foodType: 'vegan', gstRate: 0.05 },
    { name: 'Butter Chicken', categoryId: catMap['Main Course'], price: 380, foodType: 'non-veg', gstRate: 0.12 },
    { name: 'Dal Makhani', categoryId: catMap['Main Course'], price: 260, foodType: 'veg', gstRate: 0.12 },
    { name: 'Paneer Butter Masala', categoryId: catMap['Main Course'], price: 300, foodType: 'veg', gstRate: 0.12 },
    { name: 'Biryani', categoryId: catMap['Main Course'], price: 350, foodType: 'non-veg', gstRate: 0.12 },
    { name: 'Masala Chai', categoryId: catMap['Beverages'], price: 60, foodType: 'veg', gstRate: 0.05 },
    { name: 'Fresh Lime Soda', categoryId: catMap['Beverages'], price: 80, foodType: 'vegan', gstRate: 0.05 },
    { name: 'Mango Lassi', categoryId: catMap['Beverages'], price: 120, foodType: 'veg', gstRate: 0.05 },
  ];

  for (const item of menuItems) {
    await MenuItem.findOneAndUpdate(
      { name: item.name, categoryId: item.categoryId },
      { $setOnInsert: { ...item, available: true } },
      { upsert: true, new: true }
    );
    console.log(`Menu item upserted: ${item.name}`);
  }

  // ── Tables ─────────────────────────────────────────────────────────────────
  const tables = [
    { tableNumber: 'T1', capacity: 2, section: 'Ground Floor' },
    { tableNumber: 'T2', capacity: 4, section: 'Ground Floor' },
    { tableNumber: 'T3', capacity: 4, section: 'Ground Floor' },
    { tableNumber: 'T4', capacity: 6, section: 'First Floor' },
    { tableNumber: 'T5', capacity: 8, section: 'Terrace' },
  ];

  for (const t of tables) {
    await Table.findOneAndUpdate(
      { tableNumber: t.tableNumber },
      { $set: { ...t, status: 'available' } },
      { upsert: true, new: true }
    );
    console.log(`Table upserted: ${t.tableNumber}`);
  }

  // ── Settings ───────────────────────────────────────────────────────────────
  for (const s of SETTINGS) {
    await Setting.findOneAndUpdate({ key: s.key }, { $set: s }, { upsert: true, new: true });
    console.log(`Setting upserted: ${s.key}`);
  }

  console.log('\n✅ Seed complete!');
  console.log('\nDefault credentials:');
  console.log('  Admin:   admin@restaurant.com / Admin@123');
  console.log('  Waiter:  waiter1@restaurant.com / Waiter@123');
  console.log('  Chef:    chef@restaurant.com / Waiter@123');
  console.log('  Counter: counter@restaurant.com / Waiter@123');

  await mongoose.disconnect();
};

seed().catch(err => {
  console.error('Seed failed:', err);
  process.exit(1);
});
