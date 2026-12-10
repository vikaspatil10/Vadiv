'use strict';
const Transaction = require('../models/Transaction');

const create = (data) => Transaction.create(data);

const findByBillId = (billId) => Transaction.find({ billId });

const sumByBillId = async (billId) => {
  const transactions = await Transaction.find({ billId });
  return (transactions || []).reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);
};

module.exports = { create, findByBillId, sumByBillId };
