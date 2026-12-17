require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { User, MenuItem, Table } = require('./models');

const users = [
  ['Admin', 'admin@restaurant.com', 'Admin@123', 'admin'],
  ['Kitchen', 'kitchen@restaurant.com', 'Kitchen@123', 'kitchen'],
  ['Waiter', 'waiter@restaurant.com', 'Waiter@123', 'waiter']
];
const dishes = [
  ['Paneer Tikka', 'Char-grilled cottage cheese with peppers and aromatic spices', 'Starters', 280, true, 'https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?w=800', 12],
  ['Chicken 65', 'Crispy South Indian spicy chicken bites', 'Starters', 320, false, 'https://images.unsplash.com/photo-1626645738196-c2a7c87a8f16?w=800', 15],
  ['Creamy Tomato Soup', 'Velvety tomato soup with herbs and cream', 'Starters', 180, true, 'https://images.unsplash.com/photo-1547592180-85f173990554?w=800', 10],
  ['Butter Chicken', 'Tandoori chicken in smooth tomato butter gravy', 'Main Course', 420, false, 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?w=800', 25],
  ['Palak Paneer', 'Paneer cubes cooked in spiced spinach gravy', 'Main Course', 360, true, 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?w=800', 20],
  ['Hyderabadi Biryani', 'Fragrant basmati rice with tender chicken and saffron', 'Main Course', 390, false, 'https://images.unsplash.com/photo-1563379926898-05f4575a45d8?w=800', 30],
  ['Masala Lemonade', 'Fresh lemon drink with mint and roasted cumin', 'Beverages', 140, true, 'https://images.unsplash.com/photo-1523677011781-c91d1bbe2f9d?w=800', 5],
  ['Cold Coffee', 'Creamy chilled coffee with vanilla ice cream', 'Beverages', 180, true, 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?w=800', 7],
  ['Chocolate Brownie', 'Warm chocolate brownie with fudge sauce', 'Desserts', 220, true, 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=800', 12],
  ['Kulfi Falooda', 'Traditional Indian ice cream with rose vermicelli', 'Desserts', 210, true, 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?w=800', 8]
];
const dishTags = {
  'Paneer Tikka': ['spicy', "chef's special"],
  'Chicken 65': ['spicy', "chef's special"],
  'Butter Chicken': ['spicy', "chef's special"],
  'Palak Paneer': ["chef's special"],
  'Hyderabadi Biryani': ['spicy', "chef's special"]
};

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  await Promise.all([User.deleteMany({}), MenuItem.deleteMany({}), Table.deleteMany({})]);
  for (const [name, email, password, role] of users) {
    await User.create({ name, email, passwordHash: await bcrypt.hash(password, 10), role });
  }
  await Table.insertMany(Array.from({ length: 6 }, (_, i) => ({
    tableNumber: `Table ${i + 1}`, tablePin: String(1000 + i * 137), status: 'available',
    qrCodeUrl: '', wifiSsid: 'SmartDine_WiFi', wifiPassword: 'Dine@2026'
  })));
  await MenuItem.insertMany(dishes.map(([name, description, category, price, isVeg, imageUrl, prepTimeMinutes]) => ({
    name, description, category, price, isVeg, imageUrl, prepTimeMinutes, inStock: true, stockCount: 50,
    tags: dishTags[name] || [], isChefSpecial: (dishTags[name] || []).includes("chef's special"),
    customizations: [
      { name: 'Spice Level', options: [{ label: 'Mild', extraPrice: 0 }, { label: 'Medium', extraPrice: 0 }, { label: 'Spicy', extraPrice: 0 }] },
      { name: 'Add-ons', options: [{ label: 'Extra Cheese', extraPrice: 60 }, { label: 'Extra Sauce', extraPrice: 30 }] }
    ]
  })));
  console.log('Seed complete: 3 staff, 6 tables, 10 menu items');
  await mongoose.disconnect();
})();
