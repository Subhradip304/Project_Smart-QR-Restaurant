require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { randomInt } = require('node:crypto');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { User, MenuItem, Table, Order, WaiterCall, Review, AuditLog } = require('./models');
const whatsapp = require('./services/whatsappService');
const whatsappUpdates = require('./utils/whatsappService');
const authRoutes = require('./routes/auth');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] } });
const tableCarts = Object.create(null);
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json());
app.use('/api/auth', authRoutes);

const signToken = user => jwt.sign({ id: user._id, role: user.role, name: user.name, email: user.email }, process.env.JWT_SECRET, { expiresIn: '12h' });
const auth = (roles = []) => (req, res, next) => {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    if (roles.length && !roles.includes(req.user.role)) return res.status(403).json({ message: 'Forbidden' });
    next();
  } catch { res.status(401).json({ message: 'Unauthorized' }); }
};
const logStaffAction = async (req, { action, target, details }) => {
  const entry = await AuditLog.create({
    action,
    actorName: req.user.name || req.user.email || req.user.role,
    actorRole: req.user.role,
    target,
    details
  });
  io.emit('audit-log:new', entry);
  return entry;
};

const kitchenActiveOrderStatuses = ['Placed', 'placed', 'Pending', 'pending', 'Preparing', 'preparing', 'Ready', 'ready'];
const tableNumberQuery = tableNumber => ({
  tableNumber: /^Table\s/i.test(tableNumber) ? tableNumber : `Table ${tableNumber}`
});
const calculateDiscount = async ({ code, subtotal, items = [] }) => {
  const normalizedCode = String(code || '').trim().toUpperCase();
  let valid = true;
  let promoDiscountAmount = 0;
  let promoLabel = '';

  if (normalizedCode === 'WELCOME10') {
    promoDiscountAmount = subtotal * 0.10;
    promoLabel = 'WELCOME10 · 10% off';
  } else if (normalizedCode === 'STUDENT15') {
    promoDiscountAmount = subtotal * 0.15;
    promoLabel = 'STUDENT15 · 15% off';
  } else if (normalizedCode === 'FEAST100') {
    if (subtotal > 499) {
      promoDiscountAmount = 100;
      promoLabel = 'FEAST100 · ₹100 off';
    } else {
      valid = false;
      promoLabel = 'FEAST100 is valid on orders above ₹499';
    }
  } else if (normalizedCode) {
    valid = false;
    promoLabel = 'Invalid promo code';
  }

  const itemIds = [...new Set(items.map(item => String(item.menuItemId || item._id || '')).filter(id => mongoose.isValidObjectId(id)))];
  const menuItems = itemIds.length
    ? await MenuItem.find({ _id: { $in: itemIds } }).select('price category').lean()
    : [];
  const menuById = new Map(menuItems.map(item => [String(item._id), item]));
  const beverageSubtotal = items.reduce((sum, item) => {
    const menuItem = menuById.get(String(item.menuItemId || item._id || ''));
    const quantity = Number(item.quantity);
    if (menuItem?.category !== 'Beverages' || !Number.isFinite(quantity) || quantity <= 0) return sum;
    return sum + Number(menuItem.price) * quantity;
  }, 0);
  const hour = new Date().getHours();
  const happyHourDiscountAmount = hour >= 16 && hour < 19 ? beverageSubtotal * 0.15 : 0;
  promoDiscountAmount = Math.round(promoDiscountAmount * 100) / 100;
  const roundedHappyHourDiscount = Math.round(happyHourDiscountAmount * 100) / 100;
  const discountAmount = Math.min(subtotal, Math.round((promoDiscountAmount + roundedHappyHourDiscount) * 100) / 100);
  const labels = [promoLabel, roundedHappyHourDiscount > 0 ? 'Happy Hour · 15% off beverages' : ''].filter(Boolean);

  return {
    valid,
    discountAmount,
    promoDiscountAmount,
    happyHourDiscountAmount: roundedHappyHourDiscount,
    label: labels.join(' + ')
  };
};
const clearTableSession = async (table, { staffInitiated = false } = {}) => {
  const query = tableNumberQuery(table.tableNumber);
  const activeOrders = await Order.find({ ...query, orderStatus: { $in: kitchenActiveOrderStatuses } });
  if (activeOrders.length) {
    await Order.updateMany(
      { ...query, orderStatus: { $in: kitchenActiveOrderStatuses } },
      { $set: { orderStatus: 'Served' } }
    );
  }
  const finalizedOrders = activeOrders.length
    ? await Order.find({ _id: { $in: activeOrders.map(order => order._id) }, orderStatus: 'Served' })
    : [];
  const openCalls = await WaiterCall.find({ ...query, status: 'pending' });
  await WaiterCall.updateMany({ ...query, status: 'pending' }, { $set: { status: 'attended' } });
  table.status = 'available';
  table.currentOrderId = null;
  table.clearedAt = new Date();
  await table.save();
  delete tableCarts[table.tableNumber];
  for (const order of finalizedOrders) io.emit('order:updated', order);
  io.emit('orders:updated', { tableNumber: table.tableNumber, orderIds: finalizedOrders.map(order => String(order._id)) });
  for (const call of openCalls) {
    io.emit('waiter-call:updated', { ...call.toObject(), status: 'attended' });
  }
  const room = `table:${table.tableNumber}`;
  io.to(room).emit('cart:sync', { items: [], updatedBy: null });
  io.to(room).emit('cart:session-ended', { staffInitiated });
  for (const guestSocket of await io.in(room).fetchSockets()) {
    await guestSocket.leave(room);
    delete guestSocket.data.cartRoom;
    delete guestSocket.data.cartTableNumber;
    delete guestSocket.data.guestNickname;
  }
  io.emit('tables:update');
  const tableUpdate = {
    id: String(table._id),
    tableNumber: table.tableNumber,
    status: table.status,
    currentOrderId: table.currentOrderId,
    clearedAt: table.clearedAt
  };
  io.emit('table:updated', tableUpdate);
  if (staffInitiated) io.emit('table:reset', { tableNumber: table.tableNumber });
};

app.get('/api/floor/tables', auth(['admin', 'waiter']), async (_req, res) => {
  res.json(await Table.find().select('tableNumber status currentOrderId clearedAt').sort({ tableNumber: 1 }));
});
app.patch('/api/tables/:tableNumber/clear', async (req, res) => {
  const query = tableNumberQuery(req.params.tableNumber);
  const table = await Table.findOne(query);
  if (!table) return res.status(404).json({ message: 'Table not found' });

  const bearerToken = (req.headers.authorization || '').replace(/^Bearer(?:\s+|$)/i, '').trim();
  if (bearerToken) {
    try {
      const user = jwt.verify(bearerToken, process.env.JWT_SECRET);
      if (!['admin', 'waiter'].includes(user.role)) return res.status(403).json({ message: 'Forbidden' });
      req.user = user;
    } catch {
      return res.status(401).json({ message: 'Unauthorized' });
    }
  } else if (String(req.body.pin || '') !== table.tablePin) {
    return res.status(401).json({ message: 'Invalid table PIN' });
  }

  await clearTableSession(table, { staffInitiated: Boolean(req.user) });
  if (req.user) {
    await logStaffAction(req, {
      action: 'table_cleared',
      target: table.tableNumber,
      details: `cleared ${table.tableNumber}`
    });
  }
  res.json({
    tableNumber: table.tableNumber,
    status: table.status,
    currentOrderId: table.currentOrderId,
    clearedAt: table.clearedAt
  });
});
app.patch('/api/tables/:id/regenerate-pin', auth(['admin', 'waiter']), async (req, res) => {
  const table = await Table.findById(req.params.id);
  if (!table) return res.status(404).json({ message: 'Table not found' });
  await clearTableSession(table, { staffInitiated: true });
  let newPin;
  do {
    newPin = String(randomInt(1000, 10000));
  } while (newPin === table.tablePin);
  table.tablePin = newPin;
  await table.save();
  await logStaffAction(req, {
    action: 'table_pin_regenerated',
    target: table.tableNumber,
    details: `regenerated the PIN for ${table.tableNumber}`
  });
  io.emit('tables:update');
  res.json({ id: table._id, tableNumber: table.tableNumber, tablePin: table.tablePin });
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: String(email).toLowerCase() });
  if (!user || !(await bcrypt.compare(password || '', user.passwordHash))) return res.status(401).json({ message: 'Invalid email or password' });
  res.json({ token: signToken(user), user: { id: user._id, name: user.name, email: user.email, role: user.role } });
});

app.get('/api/menu', async (_req, res) => res.json(await MenuItem.find({ inStock: true }).sort({ category: 1, name: 1 })));
app.get('/api/tables/:tableNumber', async (req, res) => {
  const table = await Table.findOne({ tableNumber: `Table ${req.params.tableNumber}` });
  if (!table) return res.status(404).json({ message: 'Table not found' });
  res.json({ tableNumber: table.tableNumber, status: table.status, wifiSsid: table.wifiSsid, wifiPassword: table.wifiPassword });
});
app.post('/api/tables/verify', async (req, res) => {
  const table = await Table.findOne({ tableNumber: req.body.tableNumber, tablePin: req.body.pin });
  if (!table) return res.status(401).json({ message: 'Invalid table PIN' });
  res.json({ verified: true, tableNumber: table.tableNumber });
});

app.post('/api/orders/validate-promo', async (req, res) => {
  const subtotal = Number(req.body.subtotal);
  if (!Number.isFinite(subtotal) || subtotal < 0 || !Array.isArray(req.body.items || [])) {
    return res.status(400).json({ valid: false, discountAmount: 0, label: 'Invalid subtotal or order items' });
  }
  const result = await calculateDiscount({ code: req.body.code, subtotal, items: req.body.items || [] });
  res.json(result);
});

app.post('/api/orders', async (req, res) => {
  let order;
  let table;
  try {
    const body = req.body || {};
    const { tableNumber, pin, items, paymentMethod } = body;
    if (typeof tableNumber !== 'string' || !tableNumber.trim()) {
      return res.status(400).json({ message: 'A table number is required' });
    }
    if (!['online', 'cash_at_table', 'pay_at_counter'].includes(paymentMethod)) {
      return res.status(400).json({ message: 'Select a supported payment method' });
    }
    table = await Table.findOne({ ...tableNumberQuery(tableNumber.trim()), tablePin: String(pin || '') });
    if (!table) return res.status(401).json({ message: 'Invalid table PIN' });
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Add at least one item before placing an order' });
    }

    const requestedItems = [];
    for (const item of items) {
      const menuItemId = String(item?.menuItemId || item?._id || '');
      const quantity = Number(item?.quantity);
      if (!mongoose.isValidObjectId(menuItemId)) {
        return res.status(400).json({ message: 'Your cart contains an invalid menu item. Refresh the menu and try again.' });
      }
      if (!Number.isSafeInteger(quantity) || quantity < 1) {
        return res.status(400).json({ message: 'Each item quantity must be a positive whole number' });
      }
      requestedItems.push({ menuItemId, quantity, input: item });
    }

    const menuItemIds = [...new Set(requestedItems.map(item => item.menuItemId))];
    const menuItems = await MenuItem.find({ _id: { $in: menuItemIds } }).lean();
    const menuItemsById = new Map(menuItems.map(item => [String(item._id), item]));
    const normalizedItems = requestedItems.map(({ menuItemId, quantity, input }) => {
      const menuItem = menuItemsById.get(menuItemId);
      if (!menuItem || menuItem.inStock === false) {
        throw Object.assign(new Error('One or more dishes are no longer available. Refresh the menu and try again.'), { statusCode: 400 });
      }
      const specialNote = typeof input.specialNote === 'string' ? input.specialNote.trim().slice(0, 500) : '';
      return {
        menuItemId,
        name: menuItem.name,
        quantity,
        price: Number(menuItem.price),
        selectedCustomizations: input.selectedCustomizations && typeof input.selectedCustomizations === 'object'
          ? input.selectedCustomizations
          : {},
        specialNote
      };
    });

    const subtotal = normalizedItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    if (!Number.isFinite(subtotal) || subtotal <= 0) {
      return res.status(400).json({ message: 'The cart total is invalid. Refresh the menu and try again.' });
    }
    const discount = await calculateDiscount({ code: body.promoCode, subtotal, items: normalizedItems });
    if (!discount.valid) return res.status(400).json({ message: discount.label || 'Invalid promo code' });
    const discountAmount = discount.discountAmount;
    const taxableSubtotal = Math.max(0, subtotal - discountAmount);
    const gstAmount = Math.round(taxableSubtotal * 0.05 * 100) / 100;
    const totalAmount = Math.round((taxableSubtotal + gstAmount) * 100) / 100;
    const maxPrep = Math.max(...requestedItems.map(({ menuItemId }) => menuItemsById.get(menuItemId)?.prepTimeMinutes || 15), 15);

    order = await Order.create({
      orderNumber: `ORD-${Date.now()}-${randomInt(100000, 1000000)}`,
      tableNumber: table.tableNumber,
      customerPhone: whatsappUpdates.cleanPhone(body.customerPhone),
      items: normalizedItems,
      subtotal,
      discountAmount,
      promoDiscountAmount: discount.promoDiscountAmount,
      happyHourDiscountAmount: discount.happyHourDiscountAmount,
      promoCode: discount.promoDiscountAmount > 0 ? String(body.promoCode || '').trim().toUpperCase() : '',
      gstAmount,
      totalAmount,
      paymentMethod,
      paymentStatus: paymentMethod === 'online' ? 'paid' : 'pending',
      orderStatus: 'Pending',
      estimatedPrepMinutes: maxPrep
    });
    void whatsappUpdates.sendOrderStatus(io, order, order.orderStatus);

    const quantitiesByMenuItem = new Map();
    for (const item of normalizedItems) {
      quantitiesByMenuItem.set(item.menuItemId, (quantitiesByMenuItem.get(item.menuItemId) || 0) + item.quantity);
    }
    const inventoryUpdates = [];
    for (const [menuItemId, quantity] of quantitiesByMenuItem) {
      try {
        await MenuItem.updateOne(
          { _id: menuItemId },
          [{ $set: { stockCount: { $max: [0, { $subtract: [{ $ifNull: ['$stockCount', 50] }, quantity] }] } } }],
          { updatePipeline: true }
        );
        const menuItem = await MenuItem.findById(menuItemId).select('stockCount').lean();
        if (menuItem) inventoryUpdates.push({ menuItemId, stockCount: menuItem.stockCount });
      } catch (inventoryError) {
        console.error(`Order ${order.orderNumber} was saved, but stock update failed for ${menuItemId}:`, inventoryError);
      }
    }
    if (inventoryUpdates.length) io.emit('inventory:updated', inventoryUpdates);
    await Table.updateOne(
      { _id: table._id },
      { $set: { status: 'occupied', currentOrderId: order._id, clearedAt: null } }
    );
    delete tableCarts[table.tableNumber];
    io.to(`table:${table.tableNumber}`).emit('cart:sync', { items: [], updatedBy: null });
    io.emit('order:new', order);
    io.emit('tables:update');
    whatsapp.sendNewOrderAlert(order).catch(error => console.error('Order notification failed:', error));
    res.status(201).json(order);
  } catch (error) {
    console.error('Failed to place order:', error);
    if (order) {
      if (table) {
        delete tableCarts[table.tableNumber];
        io.to(`table:${table.tableNumber}`).emit('cart:sync', { items: [], updatedBy: null });
      }
      io.emit('order:new', order);
      return res.status(201).json(order);
    }
    const statusCode = error.statusCode
      || (error.name === 'ValidationError' || error.name === 'CastError' ? 400 : 500);
    res.status(statusCode).json({ message: error.message || 'Unable to place order' });
  }
});

app.get('/api/orders/queue-count', async (_req, res) => {
  const count = await Order.countDocuments({ orderStatus: { $in: ['Pending', 'Preparing', 'pending', 'preparing'] } });
  res.json({ count });
});
app.get('/api/orders/table/:tableNumber', async (req, res) => {
  res.json(await Order.find({ tableNumber: `Table ${req.params.tableNumber}` }).sort({ createdAt: -1 }).limit(10));
});
app.patch('/api/orders/:id/status', auth(['admin', 'kitchen']), async (req, res) => {
  const order = await Order.findByIdAndUpdate(req.params.id, { orderStatus: req.body.orderStatus }, { returnDocument: 'after' });
  if (!order) return res.status(404).json({ message: 'Order not found' });
  io.emit('order:updated', order);
  void whatsappUpdates.sendOrderStatus(io, order, order.orderStatus);
  if (String(req.body.orderStatus).toLowerCase() === 'cancelled') {
    await logStaffAction(req, {
      action: 'order_cancelled',
      target: order.orderNumber,
      details: `cancelled order ${order.orderNumber}`
    });
  }
  res.json(order);
});
app.post('/api/orders/:orderId/feedback', async (req, res) => {
  const rating = Number(req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ message: 'Rating must be an integer from 1 to 5' });
  }
  if (req.body.comment != null && typeof req.body.comment !== 'string') {
    return res.status(400).json({ message: 'Comment must be text' });
  }
  const dishRatingsInput = req.body.dishRatings ?? [];
  if (!Array.isArray(dishRatingsInput)) {
    return res.status(400).json({ message: 'Dish ratings must be an array' });
  }

  const order = await Order.findById(req.params.orderId);
  if (!order) return res.status(404).json({ message: 'Order not found' });
  if (String(order.orderStatus).toLowerCase() !== 'served' && order.paymentStatus !== 'paid') {
    return res.status(409).json({ message: 'Feedback is available after the order is served or paid' });
  }

  const normalizedDishRatings = [];
  const ratedItems = new Set();
  for (const dishRating of dishRatingsInput) {
    const dishScore = Number(dishRating?.rating);
    if (!Number.isInteger(dishScore) || dishScore < 1 || dishScore > 5) {
      return res.status(400).json({ message: 'Each dish rating must be an integer from 1 to 5' });
    }
    const menuItemId = String(dishRating?.menuItemId || '');
    const dishName = String(dishRating?.name || '').trim();
    const orderedItem = order.items.find(item => menuItemId
      ? String(item.menuItemId || item._id || '') === menuItemId
      : item.name === dishName);
    if (!orderedItem) return res.status(400).json({ message: 'Dish ratings must match items in this order' });
    const identity = String(orderedItem.menuItemId || orderedItem._id || orderedItem.name);
    if (ratedItems.has(identity)) return res.status(400).json({ message: 'A dish can only be rated once per order' });
    ratedItems.add(identity);
    normalizedDishRatings.push({
      menuItemId: String(orderedItem.menuItemId || ''),
      name: orderedItem.name,
      rating: dishScore
    });
  }

  const review = await Review.create({
    orderId: order._id,
    tableNumber: order.tableNumber,
    rating,
    comment: String(req.body.comment || '').trim().slice(0, 2000),
    dishRatings: normalizedDishRatings
  });
  io.emit('review:new', review);
  res.status(201).json(review);
});
app.patch('/api/orders/:id/payment', auth(['admin', 'waiter']), async (req, res) => {
  const order = await Order.findByIdAndUpdate(req.params.id, { paymentStatus: 'paid' }, { returnDocument: 'after' });
  io.emit('order:updated', order);
  res.json(order);
});
app.patch('/api/orders/:orderId/items/:itemIndex/toggle', auth(['admin', 'kitchen']), async (req, res) => {
  const itemIndex = Number(req.params.itemIndex);
  if (!Number.isInteger(itemIndex) || itemIndex < 0) return res.status(400).json({ message: 'Invalid order item index' });
  const order = await Order.findById(req.params.orderId);
  if (!order) return res.status(404).json({ message: 'Order not found' });
  if (itemIndex >= order.items.length) return res.status(404).json({ message: 'Order item not found' });
  order.items[itemIndex].isDone = !order.items[itemIndex].isDone;
  await order.save();
  io.emit('order:updated', order);
  res.json(order);
});

app.post('/api/waiter-calls', async (req, res) => {
  const call = await WaiterCall.create(req.body);
  io.emit('waiter-call:new', call);
  res.status(201).json(call);
});
app.get('/api/waiter-calls', auth(['admin', 'waiter']), async (_req, res) => res.json(await WaiterCall.find({ status: 'pending' }).sort({ createdAt: -1 })));
app.patch('/api/waiter-calls/:id/attend', auth(['admin', 'waiter']), async (req, res) => {
  const call = await WaiterCall.findByIdAndUpdate(req.params.id, { status: 'attended' }, { returnDocument: 'after' });
  io.emit('waiter-call:updated', call); res.json(call);
});

app.post('/api/reviews', async (req, res) => res.status(201).json(await Review.create(req.body)));

app.get('/api/admin/overview', auth(['admin']), async (_req, res) => {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const today = await Order.find({ createdAt: { $gte: start } });
  const activeTables = await Table.countDocuments({ status: 'occupied' });
  const pendingBills = await Order.countDocuments({ paymentStatus: 'pending', orderStatus: { $ne: 'Served' } });
  const ratings = await Review.aggregate([{ $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } }]);
  res.json({
    revenue: today.filter(o => o.paymentStatus === 'paid').reduce((sum, o) => sum + o.totalAmount, 0),
    orders: today.length, activeTables, pendingBills,
    rating: ratings[0]?.average || 0, ratingCount: ratings[0]?.count || 0
  });
});
app.post('/api/admin/clear-kitchen', auth(['admin']), async (req, res) => {
  const staleOrders = await Order.find({ orderStatus: { $in: kitchenActiveOrderStatuses } }).select('_id');
  const orderIds = staleOrders.map(order => order._id);
  let clearedCount = 0;
  if (orderIds.length) {
    const result = await Order.updateMany(
      { _id: { $in: orderIds }, orderStatus: { $in: kitchenActiveOrderStatuses } },
      { $set: { orderStatus: 'Served' } }
    );
    clearedCount = result.modifiedCount || 0;
  }
  io.emit('orders:updated', { reason: 'kitchen-cleared', clearedCount, orderIds: orderIds.map(String) });
  res.json({ clearedCount });
});
app.get('/api/admin/audit-logs', auth(['admin']), async (_req, res) => {
  res.json(await AuditLog.find().sort({ createdAt: -1 }).limit(50).lean());
});
app.get('/api/admin/dish-ratings', auth(['admin']), async (_req, res) => {
  const [dishes, satisfaction] = await Promise.all([
    Review.aggregate([
      { $unwind: '$dishRatings' },
      { $group: {
        _id: { menuItemId: '$dishRatings.menuItemId', name: '$dishRatings.name' },
        averageRating: { $avg: '$dishRatings.rating' },
        ratingCount: { $sum: 1 }
      } },
      { $project: {
        _id: 0,
        menuItemId: '$_id.menuItemId',
        name: '$_id.name',
        averageRating: { $round: ['$averageRating', 2] },
        ratingCount: 1
      } },
      { $sort: { averageRating: -1, ratingCount: -1, name: 1 } },
      { $limit: 10 }
    ]),
    Review.aggregate([
      { $group: { _id: null, averageRating: { $avg: '$rating' }, ratingCount: { $sum: 1 } } }
    ])
  ]);
  res.json({
    dishes,
    averageRating: Number(satisfaction[0]?.averageRating || 0),
    ratingCount: satisfaction[0]?.ratingCount || 0
  });
});
app.get('/api/admin/orders/export', auth(['admin']), async (_req, res) => {
  res.json(await Order.find().sort({ createdAt: -1 }).lean());
});
app.get('/api/admin/analytics', auth(['admin']), async (_req, res) => {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now).reduce((result, part) => {
    if (part.type !== 'literal') result[part.type] = Number(part.value);
    return result;
  }, {});
  const dayStart = new Date(Date.UTC(parts.year, parts.month - 1, parts.day) - (5.5 * 60 * 60 * 1000));
  const firstDay = new Date(dayStart.getTime() - (6 * 24 * 60 * 60 * 1000));
  const thirtyDaysAgo = new Date(now.getTime() - (30 * 24 * 60 * 60 * 1000));
  const [dailyRows, hourlyRows, dishRows] = await Promise.all([
    Order.aggregate([
      { $match: { createdAt: { $gte: firstDay } } },
      { $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
        revenue: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$totalAmount', 0] } },
        orderCount: { $sum: 1 }
      } }
    ]),
    Order.aggregate([
      { $match: { createdAt: { $gte: thirtyDaysAgo } } },
      { $group: {
        _id: { $hour: { date: '$createdAt', timezone: 'Asia/Kolkata' } },
        orderCount: { $sum: 1 }
      } }
    ]),
    Order.aggregate([
      { $unwind: '$items' },
      { $group: {
        _id: '$items.name',
        quantity: { $sum: '$items.quantity' },
        orders: { $addToSet: '$_id' },
        revenue: {
          $sum: {
            $cond: [
              { $eq: ['$paymentStatus', 'paid'] },
              { $multiply: [{ $ifNull: ['$items.price', 0] }, { $ifNull: ['$items.quantity', 0] }] },
              0
            ]
          }
        }
      } },
      { $project: { _id: 0, name: '$_id', quantity: 1, orderCount: { $size: '$orders' }, revenue: 1 } },
      { $sort: { quantity: -1, revenue: -1 } },
      { $limit: 5 }
    ])
  ]);
  const dailyByDate = new Map(dailyRows.map(row => [row._id, row]));
  const dailyRevenue = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(firstDay.getTime() + index * 24 * 60 * 60 * 1000);
    const key = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(date);
    const row = dailyByDate.get(key);
    return { date: key, revenue: row?.revenue || 0, orderCount: row?.orderCount || 0 };
  });
  const hourlyByHour = new Map(hourlyRows.map(row => [row._id, row.orderCount]));
  const hourlyOrders = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}:00`,
    orderCount: hourlyByHour.get(hour) || 0
  }));
  res.json({ dailyRevenue, hourlyOrders, topDishes: dishRows });
});
app.get('/api/admin/orders', auth(['admin', 'kitchen', 'waiter']), async (_req, res) => res.json(await Order.find().sort({ createdAt: -1 }).limit(100)));
app.get('/api/admin/menu', auth(['admin']), async (_req, res) => res.json(await MenuItem.find().sort({ category: 1, name: 1 })));
app.post('/api/admin/menu', auth(['admin']), async (req, res) => {
  const item = await MenuItem.create(req.body);
  await logStaffAction(req, {
    action: 'menu_item_created',
    target: item.name,
    details: `created menu item ${item.name}`
  });
  io.emit('menu:update');
  res.status(201).json(item);
});
app.patch('/api/admin/menu/:id/restock', auth(['admin']), async (req, res) => {
  const item = await MenuItem.findByIdAndUpdate(
    req.params.id,
    [{ $set: { stockCount: { $add: [{ $ifNull: ['$stockCount', 50] }, 20] } } }],
    { returnDocument: 'after' }
  );
  if (!item) return res.status(404).json({ message: 'Menu item not found' });
  io.emit('inventory:updated', [{ menuItemId: String(item._id), stockCount: item.stockCount }]);
  res.json(item);
});
app.put('/api/admin/menu/:id', auth(['admin']), async (req, res) => {
  const existing = await MenuItem.findById(req.params.id);
  if (!existing) return res.status(404).json({ message: 'Menu item not found' });
  const previousPrice = existing.price;
  const item = await MenuItem.findByIdAndUpdate(req.params.id, req.body, { returnDocument: 'after', runValidators: true });
  if (Object.prototype.hasOwnProperty.call(req.body, 'price') && Number(req.body.price) !== previousPrice) {
    await logStaffAction(req, {
      action: 'menu_price_updated',
      target: item.name,
      details: `updated ${item.name} price to ₹${item.price}`
    });
  }
  io.emit('menu:update');
  res.json(item);
});
app.delete('/api/admin/menu/:id', auth(['admin']), async (req, res) => {
  const item = await MenuItem.findByIdAndDelete(req.params.id);
  if (!item) return res.status(404).json({ message: 'Menu item not found' });
  await logStaffAction(req, {
    action: 'menu_item_deleted',
    target: item.name,
    details: `deleted menu item ${item.name}`
  });
  io.emit('menu:update');
  res.status(204).end();
});

app.get('/api/admin/tables', auth(['admin']), async (_req, res) => res.json(await Table.find().sort({ tableNumber: 1 })));
app.post('/api/admin/tables', auth(['admin']), async (req, res) => {
  const table = await Table.create(req.body);
  const origin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
  const url = `${origin}/table/${table.tableNumber.replace(/\D/g, '')}`;
  table.qrCodeUrl = await QRCode.toDataURL(url);
  await table.save(); res.status(201).json(table);
});
app.put('/api/admin/tables/:id', auth(['admin']), async (req, res) => {
  const table = await Table.findByIdAndUpdate(req.params.id, req.body, { returnDocument: 'after', runValidators: true });
  if (req.body.generateQr) {
    const origin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
    table.qrCodeUrl = await QRCode.toDataURL(`${origin}/table/${table.tableNumber.replace(/\D/g, '')}`);
    await table.save();
  }
  io.emit('tables:update'); res.json(table);
});
app.post('/api/admin/tables/:id/reset', auth(['admin', 'waiter']), async (req, res) => {
  const table = await Table.findById(req.params.id);
  if (!table) return res.status(404).json({ message: 'Table not found' });
  await clearTableSession(table, { staffInitiated: true });
  await logStaffAction(req, {
    action: 'table_cleared',
    target: table.tableNumber,
    details: `cleared ${table.tableNumber}`
  });
  res.json(table);
});

app.get('/api/admin/staff', auth(['admin']), async (_req, res) => res.json(await User.find({ role: { $in: ['kitchen', 'waiter'] } }).select('-passwordHash')));
app.post('/api/admin/staff', auth(['admin']), async (req, res) => {
  const { name, email, password, role } = req.body;
  if (!['kitchen', 'waiter'].includes(role)) return res.status(400).json({ message: 'Invalid staff role' });
  const staff = await User.create({ name, email: email.toLowerCase(), passwordHash: await bcrypt.hash(password, 10), role });
  res.status(201).json({ id: staff._id, name: staff.name, email: staff.email, role: staff.role });
});
app.delete('/api/admin/staff/:id', auth(['admin']), async (req, res) => { await User.findByIdAndDelete(req.params.id); res.status(204).end(); });

app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const statusCode = Number(error.statusCode || error.status) || 500;
  console.error('Unhandled API error:', error);
  res.status(statusCode).json({ message: error.message || 'Internal server error' });
});

io.on('connection', socket => {
  socket.on('cart:join', async (payload = {}, acknowledge) => {
    try {
      const { tableNumber, pin } = payload;
      const table = await Table.findOne({ ...tableNumberQuery(String(tableNumber || '')), tablePin: String(pin || '') });
      if (!table) {
        acknowledge?.({ ok: false, message: 'Invalid table PIN' });
        return;
      }

      if (socket.data.cartRoom) socket.leave(socket.data.cartRoom);
      const room = `table:${table.tableNumber}`;
      await socket.join(room);
      socket.data.cartRoom = room;
      socket.data.cartTableNumber = table.tableNumber;
      const connectedGuests = io.sockets.adapter.rooms.get(room)?.size || 1;
      const requestedName = typeof payload.nickname === 'string' ? payload.nickname.trim().slice(0, 40) : '';
      socket.data.guestNickname = requestedName || `Guest ${connectedGuests}`;
      const cart = tableCarts[table.tableNumber] || { items: [], updatedBy: null };
      socket.emit('cart:sync', cart);
      acknowledge?.({ ok: true, guestNickname: socket.data.guestNickname, guestNumber: connectedGuests, cart });
    } catch (error) {
      console.error('Unable to join shared table cart:', error);
      acknowledge?.({ ok: false, message: 'Unable to join the shared cart. Please try again.' });
    }
  });

  socket.on('cart:update', (payload = {}, acknowledge) => {
    const tableNumber = String(payload.tableNumber || '');
    const room = `table:${tableNumber}`;
    if (!socket.data.cartRoom || socket.data.cartRoom !== room || !Array.isArray(payload.items)) {
      acknowledge?.({ ok: false, message: 'Join this table with its PIN before updating the shared cart.' });
      return;
    }

    const currentItems = tableCarts[tableNumber]?.items || [];
    const previousById = new Map(currentItems.map(item => [String(item._id), item]));
    const items = payload.items
      .filter(item => item && typeof item._id === 'string' && Number.isInteger(item.quantity) && item.quantity > 0)
      .map(item => {
        const previous = previousById.get(item._id);
        return {
          ...item,
          addedBy: previous?.addedBy || socket.data.guestNickname
        };
      });
    const cart = { items, updatedBy: socket.data.guestNickname };
    tableCarts[tableNumber] = cart;
    io.to(room).emit('cart:sync', cart);
    acknowledge?.({ ok: true });
  });

  socket.on('cart:leave', () => {
    if (socket.data.cartRoom) socket.leave(socket.data.cartRoom);
    delete socket.data.cartRoom;
    delete socket.data.cartTableNumber;
    delete socket.data.guestNickname;
  });

  socket.on('disconnect', () => {});
});

mongoose.connect(process.env.MONGODB_URI).then(() => {
  const port = process.env.PORT || 5000;
  server.listen(port, () => console.log(`Smart QR server listening on http://localhost:${port}`));
}).catch(error => { console.error('MongoDB connection failed:', error.message); process.exit(1); });
