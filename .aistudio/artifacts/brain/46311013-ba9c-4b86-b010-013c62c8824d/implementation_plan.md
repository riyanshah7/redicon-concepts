# Redicon Concepts — Sports Equipment E-Commerce Platform

A full-stack sports equipment e-commerce platform for **Redicon Concepts (Mumbai, India)**, modeled on the structured, conversion-focused storefront experience of Net World Sports while powered by a Cloud SQL PostgreSQL backend, strict attribute-verified AI Product Finder, Razorpay payment verification, and a role-protected Admin Dashboard.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> **Pending Brand & Inventory Assets**: Please upload the official **Redicon Concepts logo** and your **product catalogue** (photographs, prices in ₹, SKUs, and technical specifications) in chat before we finalize branding and inventory. Once the logo is uploaded, we will extract its exact primary, secondary, and accent colors into our CSS design tokens. Any initial catalogue rows added prior to your upload will be strictly marked as demonstration data and never presented as live company inventory.

- **Confirmed Decision 1 — Logo & Catalogue**: You will upload the official Redicon Concepts logo and product catalogue in chat; we will hold off on finalizing brand colors and live inventory until those assets are reviewed.
- **Confirmed Decision 2 — Database Engine**: Provision **built-in Cloud SQL (PostgreSQL)** in AI Studio via Drizzle ORM (`drizzle-orm/pg-core`) alongside Firebase Authentication for secure customer and admin sessions, while maintaining a clean relational SQL schema export for portability.
- **Confirmed Decision 3 — Frontend Stack**: Build with **Vanilla HTML5, CSS3 (Grid & Flexbox), and ES6+ JavaScript** served directly by **Node.js + Express** on port 3000, avoiding heavy frontend frameworks for fast page loads and beginner-friendly maintainability.
- **Confirmed Decision 4 — Payments & Notifications**: Wire **Razorpay (Test Mode)** with server-side signature/webhook verification, **SMTP / free-tier email alerts** (customer confirmations + `rediconconcepts@gmail.com` admin notifications), and **click-to-WhatsApp** (`wa.me`) order & support links, with an optional SMS integration hook that never blocks checkout.

---

### 1. Overview & Core Concept

- **What It Does**: Delivers a complete sports equipment storefront and operations platform covering multi-category browsing, live search suggestions, strict natural-language product matching, persistent cart and GST-ready checkout, customer account management, verified-purchase product reviews, a floating FAQ chatbot, and a full Admin CMS/OMS dashboard.
- **Target Audience / Persona**:
  - *B2C Athletes, Coaches & Fitness Enthusiasts* across India looking for reliable cricket, football, basketball, badminton, athletics, and gym equipment.
  - *B2B Institutions* (schools, clubs, academies, housing societies, municipal grounds) ordering sports flooring, infrastructure, scoreboards, and bulk gear with optional GST invoicing.
  - *Redicon Concepts Administrators* managing categories, SKUs, specifications, orders, tracking, reviews, and promotional banners without editing code.
- **Key Value**: Combines the clean, high-trust merchandising clarity of an international sports retailer with deterministic database-enforced AI product discovery and zero recurring software costs.

---

### 2. User Experience & Visual Design

- **Key User Flows**:
  1. *Discovery & Mega-Menu Browsing*: Visitor lands on the homepage → sees slim promotional announcement bar (≤40px) → browses by Sport via the hover/click Mega Menu or 4:3 featured category cards → enters Shop with live multi-facet sidebar filters (Category, Sport, Price Range, Brand, Availability, Rating, New/Bestseller) and sorting.
  2. *Strict AI Product Finder*: Visitor selects "AI Product Finder" from the header or homepage CTA → enters a plain-English requirement (e.g., *"portable basketball stand suitable for outdoor practice"*) → receives only database-verified items meeting every extracted constraint (with match rationale), or an explicit zero-fabrication message if none qualify.
  3. *Product Detail & Purchase*: Visitor opens a PDP → inspects multi-image gallery with zoom, SKU, ₹ pricing, discount %, live stock, technical specifications, dimensions, materials, applications, delivery/return policy, and verified-purchase reviews → clicks *Add to Cart* (updates live header count + slide-over feedback) or *Buy Now*.
  4. *Cart & Verified Checkout*: Visitor reviews persistent cart (DB-backed when signed in, `localStorage` for guests with auto-merge on login), applies coupon codes, enters delivery & optional GST details, and completes payment via Razorpay Checkout (with server-side verification) or admin-approved Cash on Delivery → receives order confirmation screen, email alert, and pre-filled WhatsApp summary link.
  5. *Admin Operations*: Authenticated admin signs into the protected Admin Portal → monitors KPIs (revenue, orders, customers, pending items) → creates/edits products with multi-image uploads and structured attributes → updates order statuses (`Pending` → `Confirmed` → `Processing` → `Dispatched` → `Delivered` / `Cancelled`) and moderates reviews.

- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Athletic precision meets clean industrial catalog clarity—confident, structured, high-contrast retail layouts with zero visual clutter or generic gradient gimmicks.
  - *Color Palette & Mood* *(Provisional neutral tokens until official logo is uploaded and sampled)*:
    - `--background` (60% Dominant Canvas): `#FFFFFF` primary canvas and `#F6F7F9` subtle section alternation.
    - `--surface` / `--ink` (30% Structural Surfaces): `#0F172A` deep athletic slate for header/footer anchors, `#E2E8F0` hairline borders, `#475569` muted metadata.
    - `--primary` / `--accent` (10% Action Budget): To be bound directly to the Redicon Concepts logo's extracted primary and accent hues (provisionally crisp crimson `#C81E1E` for primary purchase CTAs and `#0F172A` secondary buttons).
  - *Typography & Hierarchy*:
    - *Display Face*: `Barlow Condensed` (SemiBold 600 / Bold 700, `text-wrap: balance`) for bold athletic section titles and hero headlines (`clamp(2.25rem, 4vw, 3.75rem)`).
    - *Body Prose*: `Plus Jakarta Sans` (Regular 400 / SemiBold 600, 15px–16px, 1.5–1.6 line-height) for crisp specification tables, descriptions, and navigation.
    - *Data & Pricing*: `JetBrains Mono` / tabular numerals (`font-variant-numeric: tabular-nums`) for all ₹ prices, discount percentages, SKUs, dimensions, and admin metrics.
  - *Component Styling & Layout*:
    - Strict single-row Top Bar Contract (`Logo — 4–5 concise single-line links + Mega Menu trigger — Search, Account, Wishlist, Cart`), paired with a slim ≤40px announcement bar.
    - Uniform 4:3 product cards (`gap-6`) with neutral studio backgrounds, clean unboxed metadata (`·` / `/` separators, zero pill badge clutter), single-level subtle border/shadow, and aligned ₹ price baselines.
    - Sticky left gallery + sticky right purchase module on Product Detail Pages; mobile-first bottom action bar within the 15% mobile sticky height cap.

- **Interactive Feedback & Motion**:
  - Snappy 120–180ms `transform` / `opacity` hover transitions (`2px` card lift, subtle underline reveals, smooth mega-menu and slide-over cart drawer).
  - Non-blocking toast notifications for cart additions, wishlist toggles, and coupon validation; explicit loading skeletons and empty/error states on all dynamic views.
  - Floating bottom-right *"May I Help You?"* chatbot widget accessible across all pages without obscuring mobile checkout actions.

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Vanilla HTML/CSS/JS + Express Architecture**:
  - *Chosen Approach*: Server-rendered/static multi-page HTML storefront (`index`, `shop`, `product`, `cart`, `checkout`, `account`, `orders`, `wishlist`, `ai-finder`, `about`, `contact`, `policies`, and `admin/*`) served by Express with modular ES6 JavaScript consuming REST `/api/*` endpoints.
  - *Why*: Matches your explicit stack preference, keeps bundle overhead near zero for fast mobile loading in India, maximizes SEO crawlability, and remains easy for any developer to maintain.
  - *Alternatives Considered*: React SPA with Vite (rejected per your explicit Vanilla HTML/CSS/JS choice).

- **Decision 2 — Cloud SQL PostgreSQL + Firebase Auth in AI Studio**:
  - *Chosen Approach*: Provision AI Studio's managed Cloud SQL (PostgreSQL) via Drizzle ORM (`SQL_HOST` Unix socket, `pg.Pool`) with Firebase Auth token verification on protected routes, plus a standalone SQL schema export compatible with Neon PostgreSQL.
  - *Why*: Cloud SQL gives instant hosted PostgreSQL right inside this workspace with zero external account setup, while keeping standard PostgreSQL SQL/Drizzle queries portable to Neon if ever migrated.
  - *Alternatives Considered*: Manual Neon connection strings (requires external provisioning and credentials).

- **Decision 3 — Deterministic Two-Stage AI Product Finder**:
  - *Chosen Approach*: Parse user intent with a lightweight JavaScript attribute/synonym extractor (sport, category, portability, indoor/outdoor, material, dimensions, price ceiling), then run strict parameterized PostgreSQL queries against `products`, `categories`, `product_specifications`, and `product_attributes`.
  - *Why*: Guarantees zero hallucinated products and zero unrelated fallback clutter—a portable basketball stand query will never return fixed poles or cricket gear. Operates 100% free with no paid LLM dependency.
  - *Alternatives Considered*: Vector/embedding similarity alone (rejected because fuzzy similarity risks surfacing ineligible products).

- **Decision 4 — Zero-Cost Service Strategy & Honest Third-Party Limits**:
  - *Chosen Approach*: Keep core infrastructure ₹0 using free-tier PostgreSQL, Express static hosting, rule-based JS chatbot, and `wa.me` click-to-WhatsApp links, while integrating official Razorpay test mode and SMTP email alerts via environment variables.
  - *Important Limitations*:
    - **Razorpay**: Integration is free, but live UPI/Card/NetBanking transactions incur standard Razorpay gateway fees (~2% + GST) once activated.
    - **Email & WhatsApp**: Free SMTP relays (e.g., Gmail App Password or Brevo free tier) have daily send caps (~300/day). Official WhatsApp Business API template messages carry per-conversation Meta fees, so free `wa.me` pre-filled order summaries serve as the zero-cost primary/fallback channel.
    - **SMS & Custom Domain**: No reliable permanently free Indian DLT-compliant SMS gateway exists, so SMS is implemented as an optional, non-blocking provider hook; custom `.in`/`.com` domains also carry annual registrar fees.

---

### 4. Technical Architecture & Data Strategy

- **System & Component Architecture**:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    BROWSER (Vanilla HTML5 / CSS3 / ES6+)                │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  │
│  │ Storefront   │  │ Shop, PDP &  │  │ Cart, Auth & │  │ Admin       │  │
│  │ & Mega Menu  │  │ AI Finder    │  │ Checkout     │  │ Dashboard   │  │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └──────┬──────┘  │
│         │                 │                 │                 │         │
│  ┌──────┴─────────────────┴─────────────────┴─────────────────┴──────┐  │
│  │  Shared Client Core (API Client · Cart Sync · Chatbot · Auth SDK) │  │
│  └──────────────────────────────┬────────────────────────────────────┘  │
└─────────────────────────────────┼───────────────────────────────────────┘
                                  │ HTTPS / JSON + Bearer ID Token
┌─────────────────────────────────┼───────────────────────────────────────┐
│                     NODE.JS + EXPRESS SERVER (:3000)                    │
│  ┌──────────────────────┐  ┌────┴──────────────────┐  ┌──────────────┐  │
│  │ Auth & RBAC Guard    │  │ Storefront & Catalog  │  │ Admin CMS &  │  │
│  │ (Firebase Admin +    │  │ APIs + Strict AI      │  │ Order APIs   │  │
│  │  Admin Role Check)   │  │ Product Finder Engine │  │ (Protected)  │  │
│  └──────────┬───────────┘  └───────────┬───────────┘  └──────┬───────┘  │
│             │                          │                     │          │
│  ┌──────────┴──────────────────────────┴─────────────────────┴───────┐  │
│  │  Service Integrations: Razorpay Verify · Nodemailer SMTP ·        │  │
│  │  Click-to-WhatsApp Builder · Notification Logger · Rate Limiter   │  │
│  └──────────────────────────────┬────────────────────────────────────┘  │
└─────────────────────────────────┼───────────────────────────────────────┘
                                  │ Drizzle ORM (pg.Pool / Unix Socket)
┌─────────────────────────────────┼───────────────────────────────────────┐
│                     CLOUD SQL (POSTGRESQL) DATABASE                     │
│  users · admin_users · categories · products · product_images ·         │
│  product_specifications · product_attributes · carts · cart_items ·     │
│  addresses · orders · order_items · payments · order_status_history ·   │
│  reviews · wishlists · coupons · notifications · chatbot_faqs · cms     │
└─────────────────────────────────────────────────────────────────────────┘
```

- **Data Model & State**:
  - *Catalog Domain*: `categories` (self-referencing parent/subcategory tree, image, sort order) → `products` (SKU, slug, title, description, price, discount_price, stock_qty, is_featured, is_bestseller, is_new_arrival, active flag) → `product_images` (ordered gallery URLs + primary flag), `product_specifications` (structured key/value technical specs, dimensions, materials), and `product_attributes` (normalized boolean/enum attributes such as `is_portable`, `environment: outdoor|indoor|both`, `sport`, `skill_level` used by the strict AI Finder).
  - *Customer & Cart Domain*: `users` (linked via Firebase `uid` + profile/phone), `addresses` (delivery addresses + optional GSTIN/company name), `carts` & `cart_items` (database-persisted for logged-in users, merged seamlessly from guest `localStorage` cart on login), `wishlists` & `wishlist_items`.
  - *Orders, Payments & Notifications*: `orders` (order number, totals, shipping, tax, coupon discount, GST metadata, status enum, tracking info) → `order_items` (price snapshot), `order_status_history`, `payments` (Razorpay order ID, payment ID, signature verification flag, idempotency protection), and `notifications` (email/WhatsApp/SMS audit log with delivery status).
  - *Engagement & CMS*: `reviews` (rating 1–5, title, body, optional image, `is_verified_purchase` computed from delivered/paid orders, moderation status `pending|approved|rejected`), `coupons`, `chatbot_faqs`, and `site_settings` (banners, promotional bar, verified contact details, policy templates).

- **Interactive Component & State Mapping**:
  - *Live Search & Shop Filters*: Debounced input fetches `/api/products/suggest`; filter sidebar checkboxes, price sliders, and sort dropdown update URL query params and fetch `/api/products` with server-side pagination and total counts.
  - *AI Product Finder*: Natural-language form posts to `/api/finder/match`; returns parsed criteria chips (so the user sees *why* items matched) alongside strictly eligible products, or the exact zero-match assistance state.
  - *Cart & Checkout*: Quantity steppers validate against live `stock_qty` via `/api/cart`; checkout validates address/PIN/GST inputs, creates a server-side Razorpay order (`/api/payments/create-order`), opens Razorpay modal, and awaits `/api/payments/verify` HMAC check before marking the order paid and dispatching notifications.
  - *Chatbot Widget*: Maintains session conversation state in `sessionStorage`, matches intents against `/api/chatbot/faqs` + live category links, and hands off complex/account queries to verified phone/email/WhatsApp support.
