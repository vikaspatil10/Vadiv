'use strict';
const crypto = require('crypto');
const multer = require('multer');
const menuItemRepo = require('../repositories/menuItem.repository');
const menuCategoryRepo = require('../repositories/menuCategory.repository');
const { emitToBranch } = require('../sockets/io');
const { NotFoundError, ValidationError } = require('../utils/errors');
const { parsePagination } = require('../utils/pagination');
const config = require('../config/env');

const ALLOWED_IMAGE_MIME_TYPES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, config.upload.dir),
  filename: (_req, file, cb) => {
    const ext = ALLOWED_IMAGE_MIME_TYPES[file.mimetype];
    if (!ext) return cb(new ValidationError('Only JPEG, PNG, and WebP images are allowed'));
    cb(null, `menu-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const fileFilter = (_req, file, cb) => {
  if (Object.prototype.hasOwnProperty.call(ALLOWED_IMAGE_MIME_TYPES, file.mimetype)) {
    cb(null, true);
  } else {
    cb(new ValidationError('Only JPEG, PNG, and WebP images are allowed'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: config.upload.maxFileSize },
});

const uploadMiddleware = upload.single('image');

const createItem = async (data, createdBy, branchId) => {
  const category = await menuCategoryRepo.findById(data.categoryId, branchId);
  if (!category) {
    throw new ValidationError('Selected category does not belong to this branch', [
      { field: 'categoryId', message: 'Invalid category for this branch', code: 'INVALID_CATEGORY' },
    ]);
  }
  const cleanData = { ...data };
  if (!cleanData.description) delete cleanData.description;
  if (!cleanData.imageUrl) delete cleanData.imageUrl;
  const item = await menuItemRepo.create({ ...cleanData, branchId, createdBy });
  return menuItemRepo.findById(item._id.toString(), branchId);
};

const listItems = async (query, branchId) => {
  const { page, pageSize, skip } = parsePagination(query);
  const { categoryId, foodType, search } = query;

  let available;
  if (query.available !== undefined && query.available !== '') {
    available = query.available === true || query.available === 'true';
  }

  const { items, total } = await menuItemRepo.findAll({
    branchId,
    categoryId,
    foodType,
    available,
    search,
    skip,
    pageSize,
  });
  return { items, page, pageSize, total };
};

const getItemById = async (id, branchId) => {
  const item = await menuItemRepo.findById(id, branchId);
  if (!item) throw new NotFoundError('Menu item');
  return item;
};

const updateItem = async (id, updates, updatedBy, branchId) => {
  const item = await menuItemRepo.findById(id, branchId);
  if (!item) throw new NotFoundError('Menu item');
  if (updates.categoryId) {
    const category = await menuCategoryRepo.findById(updates.categoryId, branchId);
    if (!category) {
      throw new ValidationError('Selected category does not belong to this branch', [
        { field: 'categoryId', message: 'Invalid category for this branch', code: 'INVALID_CATEGORY' },
      ]);
    }
  }
  const cleanSet = { ...updates, updatedBy };
  const unset = {};
  for (const field of ['description', 'imageUrl']) {
    if (cleanSet[field] === '') {
      delete cleanSet[field];
      unset[field] = '';
    }
  }
  const updateOp = Object.keys(unset).length ? { $set: cleanSet, $unset: unset } : { $set: cleanSet };
  await menuItemRepo.updateById(id, updateOp, branchId);
  return menuItemRepo.findById(id, branchId);
};

const toggleAvailability = async (id, updatedBy, branchId) => {
  const item = await menuItemRepo.findById(id, branchId);
  if (!item) throw new NotFoundError('Menu item');

  const newAvailable = !item.available;
  const updated = await menuItemRepo.toggleAvailability(id, newAvailable, branchId);

  emitToBranch(branchId, 'menu:item_availability_changed', {
    itemId: id,
    available: newAvailable,
  });

  await menuItemRepo.updateById(id, { $set: { updatedBy } }, branchId);

  return updated;
};

const softDeleteItem = async (id, deletedBy, branchId) => {
  const item = await menuItemRepo.findById(id, branchId);
  if (!item) throw new NotFoundError('Menu item');
  return menuItemRepo.softDelete(id, deletedBy, branchId);
};

const uploadImage = (file) => {
  if (!file) throw new ValidationError('No image file provided');
  const imageUrl = `/uploads/${file.filename}`;
  return { imageUrl };
};

module.exports = {
  createItem,
  listItems,
  getItemById,
  updateItem,
  toggleAvailability,
  softDeleteItem,
  uploadImage,
  uploadMiddleware,
};
