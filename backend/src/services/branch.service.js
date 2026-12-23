'use strict';
const bcrypt = require('bcryptjs');
const branchRepo = require('../repositories/branch.repository');
const settingRepo = require('../repositories/setting.repository');
const menuCategoryRepo = require('../repositories/menuCategory.repository');
const userRepo = require('../repositories/user.repository');
const Role = require('../models/Role');
const authenticate = require('../middlewares/authenticate');
const { invalidateSocketBranch } = require('../sockets/auth.socket');
const { disconnectBranchSockets } = require('../sockets/io');
const auditLog = require('./auditLog.service');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/errors');

const DEFAULT_BRANCH_SETTINGS = (branchName, branchPhone = '', branchGst = '') => [
  { key: 'restaurantName', value: branchName, description: 'Restaurant / Branch display name' },
  { key: 'currencySymbol', value: '₹', description: 'Currency symbol' },
  { key: 'maxDiscountPercentage', value: 20, description: 'Maximum discount percentage allowed on bills' },
  { key: 'gstSlabs', value: [0, 0.05, 0.12, 0.18], description: 'Available GST rate slabs' },
  { key: 'invoiceFooter', value: 'Thank you for dining with us! Visit again.', description: 'Invoice footer text' },
  { key: 'phoneNumber', value: branchPhone || '', description: 'Branch mobile/phone number printed on bills' },
  { key: 'gstNumber', value: branchGst || '', description: 'Branch GST number printed on bills' },
  { key: 'foodLicenseNumber', value: '', description: 'Branch FSSAI / Food License number printed on bills' },
];

const DEFAULT_BRANCH_CATEGORIES = [
  { name: 'Starters', description: 'Appetizers and starters', displayOrder: 1 },
  { name: 'Main Course', description: 'Main dishes', displayOrder: 2 },
  { name: 'Beverages', description: 'Drinks and beverages', displayOrder: 3 },
  { name: 'Desserts', description: 'Sweets and desserts', displayOrder: 4 },
];

const listBranches = async (query = {}) => {
  let isActive;
  if (query.isActive !== undefined && query.isActive !== '') {
    isActive = query.isActive === true || query.isActive === 'true';
  }
  return branchRepo.findAll({ isActive });
};

const getBranchById = async (id) => {
  const branch = await branchRepo.findById(id);
  if (!branch) throw new NotFoundError('Branch');
  return branch;
};

const createBranch = async (data, createdBy) => {
  const {
    name,
    code,
    address,
    phone,
    gstNumber,
    isActive = true,
    adminName,
    adminEmail,
    adminPassword,
  } = data;

  const normalizedCode = String(code).toUpperCase().trim();
  const existing = await branchRepo.findByCode(normalizedCode);
  if (existing) {
    throw new ConflictError(`Branch code '${normalizedCode}' already exists`);
  }

  // Validate optional initial branch admin fields before creating branch
  const wantsAdmin = Boolean(adminEmail || adminPassword || adminName);
  if (wantsAdmin && (!adminEmail || !adminPassword)) {
    throw new ValidationError('Both admin email and password are required when creating an initial branch admin', [
      { field: 'adminEmail', message: 'Admin email and password are required together', code: 'ADMIN_INCOMPLETE' },
    ]);
  }
  if (adminEmail) {
    const dupUser = await userRepo.findByEmail(adminEmail);
    if (dupUser) {
      throw new ConflictError(`A user with email '${adminEmail}' already exists`);
    }
  }

  const branch = await branchRepo.create({
    name,
    code: normalizedCode,
    address: address || undefined,
    phone: phone || undefined,
    gstNumber: gstNumber || undefined,
    isActive,
    createdBy,
  });

  // Seed default branch settings and starter menu categories
  await Promise.all([
    ...DEFAULT_BRANCH_SETTINGS(name, phone, gstNumber).map((s) =>
      settingRepo.upsert(branch._id, s.key, s.value, createdBy, s.description)
    ),
    ...DEFAULT_BRANCH_CATEGORIES.map((c) =>
      menuCategoryRepo.create({
        branchId: branch._id,
        name: c.name,
        description: c.description,
        displayOrder: c.displayOrder,
        isActive: true,
        createdBy,
      })
    ),
  ]);

  // Create optional initial Branch Admin
  let initialAdmin = null;
  if (adminEmail && adminPassword) {
    const adminRole = await Role.findOne({ name: 'admin' }).lean();
    if (!adminRole) throw new NotFoundError('Admin role');
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    initialAdmin = await userRepo.create({
      name: adminName || `${name} Admin`,
      email: adminEmail,
      passwordHash,
      role: adminRole._id,
      branchId: branch._id,
      createdBy,
    });
  }

  auditLog.log({
    branchId: branch._id,
    actorId: createdBy,
    actorRole: 'super_admin',
    actionType: 'BRANCH_CREATED',
    resourceType: 'branch',
    resourceId: branch._id,
    afterState: { name: branch.name, code: branch.code },
  });

  const created = await branchRepo.findById(branch._id.toString());
  return initialAdmin ? { ...created, initialAdminEmail: initialAdmin.email } : created;
};

const updateBranch = async (id, updates, updatedBy) => {
  const branch = await branchRepo.findById(id);
  if (!branch) throw new NotFoundError('Branch');

  if (updates.code) {
    const normalizedCode = String(updates.code).toUpperCase().trim();
    if (normalizedCode !== branch.code) {
      const existing = await branchRepo.findByCode(normalizedCode);
      if (existing) throw new ConflictError(`Branch code '${normalizedCode}' already exists`);
    }
    updates.code = normalizedCode;
  }

  const cleanSet = { ...updates, updatedBy };
  const unset = {};
  for (const field of ['address', 'phone', 'gstNumber']) {
    if (cleanSet[field] === '') {
      delete cleanSet[field];
      unset[field] = '';
    }
  }
  const updateOp = Object.keys(unset).length ? { $set: cleanSet, $unset: unset } : { $set: cleanSet };
  await branchRepo.updateById(id, updateOp);
  authenticate.invalidateAuthBranch(id);
  invalidateSocketBranch(id);
  if (updates.isActive === false) {
    disconnectBranchSockets(id);
  }

  auditLog.log({
    branchId: id,
    actorId: updatedBy,
    actorRole: 'super_admin',
    actionType: 'BRANCH_UPDATED',
    resourceType: 'branch',
    resourceId: id,
    beforeState: { name: branch.name, code: branch.code, isActive: branch.isActive },
    afterState: updates,
  });

  return branchRepo.findById(id);
};

const softDeleteBranch = async (id, deletedBy) => {
  const branch = await branchRepo.findById(id);
  if (!branch) throw new NotFoundError('Branch');

  const deleted = await branchRepo.softDelete(id, deletedBy);
  authenticate.invalidateAuthBranch(id);
  invalidateSocketBranch(id);
  disconnectBranchSockets(id);
  auditLog.log({
    branchId: id,
    actorId: deletedBy,
    actorRole: 'super_admin',
    actionType: 'BRANCH_DELETED',
    resourceType: 'branch',
    resourceId: id,
  });
  return deleted;
};

module.exports = {
  listBranches,
  getBranchById,
  createBranch,
  updateBranch,
  softDeleteBranch,
};
