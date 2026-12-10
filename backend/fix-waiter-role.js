require('dotenv').config();
const mongoose = require('mongoose');
const Role = require('./src/models/Role');

mongoose.connect(process.env.DB_URI).then(async () => {
  const result = await Role.findOneAndUpdate(
    { name: 'waiter' },
    { $set: { permissions: ['tables:read','menu:read','orders:read','orders:create','orders:update','orders:delete'] } },
    { new: true }
  );
  console.log('Waiter role updated:', result?.permissions);
  mongoose.disconnect();
}).catch(e => { console.error(e.message); process.exit(1); });
