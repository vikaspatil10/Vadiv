'use strict';
const reportService = require('../services/report.service');
const asyncHandler = require('../utils/asyncHandler');
const { successResponse } = require('../utils/response');

const getSalesSummaryHandler = asyncHandler(async (req, res) => {
  const data = await reportService.getSalesSummary(req.query);
  return successResponse(res, data, 'Sales summary retrieved');
});

const getItemSalesHandler = asyncHandler(async (req, res) => {
  const data = await reportService.getItemSales(req.query);
  return successResponse(res, data, 'Item sales retrieved');
});

const getPaymentMethodsHandler = asyncHandler(async (req, res) => {
  const data = await reportService.getPaymentMethods(req.query);
  return successResponse(res, data, 'Payment methods report retrieved');
});

const getCancelledOrdersHandler = asyncHandler(async (req, res) => {
  const data = await reportService.getCancelledOrders(req.query);
  return successResponse(res, data, 'Cancelled orders report retrieved');
});

const getTaxReportHandler = asyncHandler(async (req, res) => {
  const data = await reportService.getTaxReport(req.query);
  return successResponse(res, data, 'Tax report retrieved');
});

const exportReportHandler = asyncHandler(async (req, res) => {
  const { reportType, format = 'pdf', from, to } = req.query;

  const reportMap = {
    'sales-summary': reportService.getSalesSummary,
    'item-sales': reportService.getItemSales,
    'payment-methods': reportService.getPaymentMethods,
    'cancelled-orders': reportService.getCancelledOrders,
    'tax': reportService.getTaxReport,
  };

  const fn = reportMap[reportType];
  if (!fn) {
    return res.status(400).json({ success: false, message: 'Invalid reportType', data: null, errors: null, meta: null });
  }

  const data = await fn({ from, to });

  if (format === 'xlsx') {
    const buffer = await reportService.generateExcel(reportType, data);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${reportType}.xlsx"`);
    return res.send(buffer);
  }

  // Default: PDF
  const buffer = await reportService.generatePdf(reportType, data, { from, to });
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
  exportReportHandler,
};
