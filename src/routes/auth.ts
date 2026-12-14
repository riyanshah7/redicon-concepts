import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  addresses,
  cartItems,
  carts,
  orders,
  productImages,
  products,
  reviews,
  users,
  wishlistItems,
  wishlists,
} from '../db/schema.ts';
import { createSessionToken, requireAuth, type AuthRequest } from '../middleware/auth.ts';

export const authRouter = Router();

authRouter.post('/auth/register', async (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const fullName = String(req.body?.fullName ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();

    if (!email || !email.includes('@') || password.length < 6 || !fullName) {
      res.status(400).json({ error: 'Full name, valid email, and password (min 6 characters) are required.' });
      return;
    }

    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing[0]) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [created] = await db
      .insert(users)
      .values({ email, fullName, phone, passwordHash, role: 'customer' })
      .returning();

    const token = createSessionToken({ userId: created.id, email: created.email });
    res.status(201).json({
      token,
      user: {
        id: created.id,
        email: created.email,
        fullName: created.fullName,
        phone: created.phone ?? '',
        role: created.role,
        isAdmin: created.role === 'admin',
      },
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed.' });
  }
});

authRouter.post('/auth/login', async (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const found = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const user = found[0];
    if (!user || !user.passwordHash) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = createSessionToken({ userId: user.id, email: user.email });
    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone ?? '',
        role: user.role,
        isAdmin: user.role === 'admin',
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed.' });
  }
});

authRouter.post('/auth/firebase-sync', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

authRouter.post('/auth/forgot-password', async (req, res) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Email is required.' });
      return;
    }
    const found = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (found[0]) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 1000 * 60 * 30);
      await db
        .update(users)
        .set({ resetTokenHash: tokenHash, resetTokenExpiresAt: expiresAt })
        .where(eq(users.id, found[0].id));
    }
    res.json({
      message: 'If an account matches that email, password reset instructions have been processed. Please contact rediconconcepts@gmail.com if you need immediate assistance.',
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Unable to process reset request.' });
  }
});

authRouter.get('/account/profile', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

authRouter.put('/account/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const fullName = String(req.body?.fullName ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    const [updated] = await db
      .update(users)
      .set({ fullName, phone, updatedAt: new Date() })
      .where(eq(users.id, req.authUser!.id))
      .returning();

    res.json({
      user: {
        id: updated.id,
        email: updated.email,
        fullName: updated.fullName,
        phone: updated.phone ?? '',
        role: updated.role,
        isAdmin: req.authUser!.isAdmin,
      },
    });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

authRouter.get('/account/addresses', requireAuth, async (req: AuthRequest, res) => {
  const rows = await db
    .select()
    .from(addresses)
    .where(eq(addresses.userId, req.authUser!.id))
    .orderBy(desc(addresses.isDefault), desc(addresses.createdAt));
  res.json({ addresses: rows });
});

authRouter.post('/account/addresses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;
    const fullName = String(req.body?.fullName ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    const addressLine1 = String(req.body?.addressLine1 ?? '').trim();
    const addressLine2 = String(req.body?.addressLine2 ?? '').trim();
    const city = String(req.body?.city ?? '').trim();
    const state = String(req.body?.state ?? '').trim();
    const pincode = String(req.body?.pincode ?? '').trim();
    const gstNumber = String(req.body?.gstNumber ?? '').trim().toUpperCase();
    const companyName = String(req.body?.companyName ?? '').trim();
    const isDefault = Boolean(req.body?.isDefault);

    if (!fullName || !phone || !addressLine1 || !city || !state || !pincode) {
      res.status(400).json({ error: 'All required address fields must be provided.' });
      return;
    }

    if (isDefault) {
      await db.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId));
    }

    const [created] = await db
      .insert(addresses)
      .values({ userId, fullName, phone, addressLine1, addressLine2, city, state, pincode, gstNumber, companyName, isDefault })
      .returning();

    res.status(201).json({ address: created });
  } catch (err) {
    console.error('Add address error:', err);
    res.status(500).json({ error: 'Failed to save address.' });
  }
});

authRouter.delete('/account/addresses/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  await db.delete(addresses).where(and(eq(addresses.id, id), eq(addresses.userId, req.authUser!.id)));
  res.json({ deleted: true });
});

async function getOrCreateCart(userId: number) {
  const found = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  if (found[0]) return found[0];
  const [created] = await db.insert(carts).values({ userId }).returning();
  return created;
}

async function fetchHydratedCart(cartId: number) {
  const items = await db
    .select({
      id: cartItems.id,
      productId: products.id,
      name: products.name,
      slug: products.slug,
      sku: products.sku,
      priceInr: products.priceInr,
      discountPriceInr: products.discountPriceInr,
      stockQty: products.stockQty,
      quantity: cartItems.quantity,
    })
    .from(cartItems)
    .innerJoin(products, eq(products.id, cartItems.productId))
    .where(eq(cartItems.cartId, cartId));

  if (items.length === 0) return [];
  const imgs = await db
    .select()
    .from(productImages)
    .where(sql`${productImages.productId} IN (${sql.join(items.map((i) => sql`${i.productId}`), sql`,`)})`);

  return items.map((item) => {
    const pImgs = imgs.filter((img) => img.productId === item.productId);
    const primary = pImgs.find((i) => i.isPrimary) || pImgs[0];
    return {
      ...item,
      unitPriceInr: item.discountPriceInr ?? item.priceInr,
      primaryImage: primary?.imageUrl || '',
    };
  });
}

authRouter.get('/account/cart', requireAuth, async (req: AuthRequest, res) => {
  const cart = await getOrCreateCart(req.authUser!.id);
  const items = await fetchHydratedCart(cart.id);
  res.json({ items, couponCode: cart.couponCode || '' });
});

authRouter.post('/account/cart/items', requireAuth, async (req: AuthRequest, res) => {
  const productId = Number(req.body?.productId);
  const quantity = Math.max(1, Number(req.body?.quantity ?? 1));
  const cart = await getOrCreateCart(req.authUser!.id);

  const prod = await db.select().from(products).where(eq(products.id, productId)).limit(1);
  if (!prod[0] || !prod[0].isActive) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const existing = await db
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.productId, productId)))
    .limit(1);

  const nextQty = Math.min(prod[0].stockQty || 1, (existing[0]?.quantity ?? 0) + quantity);
  if (existing[0]) {
    await db.update(cartItems).set({ quantity: nextQty }).where(eq(cartItems.id, existing[0].id));
  } else {
    await db.insert(cartItems).values({ cartId: cart.id, productId, quantity: nextQty });
  }

  const items = await fetchHydratedCart(cart.id);
  res.json({ items });
});

authRouter.patch('/account/cart/items/:productId', requireAuth, async (req: AuthRequest, res) => {
  const productId = Number(req.params.productId);
  const quantity = Number(req.body?.quantity ?? 1);
  const cart = await getOrCreateCart(req.authUser!.id);

  if (quantity <= 0) {
    await db.delete(cartItems).where(and(eq(cartItems.cartId, cart.id), eq(cartItems.productId, productId)));
  } else {
    const prod = await db.select().from(products).where(eq(products.id, productId)).limit(1);
    const capped = Math.min(prod[0]?.stockQty ?? quantity, quantity);
    await db
      .update(cartItems)
      .set({ quantity: capped })
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.productId, productId)));
  }

  const items = await fetchHydratedCart(cart.id);
  res.json({ items });
});

authRouter.delete('/account/cart/items/:productId', requireAuth, async (req: AuthRequest, res) => {
  const productId = Number(req.params.productId);
  const cart = await getOrCreateCart(req.authUser!.id);
  await db.delete(cartItems).where(and(eq(cartItems.cartId, cart.id), eq(cartItems.productId, productId)));
  const items = await fetchHydratedCart(cart.id);
  res.json({ items });
});

authRouter.post('/account/cart/merge', requireAuth, async (req: AuthRequest, res) => {
  const guestItems: Array<{ productId: number; quantity: number }> = Array.isArray(req.body?.items) ? req.body.items : [];
  const cart = await getOrCreateCart(req.authUser!.id);

  for (const g of guestItems) {
    const pid = Number(g.productId);
    const qty = Math.max(1, Number(g.quantity || 1));
    const prod = await db.select().from(products).where(eq(products.id, pid)).limit(1);
    if (!prod[0] || !prod[0].isActive || prod[0].stockQty <= 0) continue;

    const existing = await db
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.productId, pid)))
      .limit(1);

    const capped = Math.min(prod[0].stockQty, (existing[0]?.quantity ?? 0) + qty);
    if (existing[0]) {
      await db.update(cartItems).set({ quantity: capped }).where(eq(cartItems.id, existing[0].id));
    } else {
      await db.insert(cartItems).values({ cartId: cart.id, productId: pid, quantity: capped });
    }
  }

  const items = await fetchHydratedCart(cart.id);
  res.json({ items });
});

authRouter.get('/account/wishlist', requireAuth, async (req: AuthRequest, res) => {
  let [wl] = await db.select().from(wishlists).where(eq(wishlists.userId, req.authUser!.id)).limit(1);
  if (!wl) {
    [wl] = await db.insert(wishlists).values({ userId: req.authUser!.id }).returning();
  }
  const items = await db
    .select({
      productId: products.id,
      name: products.name,
      slug: products.slug,
      sport: products.sport,
      priceInr: products.priceInr,
      discountPriceInr: products.discountPriceInr,
      stockQty: products.stockQty,
    })
    .from(wishlistItems)
    .innerJoin(products, eq(products.id, wishlistItems.productId))
    .where(eq(wishlistItems.wishlistId, wl.id));

  if (items.length === 0) {
    res.json({ items: [] });
    return;
  }

  const imgs = await db
    .select()
    .from(productImages)
    .where(sql`${productImages.productId} IN (${sql.join(items.map((i) => sql`${i.productId}`), sql`,`)})`);

  res.json({
    items: items.map((i) => {
      const pImgs = imgs.filter((img) => img.productId === i.productId);
      const primary = pImgs.find((x) => x.isPrimary) || pImgs[0];
      return { ...i, primaryImage: primary?.imageUrl || '' };
    }),
  });
});

authRouter.post('/account/wishlist/:productId', requireAuth, async (req: AuthRequest, res) => {
  const productId = Number(req.params.productId);
  let [wl] = await db.select().from(wishlists).where(eq(wishlists.userId, req.authUser!.id)).limit(1);
  if (!wl) {
    [wl] = await db.insert(wishlists).values({ userId: req.authUser!.id }).returning();
  }
  const existing = await db
    .select()
    .from(wishlistItems)
    .where(and(eq(wishlistItems.wishlistId, wl.id), eq(wishlistItems.productId, productId)))
    .limit(1);

  let wishlisted = false;
  if (existing[0]) {
    await db.delete(wishlistItems).where(eq(wishlistItems.id, existing[0].id));
    wishlisted = false;
  } else {
    await db.insert(wishlistItems).values({ wishlistId: wl.id, productId });
    wishlisted = true;
  }
  res.json({ wishlisted });
});

authRouter.get('/account/orders', requireAuth, async (req: AuthRequest, res) => {
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, req.authUser!.id))
    .orderBy(desc(orders.createdAt));
  res.json({ orders: rows });
});

authRouter.get('/account/reviews', requireAuth, async (req: AuthRequest, res) => {
  const rows = await db
    .select({
      id: reviews.id,
      productId: reviews.productId,
      productName: products.name,
      productSlug: products.slug,
      rating: reviews.rating,
      title: reviews.title,
      comment: reviews.comment,
      moderationStatus: reviews.moderationStatus,
      isVerifiedPurchase: reviews.isVerifiedPurchase,
      createdAt: reviews.createdAt,
    })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(eq(reviews.userId, req.authUser!.id))
    .orderBy(desc(reviews.createdAt));

  res.json({ reviews: rows });
});
