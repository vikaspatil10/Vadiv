'use strict';
const Bill = require('../models/Bill');
const Order = require('../models/Order');
const Transaction = require('../models/Transaction');

const dateFilter = (from, to) => {
  const filter = {};
  if (from) filter.$gte = new Date(from);
  if (to) filter.$lte = new Date(to);
  return Object.keys(filter).length ? filter : undefined;
};

// ─── Sales Summary ────────────────────────────────────────────────────────────
const getSalesSummary = async ({ from, to }) => {
  const createdAt = dateFilter(from, to);
  const match = { status: 'paid' };
  if (createdAt) match.createdAt = createdAt;

  const result = await Bill.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        totalRevenue: { $sum: '$grandTotal' },
        totalOrders: { $sum: 1 },
        totalGst: { $sum: '$totalGst' },
        avgOrderValue: { $avg: '$grandTotal' },
      },
    },
  ]);

  return result[0] ?? { totalRevenue: 0, totalOrders: 0, totalGst: 0, avgOrderValue: 0 };
};

// ─── Item-wise Sales ──────────────────────────────────────────────────────────
const getItemSales = async ({ from, to }) => {
  const createdAt = dateFilter(from, to);
  const match = { status: 'paid' };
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
    { $project: { _id: 0, menuItemId: '$_id', name: 1, quantitySold: 1, totalRevenue: 1 } },
  ]);
};

// ─── Payment Methods ──────────────────────────────────────────────────────────
const getPaymentMethods = async ({ from, to }) => {
  const createdAt = dateFilter(from, to);
  const match = {};
  if (createdAt) match.createdAt = createdAt;

  return Transaction.aggregate([
    { $match: match },
    { $group: { _id: '$method', totalAmount: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $project: { _id: 0, method: '$_id', totalAmount: 1, count: 1 } },
    { $sort: { totalAmount: -1 } },
  ]);
};

// ─── Cancelled Orders ─────────────────────────────────────────────────────────
const getCancelledOrders = async ({ from, to }) => {
  const createdAt = dateFilter(from, to);
  const match = { status: 'cancelled' };
  if (createdAt) match.createdAt = createdAt;

  return Order.find(match)
    .populate('tableId', 'tableNumber section')
    .populate('waiterId', 'name email')
    .populate('cancelledBy', 'name email')
    .select('orderNumber tableId waiterId cancellationReason cancelledAt createdAt')
    .sort({ cancelledAt: -1 })
    .lean();
};

// ─── Tax / GST Report ─────────────────────────────────────────────────────────
const getTaxReport = async ({ from, to }) => {
  const createdAt = dateFilter(from, to);
  const match = { status: 'paid' };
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
    { $project: { _id: 0, gstRate: '$_id', taxableAmount: 1, gstAmount: 1 } },
  ]);
};

// ─── PDF Export ───────────────────────────────────────────────────────────────
const generatePdf = async (reportType, data, { from, to }) => {
  const PDFDocument = require('pdfkit');
  const { Readable } = require('stream');

  const doc = new PDFDocument({ margin: 40 });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));

  const title = reportType.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
  doc.fontSize(18).text(title, { align: 'center' });
  doc.fontSize(10).text(`Period: ${from ?? 'All time'} to ${to ?? 'Now'}`, { align: 'center' });
  doc.moveDown();

  if (Array.isArray(data)) {
    data.forEach((row, i) => {
      doc.fontSize(9).text(`${i + 1}. ${JSON.stringify(row)}`);
    });
  } else {
    doc.fontSize(9).text(JSON.stringify(data, null, 2));
  }

  doc.end();

  return new Promise((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });
};

// ─── Excel Export ─────────────────────────────────────────────────────────────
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

module.exports = {
  getSalesSummary,
  getItemSales,
  getPaymentMethods,
  getCancelledOrders,
  getTaxReport,
  generatePdf,
  generateExcel,
};
