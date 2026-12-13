'use strict';

const ORDER_STATUSES = ['pending', 'accepted', 'preparing', 'ready', 'served', 'completed', 'cancelled'];

const ORDER_TYPES = Object.freeze({
  DINE_IN: 'dine_in',
  PARCEL: 'parcel',
});

const VALID_TRANSITIONS = Object.freeze({
  pending:   ['completed', 'cancelled'],
  accepted:  ['completed', 'cancelled'],
  preparing: ['completed', 'cancelled'],
  ready:     ['completed', 'cancelled'],
  served:    ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
});

const ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
  WAITER: 'waiter',
  CHEF: 'chef',
  COUNTER_STAFF: 'counter_staff',
});

const PERMISSIONS = Object.freeze({
  // Branches (Super Admin only)
  'branches:read':   [ROLES.SUPER_ADMIN],
  'branches:create': [ROLES.SUPER_ADMIN],
  'branches:update': [ROLES.SUPER_ADMIN],
  'branches:delete': [ROLES.SUPER_ADMIN],
  // Roles
  'roles:read':   [ROLES.SUPER_ADMIN, ROLES.ADMIN],
  // Users
  'users:read':   [ROLES.SUPER_ADMIN, ROLES.ADMIN],
  'users:create': [ROLES.SUPER_ADMIN, ROLES.ADMIN],
  'users:update': [ROLES.SUPER_ADMIN, ROLES.ADMIN],
  'users:delete': [ROLES.SUPER_ADMIN, ROLES.ADMIN],
  // Tables
  'tables:read':   [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.WAITER, ROLES.CHEF, ROLES.COUNTER_STAFF],
  'tables:create': [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.COUNTER_STAFF],
  'tables:update': [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.COUNTER_STAFF],
  'tables:delete': [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.COUNTER_STAFF],
  // Menu
  'menu:read':   [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.WAITER, ROLES.CHEF, ROLES.COUNTER_STAFF],
  'menu:create': [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.COUNTER_STAFF],
  'menu:update': [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.COUNTER_STAFF],
  'menu:delete': [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.COUNTER_STAFF],
  // Orders
  'orders:read':   [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.WAITER, ROLES.CHEF, ROLES.COUNTER_STAFF],
  'orders:create': [ROLES.SUPER_ADMIN, ROLES.WAITER, ROLES.ADMIN, ROLES.COUNTER_STAFF],
  'orders:update': [ROLES.SUPER_ADMIN, ROLES.WAITER, ROLES.ADMIN, ROLES.COUNTER_STAFF],
  'orders:delete': [ROLES.SUPER_ADMIN, ROLES.WAITER, ROLES.ADMIN, ROLES.COUNTER_STAFF],
  // KDS
  'kds:read':   [ROLES.SUPER_ADMIN, ROLES.CHEF, ROLES.ADMIN, ROLES.COUNTER_STAFF],
  'kds:update': [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.COUNTER_STAFF],
  // Billing
  'billing:read':   [ROLES.SUPER_ADMIN, ROLES.COUNTER_STAFF, ROLES.ADMIN],
  'billing:create': [ROLES.SUPER_ADMIN, ROLES.COUNTER_STAFF, ROLES.ADMIN],
  'billing:update': [ROLES.SUPER_ADMIN, ROLES.COUNTER_STAFF, ROLES.ADMIN],
  'billing:refund': [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.COUNTER_STAFF],
  // Dashboard & Reports
  'dashboard:read': [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.COUNTER_STAFF],
  'reports:read':   [ROLES.SUPER_ADMIN, ROLES.ADMIN],
  // Audit
  'audit:read': [ROLES.SUPER_ADMIN, ROLES.ADMIN],
  // Settings
  'settings:read':   [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.WAITER, ROLES.CHEF, ROLES.COUNTER_STAFF],
  'settings:update': [ROLES.SUPER_ADMIN, ROLES.ADMIN],
});

const AUDIT_ACTIONS = Object.freeze({
  BRANCH_CREATED: 'BRANCH_CREATED',
  BRANCH_UPDATED: 'BRANCH_UPDATED',
  BRANCH_DELETED: 'BRANCH_DELETED',
  USER_LOGIN: 'USER_LOGIN',
  USER_LOGOUT: 'USER_LOGOUT',
  USER_CREATED: 'USER_CREATED',
  USER_UPDATED: 'USER_UPDATED',
  USER_DEACTIVATED: 'USER_DEACTIVATED',
  ORDER_CREATED: 'ORDER_CREATED',
  ORDER_MODIFIED: 'ORDER_MODIFIED',
  ORDER_CANCELLED: 'ORDER_CANCELLED',
  ORDER_SPLIT: 'ORDER_SPLIT',
  BILL_GENERATED: 'BILL_GENERATED',
  PAYMENT_RECORDED: 'PAYMENT_RECORDED',
  BILL_CANCELLED: 'BILL_CANCELLED',
  BILL_REFUNDED: 'BILL_REFUNDED',
  MENU_ITEM_CREATED: 'MENU_ITEM_CREATED',
  MENU_ITEM_UPDATED: 'MENU_ITEM_UPDATED',
  MENU_ITEM_DELETED: 'MENU_ITEM_DELETED',
  TABLE_CREATED: 'TABLE_CREATED',
  TABLE_UPDATED: 'TABLE_UPDATED',
  TABLE_DELETED: 'TABLE_DELETED',
});

const TABLE_STATUSES = Object.freeze({
  AVAILABLE: 'available',
  OCCUPIED: 'occupied',
  BILLING: 'billing',
  RESERVED: 'reserved',
});

const PAYMENT_METHODS = Object.freeze({
  CASH: 'cash',
  CARD: 'card',
  UPI: 'upi',
});

const FOOD_TYPES = Object.freeze({
  VEG: 'veg',
  NON_VEG: 'non-veg',
  VEGAN: 'vegan',
});

module.exports = {
  ORDER_STATUSES,
  ORDER_TYPES,
  VALID_TRANSITIONS,
  ROLES,
  PERMISSIONS,
  AUDIT_ACTIONS,
  TABLE_STATUSES,
  PAYMENT_METHODS,
  FOOD_TYPES,
};
