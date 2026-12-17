# Smart QR Restaurant Ordering & Management System

A complete MERN full-stack application with customer table ordering, staff authentication, kitchen operations, waiter alerts, and an owner dashboard.

## Prerequisites

- Node.js 18+
- MongoDB running locally or a MongoDB Atlas connection string

## Setup

```bash
cd client
cp .env.example .env
npm install
npm run dev
```

In a second terminal:

```bash
cd server
cp .env.example .env
npm install
npm run seed
npm run dev
```

Open `http://localhost:5173`.

## Demo Accounts

- Admin: `admin@restaurant.com` / `Admin@123`
- Kitchen: `kitchen@restaurant.com` / `Kitchen@123`
- Waiter: `waiter@restaurant.com` / `Waiter@123`

Customer URLs: `/table/1` through `/table/6`. Seed PINs are `1000`, `1137`, `1274`, `1411`, `1548`, and `1685`.
