'use strict';
const mongoose = require('mongoose');

const AUDIT_ACTION_TYPES = [
  'BRANCH_CREATED', 'BRANCH_UPDATED', 'BRANCH_DELETED',
  'USER_LOGIN', 'USER_LOGOUT',
  'ORDER_CREATED', 'ORDER_MODIFIED', 'ORDER_CANCELLED', 'ORDER_SPLIT',
  'BILL_GENERATED', 'PAYMENT_RECORDED', 'BILL_CANCELLED', 'BILL_REFUNDED',
  'MENU_ITEM_CREATED', 'MENU_ITEM_UPDATED', 'MENU_ITEM_DELETED',
  'TABLE_CREATED', 'TABLE_UPDATED', 'TABLE_DELETED',
  'USER_CREATED', 'USER_UPDATED', 'USER_DEACTIVATED', 'USER_PASSWORD_RESET',
];

const auditLogSchema = new mongoose.Schema(
  {
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Actor ID is required'],
    },
    actorRole: { type: String, required: [true, 'Actor role is required'] },
    actionType: {
      type: String,
      enum: AUDIT_ACTION_TYPES,
      required: [true, 'Action type is required'],
    },
    resourceType: { type: String, required: [true, 'Resource type is required'] },
    resourceId: { type: mongoose.Schema.Types.ObjectId, required: [true, 'Resource ID is required'] },
    beforeState: { type: mongoose.Schema.Types.Mixed },
    afterState: { type: mongoose.Schema.Types.Mixed },
    ipAddress: { type: String },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

auditLogSchema.index({ branchId: 1, createdAt: -1 });
auditLogSchema.index({ actorId: 1 });
auditLogSchema.index({ actionType: 1 });
auditLogSchema.index({ resourceType: 1, resourceId: 1 });
auditLogSchema.index({ createdAt: -1 });
// TTL index: auto-delete audit logs after 365 days
auditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 31536000 });

const AuditLog = mongoose.model('AuditLog', auditLogSchema);
module.exports = AuditLog;
