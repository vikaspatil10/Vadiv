'use strict';

const ORDER_STATUSES = ['pending', 'accepted', 'preparing', 'ready', 'served', 'completed', 'cancelled'];

const VALID_TRANSITIONS = Object.freeze({
  pending:   ['accepted', 'cancelled'],
  accepted:  ['preparing', 'cancelled'],
  preparing: ['ready'],
  ready:     ['served'],
  served:    ['completed'],
  completed: [],
  cancelled: [],
});

const ROLES = Object.freeze({
  ADMIN: 'admin',
  WAITER: 'waiter',
  CHEF: 'chef',
  COUNTER_STAFF: 'counter_staff',
});

const PERMISSIONS = Object.freeze({
  // Users
  'users:read':   [ROLES.ADMIN],
  'users:create': [ROLES.ADMIN],
  'users:update': [ROLES.ADMIN],
  'users:delete': [ROLES.ADMIN],
  // Tables
  'tables:read':   [ROLES.ADMIN, ROLES.WAITER, ROLES.CHEF, ROLES.COUNTER_STAFF],
  'tables:create': [ROLES.ADMIN],
  'tables:update': [ROLES.ADMIN],
  'tables:delete': [ROLES.ADMIN],
  // Menu
  'menu:read':   [ROLES.ADMIN, ROLES.WAITER, ROLES.CHEF, ROLES.COUNTER_STAFF],
  'menu:create': [ROLES.ADMIN],
  'menu:update': [ROLES.ADMIN],
  'menu:delete': [ROLES.ADMIN],
  // Orders
  'orders:read':   [ROLES.ADMIN, ROLES.WAITER, ROLES.CHEF, ROLES.COUNTER_STAFF],
  'orders:create': [ROLES.WAITER, ROLES.ADMIN],
  'orders:update': [ROLES.WAITER, ROLES.CHEF, ROLES.ADMIN],
  'orders:delete': [ROLES.WAITER, ROLES.ADMIN],
  // KDS
  'kds:read':   [ROLES.CHEF, ROLES.ADMIN],
  'kds:update': [ROLES.CHEF, ROLES.ADMIN],
  // Billing
  'billing:read':   [ROLES.COUNTER_STAFF, ROLES.ADMIN],
  'billing:create': [ROLES.COUNTER_STAFF, ROLES.ADMIN],
  'billing:update': [ROLES.COUNTER_STAFF, ROLES.ADMIN],
  'billing:refund': [ROLES.ADMIN],
  // Dashboard & Reports
  'dashboard:read': [ROLES.ADMIN],
  'reports:read':   [ROLES.ADMIN],
  // Audit
  'audit:read': [ROLES.ADMIN],
  // Settings
  'settings:read':   [ROLES.ADMIN],
  'settings:update': [ROLES.ADMIN],
});

const AUDIT_ACTIONS = Object.freeze({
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
  VALID_TRANSITIONS,
  ROLES,
  PERMISSIONS,
  AUDIT_ACTIONS,
  TABLE_STATUSES,
  PAYMENT_METHODS,
  FOOD_TYPES,
};
