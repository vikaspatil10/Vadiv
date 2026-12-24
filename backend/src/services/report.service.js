'use strict';
const mongoose = require('mongoose');
const Bill = require('../models/Bill');
const Order = require('../models/Order');
const Transaction = require('../models/Transaction');

const DEFAULT_TZ = 'Asia/Kolkata';

const toObjectId = (id) => new mongoose.Types.ObjectId(id);

const round2 = (num) => Math.round((Number(num) || 0) * 100) / 100;

const resolveTimeZone = (tz) => {
  if (!tz) return DEFAULT_TZ;
  try {
    Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_TZ;
  }
};

const getTzOffsetMs = (date, timeZone) => {
  const utcStr = date.toLocaleString('en-US', { timeZone: 'UTC' });
  const tzStr = date.toLocaleString('en-US', { timeZone });
  return new Date(tzStr).getTime() - new Date(utcStr).getTime();
};

const makeTzDate = (year, month, day, hour, min, sec, ms, timeZone) => {
  const approxUtc = new Date(Date.UTC(year, month - 1, day, hour, min, sec, ms));
  const offset = getTzOffsetMs(approxUtc, timeZone);
  return new Date(approxUtc.getTime() - offset);
};

const getTzTodayParts = (timeZone) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
  };
};

const parseDateInput = (value, isEnd, timeZone) => {
  if (!value) return undefined;
  const str = String(value).trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (dateOnly) {
    const [, y, m, d] = dateOnly;
    return isEnd
      ? makeTzDate(Number(y), Number(m), Number(d), 23, 59, 59, 999, timeZone)
      : makeTzDate(Number(y), Number(m), Number(d), 0, 0, 0, 0, timeZone);
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const dateFilter = (from, to, timeZone = DEFAULT_TZ) => {
  const filter = {};
  const gte = parseDateInput(from, false, timeZone);
  const lte = parseDateInput(to, true, timeZone);
  if (gte) filter.$gte = gte;
  if (lte) filter.$lte = lte;
  return Object.keys(filter).length ? filter : undefined;
};

const getSalesSummary = async ({ branchId, from, to, tz }) => {
  const timeZone = resolveTimeZone(tz);
  const branchOid = toObjectId(branchId);
  const createdAt = dateFilter(from, to, timeZone);

  const selectedMatch = { branchId: branchOid, status: 'paid' };
  if (createdAt) selectedMatch.createdAt = createdAt;

  const { year, month, day } = getTzTodayParts(timeZone);
  const todayStart = makeTzDate(year, month, day, 0, 0, 0, 0, timeZone);
  const todayEnd = makeTzDate(year, month, day, 23, 59, 59, 999, timeZone);
  const monthStart = makeTzDate(year, month, 1, 0, 0, 0, 0, timeZone);

  const [dayWiseRows, selectedTotals, dailyTotals, monthlyTotals] = await Promise.all([
    Bill.aggregate([
      { $match: selectedMatch },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: timeZone } },
          totalRevenue: { $sum: '$grandTotal' },
        },
      },
      { $sort: { _id: -1 } },
      { $project: { _id: 0, date: '$_id', totalRevenue: 1 } },
    ]),
    Bill.aggregate([
      { $match: selectedMatch },
      { $group: { _id: null, total: { $sum: '$grandTotal' } } },
    ]),
    Bill.aggregate([
      { $match: { branchId: branchOid, status: 'paid', createdAt: { $gte: todayStart, $lte: todayEnd } } },
      { $group: { _id: null, total: { $sum: '$grandTotal' } } },
    ]),
    Bill.aggregate([
      { $match: { branchId: branchOid, status: 'paid', createdAt: { $gte: monthStart, $lte: todayEnd } } },
      { $group: { _id: null, total: { $sum: '$grandTotal' } } },
    ]),
  ]);

  return {
    dailyTotal: round2(dailyTotals[0]?.total),
    monthlyTotal: round2(monthlyTotals[0]?.total),
    selectedTotal: round2(selectedTotals[0]?.total),
    dayWise: dayWiseRows.map((row) => ({
      date: row.date,
      totalRevenue: round2(row.totalRevenue),
    })),
  };
};

const getItemSales = async ({ branchId, from, to, tz }) => {
  const timeZone = resolveTimeZone(tz);
  const createdAt = dateFilter(from, to, timeZone);
  const match = { branchId: toObjectId(branchId), status: 'paid' };
  if (createdAt) match.createdAt = createdAt;

  return Bill.aggregate([
    { $match: match },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.menuItemId',
        name: { $first: '$items.name' },
        quantitySold: { $sum: '$items.quantity' },
        totalRevenue: { $sum: '$items.lineTotal' },
      },
    },
    { $sort: { totalRevenue: -1 } },
    { $project: { _id: 0, name: 1, quantitySold: 1, totalRevenue: { $round: ['$totalRevenue', 2] } } },
  ]);
};

const getPaymentMethods = async ({ branchId, from, to, tz }) => {
  const timeZone = resolveTimeZone(tz);
  const createdAt = dateFilter(from, to, timeZone);
  const match = { branchId: toObjectId(branchId) };
  if (createdAt) match.createdAt = createdAt;

  return Transaction.aggregate([
    { $match: match },
    { $group: { _id: '$method', totalAmount: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $project: { _id: 0, method: '$_id', totalAmount: { $round: ['$totalAmount', 2] }, count: 1 } },
    { $sort: { totalAmount: -1 } },
  ]);
};

const getCancelledOrders = async ({ branchId, from, to, tz }) => {
  const timeZone = resolveTimeZone(tz);
  const cancelledAtRange = dateFilter(from, to, timeZone);
  const match = { branchId: toObjectId(branchId), status: 'cancelled' };
  if (cancelledAtRange) match.cancelledAt = cancelledAtRange;

  const docs = await Order.find(match)
    .populate('tableId', 'tableNumber')
    .populate('waiterId', 'name')
    .populate('cancelledBy', 'name')
    .select('orderNumber tableId waiterId cancellationReason cancelledAt createdAt')
    .sort({ cancelledAt: -1 })
    .lean();

  return docs.map((d) => ({
    orderNumber: d.orderNumber,
    table: d.tableId?.tableNumber || '-',
    waiter: d.waiterId?.name || '-',
    cancelledBy: d.cancelledBy?.name || '-',
    reason: d.cancellationReason || '-',
    cancelledAt: d.cancelledAt || d.createdAt,
  }));
};

const getTaxReport = async ({ branchId, from, to, tz }) => {
  const timeZone = resolveTimeZone(tz);
  const createdAt = dateFilter(from, to, timeZone);
  const match = { branchId: toObjectId(branchId), status: 'paid' };
  if (createdAt) match.createdAt = createdAt;

  return Bill.aggregate([
    { $match: match },
    { $unwind: '$gstBreakdown' },
    {
      $group: {
        _id: '$gstBreakdown.rate',
        taxableAmount: { $sum: '$gstBreakdown.taxableAmount' },
        gstAmount: { $sum: '$gstBreakdown.gstAmount' },
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        gstRate: '$_id',
        taxableAmount: { $round: ['$taxableAmount', 2] },
        gstAmount: { $round: ['$gstAmount', 2] },
      },
    },
  ]);
};

const generatePdf = async (reportType, data, { from, to, meta } = {}) => {
  const PDFDocument = require('pdfkit');

  const doc = new PDFDocument({ margin: 40 });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));

  const title = reportType.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
  doc.fontSize(18).text(title, { align: 'center' });
  doc.fontSize(10).text(`Period: ${from ?? 'All time'} to ${to ?? 'Now'}`, { align: 'center' });
  doc.moveDown();

  if (meta) {
    doc.fontSize(11).text(`Daily Total (Today): Rs. ${meta.dailyTotal.toFixed(2)}`);
    doc.fontSize(11).text(`Monthly Total (This Month): Rs. ${meta.monthlyTotal.toFixed(2)}`);
    doc.fontSize(11).text(`Selected Dates Total: Rs. ${meta.selectedTotal.toFixed(2)}`);
    doc.moveDown();
  }

  if (Array.isArray(data)) {
    data.forEach((row, i) => {
      const line = Object.entries(row)
        .map(([k, v]) => `${k}: ${v}`)
        .join('  |  ');
      doc.fontSize(9).text(`${i + 1}. ${line}`);
    });
  } else {
    doc.fontSize(9).text(JSON.stringify(data, null, 2));
  }

  doc.end();

  return new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
};

const generateExcel = async (reportType, data) => {
  const ExcelJS = require('exceljs');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(reportType);

  const rows = Array.isArray(data) ? data : [data];
  if (rows.length > 0) {
    const headers = Object.keys(rows[0]);
    sheet.addRow(headers);
    rows.forEach((row) => sheet.addRow(headers.map((h) => row[h])));
  }

  return workbook.xlsx.writeBuffer();
};

const getExceptionsReport = async ({ branchId, from, to, tz }) => {
  const OrderChangeRequest = require('../models/OrderChangeRequest');
  const timeZone = resolveTimeZone(tz);
  const reviewedAtRange = dateFilter(from, to, timeZone);
  const match = { branchId: toObjectId(branchId), status: 'approved' };
  if (reviewedAtRange) match.reviewedAt = reviewedAtRange;

  return OrderChangeRequest.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$requestedBy',
        waiter: { $first: { $ifNull: ['$requestedByName', 'Staff'] } },
        removals: { $sum: { $cond: [{ $eq: ['$requestType', 'remove_item'] }, 1, 0] } },
        qtyChanges: { $sum: { $cond: [{ $eq: ['$requestType', 'update_quantity'] }, 1, 0] } },
        orderCancels: { $sum: { $cond: [{ $eq: ['$requestType', 'cancel_order'] }, 1, 0] } },
        totalChanges: { $sum: 1 },
      },
    },
    { $project: { _id: 0, waiter: 1, removals: 1, qtyChanges: 1, orderCancels: 1, totalChanges: 1 } },
    { $sort: { totalChanges: -1, waiter: 1 } },
  ]);
};

module.exports = {
  getSalesSummary,
  getItemSales,
  getPaymentMethods,
  getCancelledOrders,
  getTaxReport,
  getExceptionsReport,
  generatePdf,
  generateExcel,
};
