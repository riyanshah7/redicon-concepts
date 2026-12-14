# Redicon Concepts — Sports Equipment E-Commerce Platform

Full-stack e-commerce storefront and Admin Operations Portal for **Redicon Concepts (Mumbai, Maharashtra, India)** built with **Vanilla HTML5, CSS3, ES6+ JavaScript**, **Node.js + Express**, and **PostgreSQL (Cloud SQL / Neon compatible)** via **Drizzle ORM**.

## Features Implemented
- **Storefront**: Net World Sports-inspired navigation, announcement bar, sports category Mega Menu, live search autocomplete, Shop with multi-facet sidebar filters & sorting, Individual Product Details with image zoom, specifications, verified-purchase reviews, and Schema.org Product JSON-LD.
- **Strict AI Product Finder**: Two-stage natural-language query parser + deterministic PostgreSQL attribute filters (`product_attributes`). Never returns unrelated equipment when requirements do not match.
- **Floating "May I Help You?" Chatbot**: Rule-based FAQ + live catalogue lookup without any paid AI API dependency.
- **Cart, Checkout & Razorpay Verification**: Persistent DB-backed cart for signed-in accounts, `localStorage` cart with automatic merge for guests, GSTIN invoicing fields, and server-verified Razorpay Checkout + Webhook handler.
- **Notifications**: Nodemailer SMTP email alerts (customer confirmation + `rediconconcepts@gmail.com` admin notifications + review moderation alerts), free click-to-WhatsApp (`wa.me`) order links, and optional non-blocking SMS audit logs.
- **Role-Protected Admin Dashboard (`/admin`)**: KPIs, Product CRUD + image upload, Category/Subcategory CRUD, 6-status Order & Tracking management, Review moderation, Customer directory, and Banner/Logo/Policy CMS.

## Free-Tier Services & Honest Limitations
1. **Hosting & Database**: Runs at ₹0 on AI Studio Cloud SQL Developer Edition (scale-to-zero) or Neon PostgreSQL free tier + free-tier Node.js hosting, subject to free-tier compute/storage quotas.
2. **Razorpay Payments**: Integration is free, and Test Mode runs at ₹0. Live UPI/Card/NetBanking processing incurs standard Razorpay transaction charges (~2% + GST).
3. **Email (SMTP)**: Free tiers (e.g., Gmail App Password or Brevo free tier) enforce daily send limits (~300 emails/day).
4. **WhatsApp**: Pre-filled `wa.me` click-to-chat order links are completely free; automated official WhatsApp Business API template messages incur Meta per-conversation fees.
5. **SMS & Custom Domain**: DLT-registered Indian SMS gateways and `.in`/`.com` custom domains require paid provider plans and are not required for checkout.

## Environment Setup
Copy `.env.example` to `.env` and populate your Cloud SQL / PostgreSQL credentials, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `SMTP_*` variables.
