'use strict';
const reportService = require('../services/report.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');

const getSalesSummaryHandler = asyncHandler(async (req, res) => {
  const data = await reportService.getSalesSummary({ ...req.query, branchId: req.branchId });
  return successResponse(res, data, 'Sales summary retrieved');
});

const getItemSalesHandler = asyncHandler(async (req, res) => {
  const data = await reportService.getItemSales({ ...req.query, branchId: req.branchId });
  return successResponse(res, data, 'Item sales retrieved');
});

const getPaymentMethodsHandler = asyncHandler(async (req, res) => {
  const data = await reportService.getPaymentMethods({ ...req.query, branchId: req.branchId });
  return successResponse(res, data, 'Payment methods report retrieved');
});

const getCancelledOrdersHandler = asyncHandler(async (req, res) => {
  const data = await reportService.getCancelledOrders({ ...req.query, branchId: req.branchId });
  return successResponse(res, data, 'Cancelled orders report retrieved');
});

const getTaxReportHandler = asyncHandler(async (req, res) => {
  const data = await reportService.getTaxReport({ ...req.query, branchId: req.branchId });
  return successResponse(res, data, 'Tax report retrieved');
});

const getExceptionsReportHandler = asyncHandler(async (req, res) => {
  const data = await reportService.getExceptionsReport({ ...req.query, branchId: req.branchId });
  return successResponse(res, data, 'Exceptions report retrieved');
});

const exportReportHandler = asyncHandler(async (req, res) => {
  const { reportType, format = 'pdf', from, to, tz } = req.query;

  let rows;
  let meta;

  if (reportType === 'sales-summary') {
    const summary = await reportService.getSalesSummary({ branchId: req.branchId, from, to, tz });
    rows = [
      ...summary.dayWise.map((r) => ({ Date: r.date, 'Total Revenue': r.totalRevenue })),
      { Date: 'Selected Dates Total', 'Total Revenue': summary.selectedTotal },
    ];
    meta = summary;
  } else {
    const reportMap = {
      'item-sales': reportService.getItemSales,
      'payment-methods': reportService.getPaymentMethods,
      'cancelled-orders': reportService.getCancelledOrders,
      'tax': reportService.getTaxReport,
      'exceptions': reportService.getExceptionsReport,
    };
    const fn = reportMap[reportType];
    if (!fn) {
      return res.status(400).json({ success: false, message: 'Invalid reportType', data: null, errors: null, meta: null });
    }
    rows = await fn({ branchId: req.branchId, from, to, tz });
  }

  if (format === 'xlsx') {
    const buffer = await reportService.generateExcel(reportType, rows);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${reportType}.xlsx"`);
    return res.send(buffer);
  }

  const buffer = await reportService.generatePdf(reportType, rows, { from, to, meta });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${reportType}.pdf"`);
  return res.send(buffer);
});

module.exports = {
  getSalesSummaryHandler,
  getItemSalesHandler,
  getPaymentMethodsHandler,
  getCancelledOrdersHandler,
  getTaxReportHandler,
  getExceptionsReportHandler,
  exportReportHandler,
};
