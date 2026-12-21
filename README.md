# 🛍️ TarzoSphere – AI-Powered E-Commerce Platform

**TarzoSphere** is a modern e-commerce platform designed to provide a smooth, intelligent, and secure online shopping experience. It combines modern web technologies with AI-powered shopping features to make product discovery and purchasing easier.

## 🚀 Features

### 🛒 E-Commerce Features
- User Registration and Login
- User Authentication
- Product Listing and Details
- Product Search
- Shopping Cart Management
- Wishlist Management
- Checkout System
- Order Management

### 🤖 AI-Powered Features
- AI Shopping Assistant
- Smart Product Recommendations
- Intelligent Product Search
- AI Product Description
- Customer Review Analysis

### 💳 Payment Integration
- Razorpay Payment Gateway
- UPI Payments
- Debit and Credit Cards
- Secure Payment Verification

*Payment features are subject to gateway activation and implementation.*

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| React.js | Frontend |
| JavaScript | Application Logic |
| HTML5 & CSS3 | UI Design |
| Java | Backend |
| Spring Boot | Backend Framework |
| MySQL | Database |
| Gemini API | AI Features |
| Razorpay | Payment Gateway |
| Git & GitHub | Version Control |

## 📁 Project Structure

```text
TarzoSphere/
│
├── src/
├── public/
├── server/
├── server.ts
├── index.html
├── package.json
├── vite.config.ts
├── firestore.rules
├── firebase-blueprint.json
│
├── backend/
│   ├── src/
│   └── pom.xml
│
├── .env.example
├── README.md
└── .gitignore
```

## ⚙️ Installation and Setup

### 1. Clone Repository

```bash
git clone YOUR_REPOSITORY_URL
cd TarzoSphere
```

### 2. Frontend Setup

```bash
npm install
npm run dev
```

### 3. Backend Setup

Open the `backend/` project in your IDE and configure:

- Java
- Spring Boot
- MySQL database
- Required environment variables

Run the Spring Boot application.

## 🔐 Environment Variables

Keep sensitive API keys and passwords outside GitHub.

Example:

```env
GEMINI_API_KEY=your_api_key
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
DB_URL=your_database_url
DB_USERNAME=your_username
DB_PASSWORD=your_password
```

Never commit real credentials to GitHub.

Set the Razorpay variables only in the payment backend’s runtime environment. Do not
prefix the secret or webhook secret with `VITE_`. Checkout already receives the
public key ID from the payment API; it does not require a build-time key.
The static Netlify deploy does not run the Express payment API in `server.ts`.

## 🔄 Project Updates

| Version | Updates |
|---|---|
| v1.0 | Initial e-commerce project |
| v1.1 | Razorpay payment integration |
| v1.2 | AI shopping assistant improvements |
| v1.3 | Performance and security enhancements |

## 🎯 Project Goal

To build a modern, scalable, and intelligent e-commerce platform that combines online shopping, AI-powered assistance, personalized recommendations, and secure payment processing.

## 📝 Commit Conventions

This project uses [Conventional Commits](./CONTRIBUTING.md). Each commit must accurately describe the actual change (for example, `feat: add AI shopping assistant`, `fix: improve product loading`, or `docs: update project README`) instead of repeating generic placeholder messages.

## 👨‍💻 Developer

**TarzoSphere**

Developed as a full-stack e-commerce project using modern web technologies.

---

⭐ If you find this project interesting, consider giving it a star!
