import { Router } from 'express';
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  categories,
  chatbotFaqs,
  contactInquiries,
  newsletterSubscribers,
  orderItems,
  orders,
  productAttributes,
  productImages,
  productSpecifications,
  products,
  reviews,
  siteSettings,
} from '../db/schema.ts';
import { publicFirebaseConfig } from '../lib/firebase-admin.ts';
import { optionalAuth, type AuthRequest } from '../middleware/auth.ts';
import { runStrictProductFinder } from '../services/aiFinder.ts';
import { dispatchReviewNotification } from '../services/notifications.ts';
import { ensureDemoCatalogSeeded } from '../services/seed.ts';

export const storefrontRouter = Router();

async function attachImagesToProducts<T extends { id: number }>(rows: T[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const imgs = await db
    .select()
    .from(productImages)
    .where(inArray(productImages.productId, ids))
    .orderBy(asc(productImages.sortOrder));

  return rows.map((p) => {
    const pImgs = imgs.filter((i) => i.productId === p.id);
    const primary = pImgs.find((i) => i.isPrimary) || pImgs[0];
    return {
      ...p,
      primaryImage: primary?.imageUrl || '',
      images: pImgs,
    };
  });
}

storefrontRouter.get('/config/public', async (_req, res) => {
  try {
    await ensureDemoCatalogSeeded();
    const settingsRows = await db.select().from(siteSettings);
    const settingsMap: Record<string, unknown> = {};
    for (const row of settingsRows) {
      try {
        settingsMap[row.settingKey] = JSON.parse(row.settingValue);
      } catch {
        settingsMap[row.settingKey] = row.settingValue;
      }
    }
    const rzpKey = process.env['RAZORPAY_KEY_ID'];
    const razorpayConfigured = Boolean(rzpKey && !rzpKey.includes('XXXX'));

    res.json({
      firebase: publicFirebaseConfig,
      razorpay: {
        configured: razorpayConfigured,
        keyId: razorpayConfigured ? rzpKey : null,
      },
      settings: settingsMap,
    });
  } catch (err) {
    console.error('Public config error:', err);
    res.status(500).json({ error: 'Unable to load storefront configuration.' });
  }
});

storefrontRouter.get('/categories', async (_req, res) => {
  try {
    await ensureDemoCatalogSeeded();
    const cats = await db
      .select()
      .from(categories)
      .where(eq(categories.isActive, true))
      .orderBy(asc(categories.sortOrder), asc(categories.name));

    const prodCounts = await db
      .select({
        categoryId: products.categoryId,
        count: sql<number>`COUNT(*)::int`,
      })
      .from(products)
      .where(eq(products.isActive, true))
      .groupBy(products.categoryId);

    const countMap = new Map(prodCounts.map((c) => [c.categoryId, c.count]));
    res.json({
      categories: cats.map((c) => ({
        ...c,
        productCount: countMap.get(c.id) ?? 0,
      })),
    });
  } catch (err) {
    console.error('Categories error:', err);
    res.status(500).json({ error: 'Failed to load categories.' });
  }
});

storefrontRouter.get('/products/suggest', async (req, res) => {
  try {
    await ensureDemoCatalogSeeded();
    const q = String(req.query['q'] ?? '').trim();
    if (q.length < 2) {
      res.json({ suggestions: [] });
      return;
    }

    const rows = await db
      .select({
        id: products.id,
        name: products.name,
        slug: products.slug,
        sport: products.sport,
        priceInr: products.priceInr,
        discountPriceInr: products.discountPriceInr,
      })
      .from(products)
      .where(
        and(
          eq(products.isActive, true),
          or(
            ilike(products.name, `%${q}%`),
            ilike(products.sport, `%${q}%`),
            ilike(products.sku, `%${q}%`),
            ilike(products.brand, `%${q}%`),
          ),
        ),
      )
      .limit(6);

    const withImages = await attachImagesToProducts(rows);
    res.json({ suggestions: withImages });
  } catch (err) {
    console.error('Product suggest error:', err);
    res.status(500).json({ error: 'Search suggestion failed.' });
  }
});

storefrontRouter.get('/products', async (req, res) => {
  try {
    await ensureDemoCatalogSeeded();
    const categorySlug = String(req.query['category'] ?? '').trim();
    const sport = String(req.query['sport'] ?? '').trim();
    const brand = String(req.query['brand'] ?? '').trim();
    const q = String(req.query['q'] ?? '').trim();
    const minPrice = req.query['minPrice'] ? Number(req.query['minPrice']) : null;
    const maxPrice = req.query['maxPrice'] ? Number(req.query['maxPrice']) : null;
    const inStock = req.query['inStock'] === 'true';
    const minRating = req.query['minRating'] ? Number(req.query['minRating']) : null;
    const featured = req.query['featured'] === 'true';
    const bestseller = req.query['bestseller'] === 'true';
    const newArrival = req.query['newArrival'] === 'true';
    const sort = String(req.query['sort'] ?? 'bestselling');
    const page = Math.max(1, Number(req.query['page'] ?? 1));
    const limit = Math.min(48, Math.max(1, Number(req.query['limit'] ?? 12)));
    const offset = (page - 1) * limit;

    const conditions = [eq(products.isActive, true)];

    if (categorySlug) {
      const matchedCats = await db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.slug, categorySlug));
      if (matchedCats[0]) {
        const subCats = await db
          .select({ id: categories.id })
          .from(categories)
          .where(eq(categories.parentId, matchedCats[0].id));
        const ids = [matchedCats[0].id, ...subCats.map((s) => s.id)];
        conditions.push(inArray(products.categoryId, ids));
      } else {
        res.json({ products: [], total: 0, page, totalPages: 0, facets: { sports: [], brands: [] } });
        return;
      }
    }

    if (sport) {
      conditions.push(ilike(products.sport, sport));
    }
    if (brand) {
      conditions.push(ilike(products.brand, brand));
    }
    if (q) {
      conditions.push(
        or(
          ilike(products.name, `%${q}%`),
          ilike(products.shortDescription, `%${q}%`),
          ilike(products.sport, `%${q}%`),
          ilike(products.sku, `%${q}%`),
        )!,
      );
    }
    if (minPrice !== null && Number.isFinite(minPrice)) {
      conditions.push(gte(sql`COALESCE(${products.discountPriceInr}, ${products.priceInr})`, minPrice));
    }
    if (maxPrice !== null && Number.isFinite(maxPrice)) {
      conditions.push(lte(sql`COALESCE(${products.discountPriceInr}, ${products.priceInr})`, maxPrice));
    }
    if (inStock) {
      conditions.push(gte(products.stockQty, 1));
    }
    if (minRating !== null && Number.isFinite(minRating)) {
      conditions.push(gte(sql`CAST(${products.avgRating} AS NUMERIC)`, minRating));
    }
    if (featured) conditions.push(eq(products.isFeatured, true));
    if (bestseller) conditions.push(eq(products.isBestseller, true));
    if (newArrival) conditions.push(eq(products.isNewArrival, true));

    const effectivePriceExpr = sql`COALESCE(${products.discountPriceInr}, ${products.priceInr})`;
    const orderByClause =
      sort === 'price_asc'
        ? asc(effectivePriceExpr)
        : sort === 'price_desc'
          ? desc(effectivePriceExpr)
          : sort === 'newest'
            ? desc(products.createdAt)
            : sort === 'rating'
              ? desc(products.avgRating)
              : desc(products.isBestseller);

    const whereClause = and(...conditions);

    const countRows = await db
      .select({ total: sql<number>`COUNT(*)::int` })
      .from(products)
      .where(whereClause);
    const total = countRows[0]?.total ?? 0;

    const rows = await db
      .select({
        id: products.id,
        sku: products.sku,
        name: products.name,
        slug: products.slug,
        brand: products.brand,
        categoryId: products.categoryId,
        categoryName: categories.name,
        categorySlug: categories.slug,
        sport: products.sport,
        shortDescription: products.shortDescription,
        priceInr: products.priceInr,
        discountPriceInr: products.discountPriceInr,
        stockQty: products.stockQty,
        isFeatured: products.isFeatured,
        isBestseller: products.isBestseller,
        isNewArrival: products.isNewArrival,
        isDemoData: products.isDemoData,
        avgRating: products.avgRating,
        reviewCount: products.reviewCount,
        createdAt: products.createdAt,
      })
      .from(products)
      .leftJoin(categories, eq(categories.id, products.categoryId))
      .where(whereClause)
      .orderBy(orderByClause, desc(products.id))
      .limit(limit)
      .offset(offset);

    const enriched = await attachImagesToProducts(rows);

    const facetRows = await db
      .selectDistinct({ sport: products.sport, brand: products.brand })
      .from(products)
      .where(eq(products.isActive, true));

    res.json({
      products: enriched,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      facets: {
        sports: Array.from(new Set(facetRows.map((f) => f.sport))).sort(),
        brands: Array.from(new Set(facetRows.map((f) => f.brand))).sort(),
      },
    });
  } catch (err) {
    console.error('Products list error:', err);
    res.status(500).json({ error: 'Failed to load products.' });
  }
});

storefrontRouter.get('/products/:slug', async (req, res) => {
  try {
    await ensureDemoCatalogSeeded();
    const slug = String(req.params.slug ?? '').trim();
    const found = await db
      .select({
        product: products,
        categoryName: categories.name,
        categorySlug: categories.slug,
      })
      .from(products)
      .leftJoin(categories, eq(categories.id, products.categoryId))
      .where(and(eq(products.slug, slug), eq(products.isActive, true)))
      .limit(1);

    if (!found[0]) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const p = found[0].product;
    const [images, specs, attrs, approvedReviews] = await Promise.all([
      db.select().from(productImages).where(eq(productImages.productId, p.id)).orderBy(asc(productImages.sortOrder)),
      db.select().from(productSpecifications).where(eq(productSpecifications.productId, p.id)).orderBy(asc(productSpecifications.sortOrder)),
      db.select().from(productAttributes).where(eq(productAttributes.productId, p.id)).limit(1),
      db
        .select()
        .from(reviews)
        .where(and(eq(reviews.productId, p.id), eq(reviews.moderationStatus, 'approved')))
        .orderBy(desc(reviews.createdAt)),
    ]);

    const relatedRaw = await db
      .select()
      .from(products)
      .where(
        and(
          eq(products.isActive, true),
          sql`${products.id} != ${p.id}`,
          or(
            p.categoryId ? eq(products.categoryId, p.categoryId) : eq(products.sport, p.sport),
            eq(products.sport, p.sport),
          ),
        ),
      )
      .limit(4);
    const related = await attachImagesToProducts(relatedRaw);

    res.json({
      product: {
        ...p,
        categoryName: found[0].categoryName || p.sport,
        categorySlug: found[0].categorySlug || '',
        images,
        specifications: specs,
        attributes: attrs[0] || null,
      },
      reviews: approvedReviews,
      relatedProducts: related,
    });
  } catch (err) {
    console.error('Product detail error:', err);
    res.status(500).json({ error: 'Failed to load product details.' });
  }
});

storefrontRouter.post('/products/:id/reviews', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const productId = Number(req.params.id);
    if (!Number.isFinite(productId)) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }

    const prodRows = await db.select().from(products).where(eq(products.id, productId)).limit(1);
    if (!prodRows[0]) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const reviewerName = String(req.body?.reviewerName || req.authUser?.fullName || '').trim();
    const reviewerEmail = String(req.body?.reviewerEmail || req.authUser?.email || '').trim().toLowerCase();
    const rating = Number(req.body?.rating);
    const title = String(req.body?.title || '').trim();
    const comment = String(req.body?.comment || '').trim();
    const imageUrl = String(req.body?.imageUrl || '').trim();

    if (!reviewerName || !reviewerEmail || !title || !comment || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Please complete name, email, rating (1–5), title, and review comment.' });
      return;
    }

    // Duplicate review prevention per product + email
    const existing = await db
      .select({ id: reviews.id })
      .from(reviews)
      .where(and(eq(reviews.productId, productId), eq(reviews.reviewerEmail, reviewerEmail)))
      .limit(1);

    if (existing[0]) {
      res.status(409).json({ error: 'You have already submitted a review for this product.' });
      return;
    }

    // Check verified purchase in orders + order_items
    const purchaseCheck = await db
      .select({ orderId: orders.id })
      .from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(
        and(
          eq(orderItems.productId, productId),
          ilike(orders.customerEmail, reviewerEmail),
          sql`${orders.orderStatus} != 'Cancelled'`,
        ),
      )
      .limit(1);

    const isVerifiedPurchase = Boolean(purchaseCheck[0]);

    const [inserted] = await db
      .insert(reviews)
      .values({
        productId,
        userId: req.authUser?.id ?? null,
        reviewerName,
        reviewerEmail,
        rating,
        title,
        comment,
        imageUrl,
        isVerifiedPurchase,
        moderationStatus: 'pending',
      })
      .returning();

    await dispatchReviewNotification({
      reviewId: inserted.id,
      productName: prodRows[0].name,
      reviewerName,
      rating,
      title,
      comment,
      isVerifiedPurchase,
    });

    res.status(201).json({
      review: inserted,
      message: 'Thank you! Your review has been submitted and is awaiting administrator approval.',
    });
  } catch (err) {
    console.error('Submit review error:', err);
    res.status(500).json({ error: 'Unable to submit review right now.' });
  }
});

storefrontRouter.get('/reviews', async (_req, res) => {
  try {
    await ensureDemoCatalogSeeded();
    const rows = await db
      .select({
        id: reviews.id,
        productId: reviews.productId,
        productName: products.name,
        productSlug: products.slug,
        reviewerName: reviews.reviewerName,
        rating: reviews.rating,
        title: reviews.title,
        comment: reviews.comment,
        imageUrl: reviews.imageUrl,
        isVerifiedPurchase: reviews.isVerifiedPurchase,
        createdAt: reviews.createdAt,
      })
      .from(reviews)
      .innerJoin(products, eq(products.id, reviews.productId))
      .where(eq(reviews.moderationStatus, 'approved'))
      .orderBy(desc(reviews.createdAt))
      .limit(30);

    res.json({ reviews: rows });
  } catch (err) {
    console.error('Store reviews error:', err);
    res.status(500).json({ error: 'Failed to load reviews.' });
  }
});

storefrontRouter.post('/finder/match', async (req, res) => {
  try {
    await ensureDemoCatalogSeeded();
    const query = String(req.body?.query ?? '').trim();
    if (query.length < 3) {
      res.status(400).json({ error: 'Please describe the sports equipment you are looking for.' });
      return;
    }
    const result = await runStrictProductFinder(query);
    res.json(result);
  } catch (err) {
    console.error('AI Product Finder error:', err);
    res.status(500).json({ error: 'Product finder encountered an error. Please try again.' });
  }
});

storefrontRouter.get('/chatbot/faqs', async (_req, res) => {
  try {
    await ensureDemoCatalogSeeded();
    const faqs = await db
      .select()
      .from(chatbotFaqs)
      .where(eq(chatbotFaqs.isActive, true))
      .orderBy(asc(chatbotFaqs.sortOrder));
    res.json({ faqs });
  } catch (err) {
    console.error('Chatbot FAQ error:', err);
    res.status(500).json({ error: 'Unable to load FAQ data.' });
  }
});

storefrontRouter.post('/chatbot/query', async (req, res) => {
  try {
    await ensureDemoCatalogSeeded();
    const message = String(req.body?.message ?? '').trim().toLowerCase();
    if (!message) {
      res.status(400).json({ error: 'Empty message.' });
      return;
    }

    // Account-specific privacy guardrail
    if (/\b(my order|where is my|refund status|cancel my|my account)\b/.test(message)) {
      res.json({
        reply: 'For your security, order status and account-specific requests require verification. Please check your Order Tracking page or contact our Mumbai team on WhatsApp or 022 24101144.',
        actions: [
          { label: 'Track Order', url: '/track-order.html' },
          { label: 'Sign In to Account', url: '/account.html' },
        ],
      });
      return;
    }

    // Check FAQ table first
    const faqs = await db.select().from(chatbotFaqs).where(eq(chatbotFaqs.isActive, true));
    let bestFaq = null;
    let bestScore = 0;
    for (const faq of faqs) {
      const kws = faq.keywords.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean);
      const hits = kws.filter((k) => message.includes(k)).length;
      if (hits > bestScore) {
        bestScore = hits;
        bestFaq = faq;
      }
    }

    if (bestFaq && bestScore > 0) {
      res.json({
        reply: bestFaq.answer,
        actions: bestFaq.actionUrl ? [{ label: bestFaq.actionLabel || 'Open', url: bestFaq.actionUrl }] : [],
      });
      return;
    }

    // Try strict catalogue match
    const finder = await runStrictProductFinder(message);
    if (finder.matches.length > 0) {
      const top = finder.matches.slice(0, 3);
      res.json({
        reply: `I found ${finder.matches.length} verified catalogue match${finder.matches.length > 1 ? 'es' : ''} based on our database:`,
        products: top.map((m) => ({
          name: m.name,
          slug: m.slug,
          priceInr: m.discountPriceInr ?? m.priceInr,
          stockQty: m.stockQty,
        })),
        actions: [{ label: 'Open AI Product Finder', url: `/ai-finder.html?q=${encodeURIComponent(message)}` }],
      });
      return;
    }

    res.json({
      reply: "I couldn't verify an exact match for that question without guessing. You can try the AI Product Finder, browse categories, or chat with our Mumbai team directly on WhatsApp (8424022111).",
      actions: [
        { label: 'AI Product Finder', url: '/ai-finder.html' },
        { label: 'WhatsApp Support', url: 'https://wa.me/918424022111' },
      ],
    });
  } catch (err) {
    console.error('Chatbot query error:', err);
    res.status(500).json({ error: 'Assistant temporarily unavailable.' });
  }
});

storefrontRouter.post('/contact', async (req, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    const subject = String(req.body?.subject ?? '').trim();
    const message = String(req.body?.message ?? '').trim();

    if (!name || !email || !subject || !message) {
      res.status(400).json({ error: 'Please fill in your name, email, subject, and message.' });
      return;
    }

    await db.insert(contactInquiries).values({ name, email, phone, subject, message });
    res.status(201).json({ message: 'Thank you! Your inquiry has been received by Redicon Concepts Mumbai.' });
  } catch (err) {
    console.error('Contact form error:', err);
    res.status(500).json({ error: 'Unable to send message right now.' });
  }
});

storefrontRouter.post('/newsletter', async (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    await db.insert(newsletterSubscribers).values({ email }).onConflictDoNothing();
    res.status(201).json({ message: 'Subscribed to Redicon Concepts updates.' });
  } catch (err) {
    console.error('Newsletter error:', err);
    res.status(500).json({ error: 'Unable to subscribe right now.' });
  }
});
