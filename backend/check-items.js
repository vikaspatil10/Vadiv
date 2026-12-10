require('dotenv').config();
const mongoose = require('mongoose');
const MenuItem = require('./src/models/MenuItem');

mongoose.connect(process.env.DB_URI).then(async () => {
  const items = await MenuItem.find({ isDeleted: false }).limit(5).lean();
  console.log('Total items:', await MenuItem.countDocuments({ isDeleted: false }));
  console.log('Sample:', JSON.stringify(items.map(i => ({ name: i.name, available: i.available, categoryId: i.categoryId })), null, 2));
  mongoose.disconnect();
}).catch(e => { console.error(e.message); process.exit(1); });
