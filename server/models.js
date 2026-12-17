const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['admin', 'kitchen', 'waiter'], required: true },
  createdAt: { type: Date, default: Date.now }
});
const customizationSchema = new mongoose.Schema({ name: String, options: [{ label: String, extraPrice: { type: Number, default: 0 } }] }, { _id: false });
const menuItemSchema = new mongoose.Schema({
  name: { type: String, required: true }, description: String,
  category: { type: String, enum: ['Starters', 'Main Course', 'Beverages', 'Desserts'], required: true },
  price: { type: Number, required: true }, isVeg: { type: Boolean, default: true }, imageUrl: String,
  inStock: { type: Boolean, default: true }, prepTimeMinutes: { type: Number, default: 15 },
  stockCount: { type: Number, default: 50, min: 0 },
  tags: { type: [String], default: [] }, isChefSpecial: { type: Boolean, default: false },
  customizations: [customizationSchema]
});
const tableSchema = new mongoose.Schema({
  tableNumber: { type: String, required: true, unique: true }, tablePin: { type: String, required: true },
  status: { type: String, enum: ['available', 'occupied'], default: 'available' },
  currentOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
  clearedAt: Date,
  qrCodeUrl: String, wifiSsid: String, wifiPassword: String
});
const orderSchema = new mongoose.Schema({
  orderNumber: { type: String, required: true, unique: true }, tableNumber: { type: String, required: true },
  customerPhone: { type: String, default: '' },
  items: [{
    menuItemId: String, name: String, quantity: Number,
    selectedCustomizations: mongoose.Schema.Types.Mixed, specialNote: String, price: Number,
    isDone: { type: Boolean, default: false }
  }],
  subtotal: Number, discountAmount: { type: Number, default: 0 },
  promoDiscountAmount: { type: Number, default: 0 }, happyHourDiscountAmount: { type: Number, default: 0 },
  promoCode: { type: String, default: '' }, gstAmount: Number, totalAmount: Number,
  paymentMethod: { type: String, enum: ['online', 'cash_at_table', 'pay_at_counter'], required: true },
  paymentStatus: { type: String, enum: ['pending', 'paid'], default: 'pending' },
  orderStatus: { type: String, enum: ['Pending', 'Preparing', 'Ready', 'Served', 'pending', 'preparing', 'ready', 'served', 'completed', 'cancelled'], default: 'Pending' },
  estimatedPrepMinutes: Number, createdAt: { type: Date, default: Date.now }
});
const waiterCallSchema = new mongoose.Schema({
  tableNumber: { type: String, required: true }, reason: { type: String, required: true },
  status: { type: String, enum: ['pending', 'attended'], default: 'pending' }, createdAt: { type: Date, default: Date.now }
});
const dishRatingSchema = new mongoose.Schema({
  menuItemId: String,
  name: { type: String, required: true },
  rating: { type: Number, min: 1, max: 5, required: true }
}, { _id: false });
const reviewSchema = new mongoose.Schema({
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
  tableNumber: { type: String, required: true }, rating: { type: Number, min: 1, max: 5, required: true },
  comment: String, dishRatings: { type: [dishRatingSchema], default: [] }, createdAt: { type: Date, default: Date.now }
});
const auditLogSchema = new mongoose.Schema({
  action: { type: String, required: true },
  actorName: { type: String, required: true },
  actorRole: { type: String, required: true },
  target: { type: String, required: true },
  details: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});
auditLogSchema.index({ createdAt: -1 });

module.exports = {
  User: mongoose.model('User', userSchema, 'users'),
  MenuItem: mongoose.model('MenuItem', menuItemSchema, 'menu_items'),
  Table: mongoose.model('Table', tableSchema, 'tables'),
  Order: mongoose.model('Order', orderSchema, 'orders'),
  WaiterCall: mongoose.model('WaiterCall', waiterCallSchema, 'waiter_calls'),
  Review: mongoose.model('Review', reviewSchema, 'reviews'),
  AuditLog: mongoose.model('AuditLog', auditLogSchema, 'audit_logs')
};
