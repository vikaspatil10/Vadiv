'use strict';
const path = require('path');
const multer = require('multer');
const menuItemRepo = require('../repositories/menuItem.repository');
const { getIO } = require('../sockets/io');
const { NotFoundError, ValidationError } = require('../utils/errors');
const { parsePagination } = require('../utils/pagination');
const config = require('../config/env');

// ─── Multer setup ─────────────────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, config.upload.dir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `menu-${Date.now()}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('image/')) cb(null, true);
  else cb(new ValidationError('Only image files are allowed'), false);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: config.upload.maxFileSize },
});

/** Multer middleware for single image upload */
const uploadMiddleware = upload.single('image');

// ─── Service methods ──────────────────────────────────────────────────────────

const createItem = async (data, createdBy) => {
  const item = await menuItemRepo.create({ ...data, createdBy });
  return menuItemRepo.findById(item._id.toString());
};

const listItems = async (query) => {
  const { page, pageSize, skip } = parsePagination(query);
  const { categoryId, foodType, search } = query;

  let available;
  if (query.available !== undefined && query.available !== '') {
    available = query.available === true || query.available === 'true';
  }

  const { items, total } = await menuItemRepo.findAll({ categoryId, foodType, available, search, skip, pageSize });
  return { items, page, pageSize, total };
};

const getItemById = async (id) => {
  const item = await menuItemRepo.findById(id);
  if (!item) throw new NotFoundError('Menu item');
  return item;
};

const updateItem = async (id, updates, updatedBy) => {
  const item = await menuItemRepo.findById(id);
  if (!item) throw new NotFoundError('Menu item');
  await menuItemRepo.updateById(id, { $set: { ...updates, updatedBy } });
  return menuItemRepo.findById(id);
};

/**
 * Toggle availability and emit Socket.IO event (Req 6.3).
 */
const toggleAvailability = async (id, updatedBy) => {
  const item = await menuItemRepo.findById(id);
  if (!item) throw new NotFoundError('Menu item');

  const newAvailable = !item.available;
  const updated = await menuItemRepo.toggleAvailability(id, newAvailable);

  // Emit within 5s (Req 6.3)
  const io = getIO();
  if (io) {
    io.emit('menu:item_availability_changed', {
      itemId: id,
      available: newAvailable,
    });
  }

  // Also update updatedBy
  await menuItemRepo.updateById(id, { $set: { updatedBy } });

  return updated;
};

const softDeleteItem = async (id, deletedBy) => {
  const item = await menuItemRepo.findById(id);
  if (!item) throw new NotFoundError('Menu item');
  return menuItemRepo.softDelete(id, deletedBy);
};

/**
 * Handle image upload and return public URL.
 * @param {Express.Multer.File} file
 * @returns {{ imageUrl: string }}
 */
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
