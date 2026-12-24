'use strict';
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Bill = require('../models/Bill');
const Transaction = require('../models/Transaction');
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
  const istDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  return {
    start: new Date(`${istDay}T00:00:00.000+05:30`),
    end: new Date(`${istDay}T23:59:59.999+05:30`),
  };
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
    cancelledCount,
    pendingCount,
    preparingCount,
    topItems,
    weeklyRevenueResult,
    paymentBreakdownResult,
    avgTableOccupancyResult,
  ] = await Promise.all([
    Bill.aggregate([
      { $match: { branchId: branchOid, status: 'paid', createdAt: { $gte: start, $lte: end } } },
      {
        $group: {
          _id: null,
          total: { $sum: '$grandTotal' },
          billCount: { $sum: 1 },
          totalGst: { $sum: { $ifNull: ['$totalGst', 0] } },
          totalDiscount: { $sum: { $ifNull: ['$discountAmount', 0] } },
          dineInOrders: {
            $sum: { $cond: [{ $ne: ['$orderType', 'parcel'] }, 1, 0] },
          },
          dineInSales: {
            $sum: { $cond: [{ $ne: ['$orderType', 'parcel'] }, '$grandTotal', 0] },
          },
          parcelOrders: {
            $sum: { $cond: [{ $eq: ['$orderType', 'parcel'] }, 1, 0] },
          },
          parcelSales: {
            $sum: { $cond: [{ $eq: ['$orderType', 'parcel'] }, '$grandTotal', 0] },
          },
        },
      },
    ]),
    Order.countDocuments({ branchId: branchOid, createdAt: { $gte: start, $lte: end }, status: { $ne: 'cancelled' } }),
    Order.countDocuments({ branchId: branchOid, createdAt: { $gte: start, $lte: end }, status: 'cancelled' }),
    Order.countDocuments({ branchId: branchOid, status: 'pending' }),
    Order.countDocuments({ branchId: branchOid, status: 'preparing' }),
    Order.aggregate([
      { $match: { branchId: branchOid, createdAt: { $gte: start, $lte: end }, status: { $ne: 'cancelled' } } },
      { $unwind: '$items' },
      { $match: { 'items.status': { $ne: 'cancelled' } } },
      {
        $group: {
          _id: '$items.menuItemId',
          name: { $first: '$items.menuItemSnapshot.name' },
          totalQty: { $sum: '$items.quantity' },
          totalRevenue: {
            $sum: {
              $multiply: [
                { $ifNull: ['$items.menuItemSnapshot.price', 0] },
                { $ifNull: ['$items.quantity', 0] },
              ],
            },
          },
        },
      },
      { $sort: { totalQty: -1 } },
      { $limit: 8 },
    ]),
    Bill.aggregate([
      { $match: { branchId: branchOid, status: 'paid', createdAt: { $gte: weekStart } } },
      { $group: { _id: null, total: { $sum: '$grandTotal' } } },
    ]),
    Transaction.aggregate([
      { $match: { branchId: branchOid, createdAt: { $gte: start, $lte: end } } },
      { $group: { _id: '$method', total: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $project: { method: '$_id', total: 1, count: 1, _id: 0 } },
    ]),
    Order.aggregate([
      {
        $match: {
          branchId: branchOid,
          status: 'completed',
          orderType: { $ne: 'parcel' },
          completedAt: { $gte: start, $lte: end },
        },
      },
      {
        $project: {
          durationMs: {
            $ifNull: [
              '$occupiedDurationMs',
              {
                $max: [
                  0,
                  { $subtract: ['$completedAt', '$createdAt'] },
                ],
              },
            ],
          },
        },
      },
      {
        $group: {
          _id: null,
          avgDurationMs: { $avg: '$durationMs' },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const salesAgg = totalSalesResult[0] || {};
  const totalSales = salesAgg.total ?? 0;
  const paidBills = salesAgg.billCount ?? 0;

  const avgTableOccupancyMs = Math.round(avgTableOccupancyResult[0]?.avgDurationMs ?? 0);
  const completedDineInCount = avgTableOccupancyResult[0]?.count ?? 0;

  const result = {
    totalSales,
    totalOrders,
    paidBills,
    avgOrderValue: paidBills > 0 ? totalSales / paidBills : 0,
    cancelledCount,
    pendingCount,
    preparingCount,
    totalGst: salesAgg.totalGst ?? 0,
    totalDiscount: salesAgg.totalDiscount ?? 0,
    dineInOrders: salesAgg.dineInOrders ?? 0,
    dineInSales: salesAgg.dineInSales ?? 0,
    parcelOrders: salesAgg.parcelOrders ?? 0,
    parcelSales: salesAgg.parcelSales ?? 0,
    avgTableOccupancyMs,
    completedDineInCount,
    topItems,
    weeklyRevenue: weeklyRevenueResult[0]?.total ?? 0,
    paymentBreakdown: paymentBreakdownResult,
  };

  if (memorySummaryCache.size > 200) memorySummaryCache.clear();
  memorySummaryCache.set(cacheKey, { data: result, expiresAt: Date.now() + SUMMARY_TTL * 1000 });
  await redis.setex(cacheKey, SUMMARY_TTL, JSON.stringify(result)).catch(() => null);
  return result;
};

const getRevenueTrend = async (branchId, from = null, to = null) => {
  const branchOid = toObjectId(branchId);
  const createdAt = {};
  if (from) {
    const start = new Date(`${String(from).slice(0, 10)}T00:00:00+05:30`);
    if (!Number.isNaN(start.getTime())) createdAt.$gte = start;
  }
  if (to) {
    const end = new Date(`${String(to).slice(0, 10)}T23:59:59.999+05:30`);
    if (!Number.isNaN(end.getTime())) createdAt.$lte = end;
  }
  if (!createdAt.$gte) {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29);
    thirtyDaysAgo.setHours(0, 0, 0, 0);
    createdAt.$gte = thirtyDaysAgo;
  }

  return Bill.aggregate([
    { $match: { branchId: branchOid, status: 'paid', createdAt } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
        revenue: { $sum: '$grandTotal' },
        orders: { $sum: 1 },
        gst: { $sum: { $ifNull: ['$totalGst', 0] } },
        discount: { $sum: { $ifNull: ['$discountAmount', 0] } },
        dineInOrders: {
          $sum: { $cond: [{ $ne: ['$orderType', 'parcel'] }, 1, 0] },
        },
        dineInRevenue: {
          $sum: { $cond: [{ $ne: ['$orderType', 'parcel'] }, '$grandTotal', 0] },
        },
        parcelOrders: {
          $sum: { $cond: [{ $eq: ['$orderType', 'parcel'] }, 1, 0] },
        },
        parcelRevenue: {
          $sum: { $cond: [{ $eq: ['$orderType', 'parcel'] }, '$grandTotal', 0] },
        },
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        date: '$_id',
        revenue: 1,
        orders: 1,
        gst: 1,
        discount: 1,
        dineInOrders: 1,
        dineInRevenue: 1,
        parcelOrders: 1,
        parcelRevenue: 1,
        _id: 0,
      },
    },
  ]);
};

const getWaiterPerformance = async (branchId, from = null, to = null) => {
  const branchOid = toObjectId(branchId);
  let { start, end } = todayRange();
  if (from && to) {
    const startStr = /^\d{4}-\d{2}-\d{2}$/.test(String(from)) ? `${from}T00:00:00.000+05:30` : String(from);
    const endStr = /^\d{4}-\d{2}-\d{2}$/.test(String(to)) ? `${to}T23:59:59.999+05:30` : String(to);
    const parsedStart = new Date(startStr);
    const parsedEnd = new Date(endStr);
    if (!Number.isNaN(parsedStart.getTime()) && !Number.isNaN(parsedEnd.getTime())) {
      start = parsedStart;
      end = parsedEnd;
    }
  }

  return Order.aggregate([
    {
      $match: {
        branchId: branchOid,
        status: 'completed',
        $or: [
          { completedAt: { $gte: start, $lte: end } },
          { completedAt: { $exists: false }, createdAt: { $gte: start, $lte: end } },
        ],
      },
    },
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
        totalRevenue: {
          $sum: {
            $cond: [
              { $eq: ['$bill.status', 'paid'] },
              { $ifNull: ['$bill.grandTotal', 0] },
              0,
            ],
          },
        },
        totalTimeMs: {
          $sum: {
            $ifNull: [
              '$occupiedDurationMs',
              {
                $max: [
                  0,
                  {
                    $subtract: [
                      { $ifNull: ['$completedAt', '$createdAt'] },
                      '$createdAt',
                    ],
                  },
                ],
              },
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
        totalRevenue: 1,
        avgOrderValue: { $cond: [{ $gt: ['$ordersServed', 0] }, { $divide: ['$totalRevenue', '$ordersServed'] }, 0] },
        avgTimeToServedMs: { $cond: [{ $gt: ['$ordersServed', 0] }, { $divide: ['$totalTimeMs', '$ordersServed'] }, 0] },
        _id: 0,
      },
    },
    { $sort: { ordersServed: -1, totalRevenue: -1 } },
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
