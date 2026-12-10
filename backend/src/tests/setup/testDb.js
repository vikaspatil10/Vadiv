'use strict';
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Role = require('../../models/Role');
const User = require('../../models/User');

const ROLES = [
  { name: 'admin', permissions: ['users:read','users:create','users:update','users:delete','tables:read','tables:create','tables:update','tables:delete','menu:read','menu:create','menu:update','menu:delete','orders:read','orders:create','orders:update','orders:delete','kds:read','kds:update','billing:read','billing:create','billing:update','billing:refund','dashboard:read','reports:read','audit:read','settings:read','settings:update'] },
  { name: 'waiter', permissions: ['tables:read','menu:read','orders:read','orders:create','orders:update','orders:delete'] },
  { name: 'chef', permissions: ['menu:read','orders:read','orders:update','kds:read','kds:update'] },
  { name: 'counter_staff', permissions: ['tables:read','menu:read','orders:read','billing:read','billing:create','billing:update'] },
];

let connected = false;

const connect = async () => {
  if (!connected) {
    await mongoose.connect(process.env.DB_URI);
    connected = true;
  }
};

const disconnect = async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  connected = false;
};

const seedRolesAndUsers = async () => {
  await Role.deleteMany({});
  await User.deleteMany({});

  const roleDocs = await Role.insertMany(ROLES);
  const roleMap = Object.fromEntries(roleDocs.map(r => [r.name, r._id]));

  const passwordHash = await bcrypt.hash('Password123!', 12);
  const users = await User.insertMany([
    { name: 'Admin User', email: 'admin@test.com', passwordHash, role: roleMap.admin, isActive: true },
    { name: 'Waiter User', email: 'waiter@test.com', passwordHash, role: roleMap.waiter, isActive: true },
    { name: 'Chef User', email: 'chef@test.com', passwordHash, role: roleMap.chef, isActive: true },
    { name: 'Counter User', email: 'counter@test.com', passwordHash, role: roleMap.counter_staff, isActive: true },
  ]);

  return { roleMap, users };
};

module.exports = { connect, disconnect, seedRolesAndUsers };
