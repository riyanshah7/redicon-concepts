import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { asc, count, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  categories,
  notifications,
  orderItems,
  orderStatusHistory,
  orders,
  productAttributes,
  productImages,
  productSpecifications,
  products,
  reviews,
  siteSettings,
  users,
} from '../db/schema.ts';
import { requireAdmin, type AuthRequest } from '../middleware/auth.ts';
import { dispatchOrderNotifications } from '../services/notifications.ts';

export const adminRouter = Router();
adminRouter.use(requireAdmin);

const UPLOAD_DIR = process.env['VERCEL']
  ? path.join('/tmp', 'uploads')
  : path.resolve('uploads');

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

adminRouter.post('/upload', async (req, res) => {
  try {
    const dataUrl = String(req.body?.dataUrl ?? '');
    const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: 'Invalid image format. Allowed: PNG, JPG, WEBP.' });
      return;
    }
    const ext = match[1].includes('png') ? 'png' : match[1].includes('webp') ? 'webp' : 'jpg';
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.byteLength > 2 * 1024 * 1024) {
      res.status(400).json({ error: 'Image size exceeds 2MB limit.' });
      return;
    }
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const filename = `${crypto.randomUUID()}.${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), buffer);
    res.status(201).json({ url: `/uploads/${filename}` });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: 'Image upload failed.' });
  }
});

adminRouter.get('/overview', async (_req, res) => {
  try {
    const [prodCount] = await db.select({ total: count() }).from(products);
    const [orderStats] = await db
      .select({
        totalOrders: count(),
        totalRevenue: sql<number>`COALESCE(SUM(CASE WHEN ${orders.orderStatus} != 'Cancelled' THEN ${orders.totalInr} ELSE 0 END), 0)::int`,
        pendingOrders: sql<number>`COUNT(CASE WHEN ${orders.orderStatus} IN ('Pending', 'Confirmed', 'Processing') THEN 1 END)::int`,
        deliveredOrders: sql<number>`COUNT(CASE WHEN ${orders.orderStatus} = 'Delivered' THEN 1 END)::int`,
      })
      .from(orders);
    const [custCount] = await db.select({ total: count() }).from(users);

    const [recentOrders, recentReviews, recentNotifications] = await Promise.all([
      db.select().from(orders).orderBy(desc(orders.createdAt)).limit(8),
      db
        .select({
          id: reviews.id,
          productName: products.name,
          reviewerName: reviews.reviewerName,
          rating: reviews.rating,
          title: reviews.title,
          moderationStatus: reviews.moderationStatus,
          createdAt: reviews.createdAt,
        })
        .from(reviews)
        .innerJoin(products, eq(products.id, reviews.productId))
        .orderBy(desc(reviews.createdAt))
        .limit(8),
      db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(10),
    ]);

    res.json({
      kpis: {
        totalProducts: Number(prodCount?.total ?? 0),
        totalOrders: Number(orderStats?.totalOrders ?? 0),
        totalCustomers: Number(custCount?.total ?? 0),
        totalRevenueInr: Number(orderStats?.totalRevenue ?? 0),
        pendingOrders: Number(orderStats?.pendingOrders ?? 0),
        completedOrders: Number(orderStats?.deliveredOrders ?? 0),
      },
      recentOrders,
      recentReviews,
      recentNotifications,
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load dashboard overview.' });
  }
});

// Product Management
adminRouter.get('/products', async (_req, res) => {
  const rows = await db
    .select({
      product: products,
      categoryName: categories.name,
    })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .orderBy(desc(products.createdAt));

  const imgs = await db.select().from(productImages).orderBy(asc(productImages.sortOrder));
  const specs = await db.select().from(productSpecifications).orderBy(asc(productSpecifications.sortOrder));
  const attrs = await db.select().from(productAttributes);

  res.json({
    products: rows.map((r) => ({
      ...r.product,
      categoryName: r.categoryName || '',
      images: imgs.filter((i) => i.productId === r.product.id),
      specifications: specs.filter((s) => s.productId === r.product.id),
      attributes: attrs.find((a) => a.productId === r.product.id) || null,
    })),
  });
});

adminRouter.post('/products', async (req, res) => {
  try {
    const b = req.body;
    const name = String(b?.name ?? '').trim();
    const sku = String(b?.sku ?? '').trim().toUpperCase();
    const priceInr = Number(b?.priceInr);
    if (!name || !sku || !Number.isFinite(priceInr) || priceInr <= 0) {
      res.status(400).json({ error: 'Product name, unique SKU, and valid price in INR are required.' });
      return;
    }

    const slug = slugify(b?.slug || name) + '-' + Math.floor(100 + Math.random() * 900);

    const created = await db.transaction(async (tx) => {
      const [prod] = await tx
        .insert(products)
        .values({
          sku,
          name,
          slug,
          brand: String(b?.brand || 'Redicon').trim(),
          categoryId: b?.categoryId ? Number(b.categoryId) : null,
          sport: String(b?.sport || 'General').trim(),
          shortDescription: String(b?.shortDescription || '').trim(),
          description: String(b?.description || '').trim(),
          dimensions: String(b?.dimensions || '').trim(),
          material: String(b?.material || '').trim(),
          applications: String(b?.applications || '').trim(),
          deliveryInfo: String(b?.deliveryInfo || 'Dispatched from Mumbai within 2–4 business days.').trim(),
          returnPolicy: String(b?.returnPolicy || '7-day replacement for manufacturing defects or transit damage.').trim(),
          priceInr,
          discountPriceInr: b?.discountPriceInr ? Number(b.discountPriceInr) : null,
          stockQty: Math.max(0, Number(b?.stockQty ?? 0)),
          isFeatured: Boolean(b?.isFeatured),
          isBestseller: Boolean(b?.isBestseller),
          isNewArrival: Boolean(b?.isNewArrival),
          isDemoData: Boolean(b?.isDemoData ?? false),
          isActive: b?.isActive !== false,
        })
        .returning();

      const imagesInput: string[] = Array.isArray(b?.images) ? b.images.filter(Boolean) : [];
      if (imagesInput.length > 0) {
        await tx.insert(productImages).values(
          imagesInput.map((url, idx) => ({
            productId: prod.id,
            imageUrl: url,
            altText: name,
            isPrimary: idx === 0,
            sortOrder: idx,
          })),
        );
      }

      const specsInput: Array<{ specKey: string; specValue: string }> = Array.isArray(b?.specifications)
        ? b.specifications.filter((s: { specKey?: string; specValue?: string }) => s.specKey && s.specValue)
        : [];
      if (specsInput.length > 0) {
        await tx.insert(productSpecifications).values(
          specsInput.map((s, idx) => ({
            productId: prod.id,
            specKey: s.specKey.trim(),
            specValue: s.specValue.trim(),
            sortOrder: idx,
          })),
        );
      }

      const attrs = b?.attributes || {};
      await tx.insert(productAttributes).values({
        productId: prod.id,
        sport: String(attrs.sport || b?.sport || 'general').toLowerCase(),
        equipmentType: String(attrs.equipmentType || 'equipment').toLowerCase(),
        isPortable: Boolean(attrs.isPortable),
        environment: String(attrs.environment || 'both').toLowerCase(),
        skillLevel: String(attrs.skillLevel || 'all').toLowerCase(),
        isHeavyDuty: Boolean(attrs.isHeavyDuty),
        materialNormalized: String(b?.material || '').toLowerCase(),
        ageGroup: String(attrs.ageGroup || 'all').toLowerCase(),
        keywords: String(attrs.keywords || `${name} ${b?.sport || ''}`).toLowerCase(),
      });

      return prod;
    });

    res.status(201).json({ product: created });
  } catch (err) {
    console.error('Admin create product error:', err);
    res.status(500).json({ error: 'Unable to create product. Ensure SKU is unique.' });
  }
});

adminRouter.put('/products/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const b = req.body;
    await db.transaction(async (tx) => {
      await tx
        .update(products)
        .set({
          name: String(b?.name).trim(),
          sku: String(b?.sku).trim().toUpperCase(),
          brand: String(b?.brand || 'Redicon').trim(),
          categoryId: b?.categoryId ? Number(b.categoryId) : null,
          sport: String(b?.sport || 'General').trim(),
          shortDescription: String(b?.shortDescription || '').trim(),
          description: String(b?.description || '').trim(),
          dimensions: String(b?.dimensions || '').trim(),
          material: String(b?.material || '').trim(),
          applications: String(b?.applications || '').trim(),
          priceInr: Number(b?.priceInr),
          discountPriceInr: b?.discountPriceInr ? Number(b.discountPriceInr) : null,
          stockQty: Math.max(0, Number(b?.stockQty ?? 0)),
          isFeatured: Boolean(b?.isFeatured),
          isBestseller: Boolean(b?.isBestseller),
          isNewArrival: Boolean(b?.isNewArrival),
          isDemoData: Boolean(b?.isDemoData ?? false),
          isActive: b?.isActive !== false,
          updatedAt: new Date(),
        })
        .where(eq(products.id, id));

      if (Array.isArray(b?.images)) {
        await tx.delete(productImages).where(eq(productImages.productId, id));
        const urls: string[] = b.images.filter(Boolean);
        if (urls.length > 0) {
          await tx.insert(productImages).values(
            urls.map((url, idx) => ({
              productId: id,
              imageUrl: url,
              altText: String(b?.name || ''),
              isPrimary: idx === 0,
              sortOrder: idx,
            })),
          );
        }
      }

      if (Array.isArray(b?.specifications)) {
        await tx.delete(productSpecifications).where(eq(productSpecifications.productId, id));
        const specsInput = b.specifications.filter((s: { specKey?: string; specValue?: string }) => s.specKey && s.specValue);
        if (specsInput.length > 0) {
          await tx.insert(productSpecifications).values(
            specsInput.map((s: { specKey: string; specValue: string }, idx: number) => ({
              productId: id,
              specKey: s.specKey.trim(),
              specValue: s.specValue.trim(),
              sortOrder: idx,
            })),
          );
        }
      }

      if (b?.attributes) {
        const attrs = b.attributes;
        await tx
          .insert(productAttributes)
          .values({
            productId: id,
            sport: String(attrs.sport || b?.sport || 'general').toLowerCase(),
            equipmentType: String(attrs.equipmentType || 'equipment').toLowerCase(),
            isPortable: Boolean(attrs.isPortable),
            environment: String(attrs.environment || 'both').toLowerCase(),
            skillLevel: String(attrs.skillLevel || 'all').toLowerCase(),
            isHeavyDuty: Boolean(attrs.isHeavyDuty),
            materialNormalized: String(b?.material || '').toLowerCase(),
            ageGroup: String(attrs.ageGroup || 'all').toLowerCase(),
            keywords: String(attrs.keywords || '').toLowerCase(),
          })
          .onConflictDoUpdate({
            target: productAttributes.productId,
            set: {
              sport: String(attrs.sport || b?.sport || 'general').toLowerCase(),
              equipmentType: String(attrs.equipmentType || 'equipment').toLowerCase(),
              isPortable: Boolean(attrs.isPortable),
              environment: String(attrs.environment || 'both').toLowerCase(),
              skillLevel: String(attrs.skillLevel || 'all').toLowerCase(),
              isHeavyDuty: Boolean(attrs.isHeavyDuty),
              keywords: String(attrs.keywords || '').toLowerCase(),
            },
          });
      }
    });

    res.json({ updated: true });
  } catch (err) {
    console.error('Admin update product error:', err);
    res.status(500).json({ error: 'Failed to update product.' });
  }
});

adminRouter.delete('/products/:id', async (req, res) => {
  const id = Number(req.params.id);
  await db.delete(products).where(eq(products.id, id));
  res.json({ deleted: true });
});

// Category Management
adminRouter.get('/categories', async (_req, res) => {
  const rows = await db.select().from(categories).orderBy(asc(categories.sortOrder), asc(categories.name));
  res.json({ categories: rows });
});

adminRouter.post('/categories', async (req, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const slug = slugify(req.body?.slug || name);
    const [created] = await db
      .insert(categories)
      .values({
        name,
        slug,
        parentId: req.body?.parentId ? Number(req.body.parentId) : null,
        description: String(req.body?.description ?? '').trim(),
        imageUrl: String(req.body?.imageUrl ?? '').trim(),
        sportTag: String(req.body?.sportTag ?? slug).trim().toLowerCase(),
        sortOrder: Number(req.body?.sortOrder ?? 0),
        isActive: req.body?.isActive !== false,
      })
      .returning();
    res.status(201).json({ category: created });
  } catch (err) {
    console.error('Create category error:', err);
    res.status(500).json({ error: 'Unable to create category.' });
  }
});

adminRouter.put('/categories/:id', async (req, res) => {
  const id = Number(req.params.id);
  const name = String(req.body?.name ?? '').trim();
  const [updated] = await db
    .update(categories)
    .set({
      name,
      parentId: req.body?.parentId ? Number(req.body.parentId) : null,
      description: String(req.body?.description ?? '').trim(),
      imageUrl: String(req.body?.imageUrl ?? '').trim(),
      sportTag: String(req.body?.sportTag ?? '').trim().toLowerCase(),
      sortOrder: Number(req.body?.sortOrder ?? 0),
      isActive: req.body?.isActive !== false,
    })
    .where(eq(categories.id, id))
    .returning();
  res.json({ category: updated });
});

adminRouter.delete('/categories/:id', async (req, res) => {
  const id = Number(req.params.id);
  await db.delete(categories).where(eq(categories.id, id));
  res.json({ deleted: true });
});

// Order Management
adminRouter.get('/orders', async (_req, res) => {
  const rows = await db.select().from(orders).orderBy(desc(orders.createdAt));
  const items = await db.select().from(orderItems);
  res.json({
    orders: rows.map((o) => ({
      ...o,
      items: items.filter((i) => i.orderId === o.id),
    })),
  });
});

adminRouter.patch('/orders/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const allowedStatuses = ['Pending', 'Confirmed', 'Processing', 'Dispatched', 'Delivered', 'Cancelled'];
    const orderStatus = String(req.body?.orderStatus ?? '');
    if (!allowedStatuses.includes(orderStatus)) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }

    const trackingNumber = String(req.body?.trackingNumber ?? '').trim();
    const courierName = String(req.body?.courierName ?? '').trim();
    const note = String(req.body?.note ?? '').trim();

    const [updated] = await db
      .update(orders)
      .set({
        orderStatus,
        trackingNumber,
        courierName,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    await db.insert(orderStatusHistory).values({
      orderId: updated.id,
      status: orderStatus,
      note: note || `Status updated to ${orderStatus}.`,
      updatedBy: req.authUser?.email || 'admin',
    });

    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, updated.id));

    if (orderStatus === 'Dispatched' || orderStatus === 'Delivered' || orderStatus === 'Cancelled') {
      const eventMap = {
        Dispatched: 'order_dispatched',
        Delivered: 'order_delivered',
        Cancelled: 'order_cancelled',
      } as const;
      await dispatchOrderNotifications(
        {
          orderId: updated.id,
          orderNumber: updated.orderNumber,
          customerName: updated.customerName,
          customerEmail: updated.customerEmail,
          customerPhone: updated.customerPhone,
          shippingAddress: updated.shippingAddress,
          city: updated.city,
          state: updated.state,
          pincode: updated.pincode,
          totalInr: updated.totalInr,
          paymentStatus: updated.paymentStatus,
          orderStatus: updated.orderStatus,
          trackingNumber: updated.trackingNumber ?? undefined,
          courierName: updated.courierName ?? undefined,
          items: items.map((i) => ({ productName: i.productName, quantity: i.quantity, lineTotalInr: i.lineTotalInr })),
        },
        eventMap[orderStatus],
      );
    }

    res.json({ order: updated });
  } catch (err) {
    console.error('Admin order update error:', err);
    res.status(500).json({ error: 'Failed to update order.' });
  }
});

// Customers
adminRouter.get('/customers', async (_req, res) => {
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      phone: users.phone,
      role: users.role,
      createdAt: users.createdAt,
      orderCount: sql<number>`COUNT(${orders.id})::int`,
      totalSpentInr: sql<number>`COALESCE(SUM(CASE WHEN ${orders.orderStatus} != 'Cancelled' THEN ${orders.totalInr} ELSE 0 END), 0)::int`,
    })
    .from(users)
    .leftJoin(orders, eq(orders.userId, users.id))
    .groupBy(users.id)
    .orderBy(desc(users.createdAt));

  res.json({ customers: rows });
});

// Reviews Moderation
adminRouter.get('/reviews', async (_req, res) => {
  const rows = await db
    .select({
      id: reviews.id,
      productId: reviews.productId,
      productName: products.name,
      reviewerName: reviews.reviewerName,
      reviewerEmail: reviews.reviewerEmail,
      rating: reviews.rating,
      title: reviews.title,
      comment: reviews.comment,
      imageUrl: reviews.imageUrl,
      isVerifiedPurchase: reviews.isVerifiedPurchase,
      moderationStatus: reviews.moderationStatus,
      createdAt: reviews.createdAt,
    })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .orderBy(desc(reviews.createdAt));
  res.json({ reviews: rows });
});

async function recalculateProductRating(productId: number) {
  const [stats] = await db
    .select({
      avg: sql<string>`COALESCE(ROUND(AVG(${reviews.rating})::numeric, 2), 0.00)::text`,
      cnt: sql<number>`COUNT(*)::int`,
    })
    .from(reviews)
    .where(sql`${reviews.productId} = ${productId} AND ${reviews.moderationStatus} = 'approved'`);

  await db
    .update(products)
    .set({
      avgRating: stats?.avg ?? '0.00',
      reviewCount: stats?.cnt ?? 0,
    })
    .where(eq(products.id, productId));
}

adminRouter.patch('/reviews/:id', async (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.moderationStatus ?? '');
  if (!['approved', 'rejected', 'pending'].includes(status)) {
    res.status(400).json({ error: 'Invalid moderation status.' });
    return;
  }
  const [updated] = await db
    .update(reviews)
    .set({ moderationStatus: status })
    .where(eq(reviews.id, id))
    .returning();
  if (updated) {
    await recalculateProductRating(updated.productId);
  }
  res.json({ review: updated });
});

adminRouter.delete('/reviews/:id', async (req, res) => {
  const id = Number(req.params.id);
  const [deleted] = await db.delete(reviews).where(eq(reviews.id, id)).returning();
  if (deleted) {
    await recalculateProductRating(deleted.productId);
  }
  res.json({ deleted: true });
});

// CMS & Site Settings
adminRouter.get('/settings', async (_req, res) => {
  const rows = await db.select().from(siteSettings);
  const map: Record<string, unknown> = {};
  for (const r of rows) {
    try {
      map[r.settingKey] = JSON.parse(r.settingValue);
    } catch {
      map[r.settingKey] = r.settingValue;
    }
  }
  res.json({ settings: map });
});

adminRouter.put('/settings/:key', async (req, res) => {
  const key = String(req.params.key ?? '').trim();
  const value = JSON.stringify(req.body?.value ?? {});
  await db
    .insert(siteSettings)
    .values({ settingKey: key, settingValue: value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: siteSettings.settingKey,
      set: { settingValue: value, updatedAt: new Date() },
    });
  res.json({ saved: true });
});
