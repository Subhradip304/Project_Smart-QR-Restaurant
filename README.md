# 🍽️ Smart QR Restaurant Ordering & Management System

<div align="center">

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=25&pause=1000&color=36BCF7&center=true&vCenter=true&width=750&lines=Welcome+to+Smart+QR+Restaurant;Scan+%E2%80%A2+Explore+%E2%80%A2+Order+%E2%80%A2+Enjoy;Smart+Ordering+for+Modern+Restaurants" alt="Animated Project Introduction" />

### A Smart, Contactless Restaurant Ordering & Management Platform

Manage restaurant operations digitally — from customer ordering to kitchen workflows and staff management.

<br/>

![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-010101?style=for-the-badge&logo=socketdotio&logoColor=white)

</div>

---

## 📌 About the Project

**Smart QR Restaurant Ordering & Management System** is a full-stack web application designed to make restaurant operations faster, easier, and more efficient.

Customers can scan a QR code placed on their table, browse the digital menu, customize dishes, add multiple items to their cart, and place orders without waiting for a waiter to take them manually.

At the same time, restaurant staff can manage incoming orders, prepare food, respond to customer assistance requests, track payments, and monitor restaurant activities through dedicated dashboards.

The system uses real-time communication to keep customers, kitchen staff, and waiters updated about order progress.

### 🎯 Project Objectives

- Provide a convenient and contactless food-ordering experience.
- Reduce manual ordering and communication errors.
- Improve coordination between customers, kitchen staff, and waiters.
- Track orders and table activities in real time.
- Simplify restaurant administration and reporting.

---

## ✨ Key Features

### 👨‍🍳 1. Customer Ordering System

- Scan a table QR code to open the digital restaurant menu.
- Browse available dishes and food categories.
- Search for dishes easily.
- View dish details, prices, and availability.
- Add multiple dishes to the shopping cart.
- Customize orders and add special instructions.
- Apply available promotional discount codes.
- Select an available payment method.
- Place orders directly from the table.
- Track order progress in real time.
- Request waiter assistance.
- Use shared cart functionality.
- Submit food reviews and ratings.
- Receive WhatsApp order updates when configured.

### 🔥 2. Kitchen Dashboard

- View incoming customer orders in real time.
- Check table numbers and ordered dishes.
- Read customer instructions and special requests.
- Update individual item preparation status.
- Manage order preparation workflow.
- Receive sound notifications for new orders.
- Print Kitchen Order Tickets (KOT).

### 🛎️ 3. Waiter Dashboard

- View restaurant table activity.
- Monitor customer assistance requests.
- Check pending bills.
- View order and payment information.
- Mark payments as received.
- Reset table sessions when appropriate.

### 👑 4. Admin Dashboard

- Monitor restaurant activities.
- View revenue and order summaries.
- Track active tables and pending bills.
- Manage food items and menu categories.
- Manage food availability and stock.
- Generate and manage table QR codes.
- Manage restaurant staff.
- View sales analytics and popular dishes.
- Export reports as CSV files.
- Review audit logs.

### ⚡ 5. Real-Time Communication

The application uses **Socket.IO** to communicate between customers, kitchen staff, and waiters.

- New orders appear in the kitchen dashboard.
- Order status changes can be reflected for customers.
- Waiter assistance requests are communicated to staff.
- Restaurant dashboards stay updated without manually refreshing the page.

### 💳 6. Payment & Offers

- Supports payment method selection.
- Includes cash-at-table and pay-at-counter options.
- Includes an online payment option in the ordering flow.
- Supports promotional discount codes.
- Calculates GST with CGST and SGST components.

**Payment integration note:** A live payment gateway such as Razorpay is not currently verified as integrated. The online payment option should not be treated as proof of a successful online transaction.

---

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| React 19 | Frontend user interface |
| TypeScript | Type-safe development |
| Vite | Frontend development and build tool |
| Tailwind CSS | Styling and responsive design |
| Node.js | Backend runtime |
| Express.js | REST API development |
| MongoDB | Database |
| Mongoose | Database modelling |
| Socket.IO | Real-time communication |
| JWT | Authentication |
| bcryptjs | Password hashing |
| Google OAuth | Google authentication |
| Recharts | Analytics and charts |
| jsPDF | PDF generation |
| QR Code Libraries | QR code generation |
| Lucide React | Icons |

---

## 🏗️ System Architecture

The application follows a full-stack client-server architecture.

```text
                 CUSTOMER
                    |
               Scan QR Code
                    |
                    v
             React Frontend
                    |
                    v
              Express API
                    |
                    v
             MongoDB Database
                    |
                    v
               Socket.IO
                    |
          +---------+---------+
          |                   |
          v                   v
     Kitchen Dashboard   Waiter Dashboard
          |                   |
          +---------+---------+
                    |
                    v
            Order Status Updates
                    |
                    v
                 CUSTOMER

              ADMIN DASHBOARD
                    |
                    v
          Restaurant Management
```

---

## 📂 Project Structure

```text
Project_Smart-QR-Restaurant/
│
├── client/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── context/
│   │   ├── hooks/
│   │   ├── assets/
│   │   ├── App.tsx
│   │   └── main.tsx
│   │
│   ├── .env.example
│   └── package.json
│
├── server/
│   ├── models/
│   ├── routes/
│   ├── middleware/
│   ├── config/
│   ├── index.js
│   ├── seed.js
│   ├── .env.example
│   └── package.json
│
└── README.md
```

*This is a simplified view of the main project structure. Some supporting files and folders are omitted.*

---

## 🚀 Getting Started

Follow these instructions to run the project on your local machine.

### 📋 Prerequisites

Make sure you have installed:

- [Node.js](https://nodejs.org/) (version 18 or above)
- [MongoDB Community Server](https://www.mongodb.com/try/download/community) or a MongoDB Atlas connection string
- npm (comes with Node.js)
- [Git](https://git-scm.com/)
- A code editor such as [Visual Studio Code](https://code.visualstudio.com/)

### 1️⃣ Clone the Repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
cd Project_Smart-QR-Restaurant
```

### 2️⃣ Start the Frontend

Open your first terminal:

```bash
cd client
cp .env.example .env
npm install
npm run dev
```

### 3️⃣ Start the Backend

Open a second terminal:

```bash
cd server
cp .env.example .env
npm install
npm run seed
npm run dev
```

Configure the environment variables in both `.env` files before starting the application. Make sure MongoDB is running and the backend uses the correct database connection string.

### 4️⃣ Open the Application

Visit the following URL in your browser:

**http://localhost:5173**

🎉 Your Smart QR Restaurant application is now running locally!

---

## 🔐 Demo Login Credentials

Use the following sample accounts to access the staff dashboards.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@restaurant.com` | `Admin@123` |
| Kitchen | `kitchen@restaurant.com` | `Kitchen@123` |
| Waiter | `waiter@restaurant.com` | `Waiter@123` |

### 🍽️ Customer Table Access

Customers can access their table-specific ordering pages using these URLs.

| Table | Customer URL | PIN |
|---|---|---|
| Table 1 | `/table/1` | `1000` |
| Table 2 | `/table/2` | `1137` |
| Table 3 | `/table/3` | `1274` |
| Table 4 | `/table/4` | `1411` |
| Table 5 | `/table/5` | `1548` |
| Table 6 | `/table/6` | `1685` |

Example customer URL:

```text
http://localhost:5173/table/1
```

> **Note:** These are development credentials for testing. Change the default passwords and secure the application before production deployment.

---

## 💰 Currency & Tax

The project uses Indian Rupees (₹) for restaurant pricing.

The configured GST calculation is:

| Tax Component | Rate |
|---|---:|
| CGST | 2.5% |
| SGST | 2.5% |
| **Total GST** | **5%** |

The application also includes sample promotional offers and discount functionality.

---

## 🔌 Optional Integrations

Some features require external credentials and configuration.

- **Google OAuth:** Configure a Google OAuth client ID.
- **WhatsApp:** Configure the required Meta WhatsApp API or Twilio credentials.
- **MongoDB Atlas:** Use an Atlas connection string instead of a local MongoDB URI if desired.

These integrations may not work until valid credentials and provider-side settings are supplied.

---

## 🔒 Security Notes

Before publishing or deploying this project:

- Never upload actual `.env` files.
- Never expose MongoDB credentials, JWT secrets, or API tokens.
- Keep `.env.example` files with placeholder values only.
- Change demo passwords and admin invite codes.
- Use strong production secrets.
- Configure appropriate CORS origins.
- Use HTTPS in production.
- Configure real payment verification before accepting online payments.

---

## 🌱 Future Improvements

Potential enhancements for future versions include:

- [ ] Full Razorpay payment gateway integration.
- [ ] Payment verification and secure transaction tracking.
- [ ] Customer order history and downloadable invoices.
- [ ] Advanced restaurant sales reports.
- [ ] Multi-restaurant support.
- [ ] Improved mobile and tablet experience.
- [ ] Push notifications.
- [ ] More advanced inventory management.
- [ ] Automated testing and deployment.

---

## 🎓 Project Purpose

This project demonstrates how modern web technologies can be combined to build a practical restaurant management solution.

It brings together frontend development, backend API development, database management, authentication, QR code functionality, and real-time communication in one full-stack application.

It is also a practical example of how digital systems can improve everyday restaurant operations and customer experience.

---

## 👨‍💻 Author

**Subhradip Mandal**

Computer Science & Engineering Student

Interested in Full-Stack Development, Java, and modern web technologies.

---

## ⭐ Support

If you find this project interesting or useful, consider giving it a ⭐ on GitHub!

<div align="center">

### 🍽️ Scan. Order. Enjoy.

**Making restaurant ordering smarter, faster, and simpler.**

</div>
## 👨‍💻 About the Developer

**Subhradip Mandal**

Computer Science & Engineering Student | Aspiring Full-Stack Developer

Passionate about building modern web applications, exploring new technologies, and solving real-world problems through software development.

📧 **Email:** msubhradip4@gmail.com

💻 **GitHub:** [Subhradip304](https://github.com/Subhradip304)

🔗 **LinkedIn:** [Connect with me](https://www.linkedin.com/in/subhradip-mandal-25774628a/)

---

<div align="center">

**Thanks for visiting my project!**

⭐ If you like this project, don't forget to give it a star on GitHub.

🍽️ *Scan. Order. Enjoy.*

</div>
