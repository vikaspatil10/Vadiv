'use strict';
const mongoose = require('mongoose');

const roleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Role name is required'],
      unique: true,
      trim: true,
      lowercase: true,
      enum: ['super_admin', 'admin', 'waiter', 'chef', 'counter_staff'],
    },
    permissions: [{ type: String, trim: true }],
  },
  { timestamps: true, versionKey: false }
);

roleSchema.index({ name: 1 }, { unique: true });

const Role = mongoose.model('Role', roleSchema);
module.exports = Role;
