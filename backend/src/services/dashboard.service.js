'use strict';
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Bill = require('../models/Bill');
const { getRedisClient } = require('../config/redis');

const SUMMARY_TTL = 15; // seconds
const memorySummaryCache = new Map();

const invalidateSummaryCache = (branchId) => {
  if (!branchId) return;
  const key = `dashboard:summary:${branchId}`;
  memorySummaryCache.delete(key);
  try {
    getRedisClient().del(key).catch(() => null);
  } catch { /* ignore */ }
};

const toObjectId = (id) => new mongoose.Types.ObjectId(id);

const todayRange = () => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return { start, end };
};

const getSummary = async (branchId) => {
  const cacheKey = `dashboard:summary:${branchId}`;
  const mem = memorySummaryCache.get(cacheKey);
  if (mem && Date.now() < mem.expiresAt) return mem.data;

  const redis = getRedisClient();
  const cached = await redis.get(cacheKey).catch(() => null);
  if (cached) {
    const parsed = JSON.parse(cached);
    memorySummaryCache.set(cacheKey, { data: parsed, expiresAt: Date.now() + SUMMARY_TTL * 1000 });
    return parsed;
  }

  const branchOid = toObjectId(branchId);
  const { start, end } = todayRange();

  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - 6);
  weekStart.setHours(0, 0, 0, 0);

  const [
    totalSalesResult,
    totalOrders,
    pendingCount,
    preparingCount,
    topItems,
    weeklyRevenueResult,
  ] = await Promise.all([
    Bill.aggregate([
      { $match: { branchId: branchOid, status: 'paid', createdAt: { $gte: start, $lte: end } } },
      { $group: { _id: null, total: { $sum: '$grandTotal' } } },
    ]),
    Order.countDocuments({ branchId: branchOid, createdAt: { $gte: start, $lte: end }, status: { $ne: 'cancelled' } }),
    Order.countDocuments({ branchId: branchOid, status: 'pending' }),
    Order.countDocuments({ branchId: branchOid, status: 'preparing' }),
    Order.aggregate([
      { $match: { branchId: branchOid, createdAt: { $gte: start, $lte: end }, status: { $ne: 'cancelled' } } },
      { $unwind: '$items' },
      { $lookup: { from: 'orderitems', localField: 'items', foreignField: '_id', as: 'item' } },
      { $unwind: '$item' },
      { $group: { _id: '$item.menuItemId', name: { $first: '$item.menuItemSnapshot.name' }, totalQty: { $sum: '$item.quantity' } } },
      { $sort: { totalQty: -1 } },
      { $limit: 5 },
    ]),
    Bill.aggregate([
      { $match: { branchId: branchOid, status: 'paid', createdAt: { $gte: weekStart } } },
      { $group: { _id: null, total: { $sum: '$grandTotal' } } },
    ]),
  ]);

  const result = {
    totalSales: totalSalesResult[0]?.total ?? 0,
    totalOrders,
    pendingCount,
    preparingCount,
    topItems,
    weeklyRevenue: weeklyRevenueResult[0]?.total ?? 0,
  };

  if (memorySummaryCache.size > 200) memorySummaryCache.clear();
  memorySummaryCache.set(cacheKey, { data: result, expiresAt: Date.now() + SUMMARY_TTL * 1000 });
  await redis.setex(cacheKey, SUMMARY_TTL, JSON.stringify(result)).catch(() => null);
  return result;
};

const getRevenueTrend = async (branchId) => {
  const branchOid = toObjectId(branchId);
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29);
  thirtyDaysAgo.setHours(0, 0, 0, 0);

  return Bill.aggregate([
    { $match: { branchId: branchOid, status: 'paid', createdAt: { $gte: thirtyDaysAgo } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
        revenue: { $sum: '$grandTotal' },
        orders: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
    { $project: { date: '$_id', revenue: 1, orders: 1, _id: 0 } },
  ]);
};

const getWaiterPerformance = async (branchId) => {
  const branchOid = toObjectId(branchId);
  const { start, end } = todayRange();

  return Order.aggregate([
    { $match: { branchId: branchOid, status: 'completed', servedAt: { $gte: start, $lte: end } } },
    {
      $lookup: {
        from: 'bills',
        localField: '_id',
        foreignField: 'orderId',
        as: 'bill',
      },
    },
    { $unwind: { path: '$bill', preserveNullAndEmpty: true } },
    {
      $group: {
        _id: '$waiterId',
        ordersServed: { $sum: 1 },
        totalRevenue: { $sum: { $ifNull: ['$bill.grandTotal', 0] } },
        totalTimeMs: {
          $sum: {
            $subtract: [
              { $ifNull: ['$servedAt', new Date()] },
              '$createdAt',
            ],
          },
        },
      },
    },
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'waiter',
      },
    },
    { $unwind: '$waiter' },
    {
      $project: {
        waiterId: '$_id',
        waiterName: '$waiter.name',
        ordersServed: 1,
        avgOrderValue: { $cond: [{ $gt: ['$ordersServed', 0] }, { $divide: ['$totalRevenue', '$ordersServed'] }, 0] },
        avgTimeToServedMs: { $cond: [{ $gt: ['$ordersServed', 0] }, { $divide: ['$totalTimeMs', '$ordersServed'] }, 0] },
        _id: 0,
      },
    },
  ]);
};

const getKitchenEfficiency = async (branchId) => {
  const branchOid = toObjectId(branchId);
  const { start, end } = todayRange();

  return Order.aggregate([
    { $match: { branchId: branchOid, status: { $in: ['ready', 'served', 'completed'] }, updatedAt: { $gte: start, $lte: end } } },
    {
      $group: {
        _id: '$waiterId',
        count: { $sum: 1 },
      },
    },
    {
      $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' },
    },
    { $unwind: '$user' },
    {
      $project: {
        userId: '$_id',
        userName: '$user.name',
        ordersProcessed: '$count',
        _id: 0,
      },
    },
  ]);
};

module.exports = { getSummary, getRevenueTrend, getWaiterPerformance, getKitchenEfficiency, invalidateSummaryCache };
