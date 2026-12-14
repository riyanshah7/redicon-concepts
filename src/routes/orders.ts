import crypto from 'crypto';
import { Router } from 'express';
import { and, asc, eq, ilike, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  cartItems,
  carts,
  coupons,
  orderItems,
  orderStatusHistory,
  orders,
  payments,
  products,
  siteSettings,
} from '../db/schema.ts';
import { optionalAuth, type AuthRequest } from '../middleware/auth.ts';
import { dispatchOrderNotifications } from '../services/notifications.ts';

export const ordersRouter = Router();

function computeShipping(subtotalInr: number): number {
  if (subtotalInr <= 0) return 0;
  return subtotalInr >= 5000 ? 0 : 199;
}

async function computeCouponDiscount(code: string, subtotalInr: number): Promise<{ discountInr: number; valid: boolean; message: string }> {
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) return { discountInr: 0, valid: true, message: '' };
  const found = await db
    .select()
    .from(coupons)
    .where(and(eq(coupons.code, cleanCode), eq(coupons.isActive, true)))
    .limit(1);
  const c = found[0];
  if (!c) return { discountInr: 0, valid: false, message: 'Invalid or inactive coupon code.' };
  if (c.expiresAt && new Date(c.expiresAt) < new Date()) {
    return { discountInr: 0, valid: false, message: 'This coupon has expired.' };
  }
  if (subtotalInr < c.minOrderInr) {
    return { discountInr: 0, valid: false, message: `Minimum order of ₹${c.minOrderInr.toLocaleString('en-IN')} required for ${cleanCode}.` };
  }
  let discount = c.discountType === 'percent' ? Math.round((subtotalInr * c.discountValue) / 100) : c.discountValue;
  if (c.maxDiscountInr && discount > c.maxDiscountInr) {
    discount = c.maxDiscountInr;
  }
  discount = Math.min(discount, subtotalInr);
  return { discountInr: discount, valid: true, message: `Coupon ${cleanCode} applied (-₹${discount.toLocaleString('en-IN')}).` };
}

ordersRouter.post('/coupons/validate', async (req, res) => {
  try {
    const code = String(req.body?.code ?? '');
    const subtotalInr = Number(req.body?.subtotalInr ?? 0);
    const result = await computeCouponDiscount(code, subtotalInr);
    if (!result.valid) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    console.error('Coupon validate error:', err);
    res.status(500).json({ error: 'Unable to validate coupon.' });
  }
});

ordersRouter.post('/orders/checkout', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const itemsInput: Array<{ productId: number; quantity: number }> = Array.isArray(req.body?.items) ? req.body.items : [];
    const customerName = String(req.body?.customerName ?? '').trim();
    const customerEmail = String(req.body?.customerEmail ?? '').trim().toLowerCase();
    const customerPhone = String(req.body?.customerPhone ?? '').trim();
    const shippingAddress = String(req.body?.shippingAddress ?? '').trim();
    const city = String(req.body?.city ?? '').trim();
    const state = String(req.body?.state ?? '').trim();
    const pincode = String(req.body?.pincode ?? '').trim();
    const gstNumber = String(req.body?.gstNumber ?? '').trim().toUpperCase();
    const companyName = String(req.body?.companyName ?? '').trim();
    const couponCode = String(req.body?.couponCode ?? '').trim().toUpperCase();
    const paymentMethod = req.body?.paymentMethod === 'cod' ? 'cod' : 'razorpay';

    if (!customerName || !customerEmail || !customerPhone || !shippingAddress || !city || !state || !/^\d{6}$/.test(pincode)) {
      res.status(400).json({ error: 'Please provide complete delivery details and a valid 6-digit Indian PIN code.' });
      return;
    }
    if (itemsInput.length === 0) {
      res.status(400).json({ error: 'Your cart is empty.' });
      return;
    }

    // Check COD permission from site settings
    if (paymentMethod === 'cod') {
      const contactSetting = await db
        .select()
        .from(siteSettings)
        .where(eq(siteSettings.settingKey, 'contact_info'))
        .limit(1);
      const parsed = contactSetting[0] ? JSON.parse(contactSetting[0].settingValue) : {};
      if (!parsed.codEnabled) {
        res.status(403).json({ error: 'Cash on Delivery is currently disabled by Redicon Concepts.' });
        return;
      }
    }

    // Verify Razorpay keys BEFORE creating an online-payment order
    const rzpKeyId = process.env['RAZORPAY_KEY_ID'];
    const rzpSecret = process.env['RAZORPAY_KEY_SECRET'];
    if (paymentMethod === 'razorpay') {
      if (!rzpKeyId || !rzpSecret || rzpKeyId.includes('XXXX') || rzpSecret.includes('CHANGE_ME')) {
        res.status(503).json({
          error: 'Razorpay payment gateway keys are not yet configured in server environment variables. Please configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET or contact Redicon Concepts on 8424022111.',
        });
        return;
      }
    }

    const productIds = itemsInput.map((i) => Number(i.productId));
    const dbProducts = await db
      .select()
      .from(products)
      .where(and(inArray(products.id, productIds), eq(products.isActive, true)));

    const prodMap = new Map(dbProducts.map((p) => [p.id, p]));
    let subtotalInr = 0;
    const verifiedItems: Array<{ productId: number; name: string; sku: string; unitPriceInr: number; quantity: number; lineTotalInr: number }> = [];

    for (const item of itemsInput) {
      const pid = Number(item.productId);
      const qty = Math.max(1, Math.floor(Number(item.quantity)));
      const p = prodMap.get(pid);
      if (!p) {
        res.status(400).json({ error: `Product ID ${pid} is no longer available.` });
        return;
      }
      if (p.stockQty < qty) {
        res.status(409).json({ error: `Insufficient stock for ${p.name}. Only ${p.stockQty} available.` });
        return;
      }
      const unitPriceInr = p.discountPriceInr ?? p.priceInr;
      const lineTotalInr = unitPriceInr * qty;
      subtotalInr += lineTotalInr;
      verifiedItems.push({
        productId: p.id,
        name: p.name,
        sku: p.sku,
        unitPriceInr,
        quantity: qty,
        lineTotalInr,
      });
    }

    const couponResult = await computeCouponDiscount(couponCode, subtotalInr);
    if (!couponResult.valid) {
      res.status(400).json({ error: couponResult.message });
      return;
    }

    const discountInr = couponResult.discountInr;
    const discountedSubtotal = Math.max(0, subtotalInr - discountInr);
    const shippingInr = computeShipping(discountedSubtotal);
    const taxInr = Math.round((discountedSubtotal * 18) / 118); // Inclusive 18% GST component
    const totalInr = discountedSubtotal + shippingInr;
    const orderNumber = `RC-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

    const createdOrder = await db.transaction(async (tx) => {
      const [ord] = await tx
        .insert(orders)
        .values({
          orderNumber,
          userId: req.authUser?.id ?? null,
          customerName,
          customerEmail,
          customerPhone,
          shippingAddress,
          city,
          state,
          pincode,
          gstNumber,
          companyName,
          subtotalInr,
          discountInr,
          shippingInr,
          taxInr,
          totalInr,
          couponCode: couponResult.discountInr > 0 ? couponCode : '',
          paymentMethod,
          paymentStatus: 'pending',
          orderStatus: paymentMethod === 'cod' ? 'Confirmed' : 'Pending',
        })
        .returning();

      await tx.insert(orderItems).values(
        verifiedItems.map((vi) => ({
          orderId: ord.id,
          productId: vi.productId,
          productName: vi.name,
          productSku: vi.sku,
          unitPriceInr: vi.unitPriceInr,
          quantity: vi.quantity,
          lineTotalInr: vi.lineTotalInr,
        })),
      );

      await tx.insert(orderStatusHistory).values({
        orderId: ord.id,
        status: ord.orderStatus,
        note: paymentMethod === 'cod' ? 'Order confirmed via Cash on Delivery.' : 'Order created; awaiting Razorpay payment verification.',
        updatedBy: 'system',
      });

      if (paymentMethod === 'cod') {
        for (const vi of verifiedItems) {
          await tx
            .update(products)
            .set({ stockQty: sql`GREATEST(0, ${products.stockQty} - ${vi.quantity})` })
            .where(eq(products.id, vi.productId));
        }
        await tx.insert(payments).values({
          orderId: ord.id,
          gateway: 'cod',
          amountInr: totalInr,
          status: 'created',
        });
      }

      return ord;
    });

    if (paymentMethod === 'cod') {
      if (req.authUser?.id) {
        const userCart = await db.select().from(carts).where(eq(carts.userId, req.authUser.id)).limit(1);
        if (userCart[0]) {
          await db.delete(cartItems).where(eq(cartItems.cartId, userCart[0].id));
        }
      }
      const { whatsappUrl } = await dispatchOrderNotifications(
        {
          orderId: createdOrder.id,
          orderNumber: createdOrder.orderNumber,
          customerName,
          customerEmail,
          customerPhone,
          shippingAddress,
          city,
          state,
          pincode,
          totalInr,
          paymentStatus: createdOrder.paymentStatus,
          orderStatus: createdOrder.orderStatus,
          items: verifiedItems.map((i) => ({ productName: i.name, quantity: i.quantity, lineTotalInr: i.lineTotalInr })),
        },
        'order_placed',
      );
      res.status(201).json({ order: createdOrder, whatsappUrl });
      return;
    }

    // Create official Razorpay Order
    const authHeader = 'Basic ' + Buffer.from(`${rzpKeyId}:${rzpSecret}`).toString('base64');
    const rzpResp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: totalInr * 100, // paise
        currency: 'INR',
        receipt: createdOrder.orderNumber,
        notes: {
          order_id: String(createdOrder.id),
          customer_email: customerEmail,
        },
      }),
    });

    if (!rzpResp.ok) {
      const errText = await rzpResp.text();
      console.error('Razorpay order creation failed:', errText);
      res.status(502).json({ error: 'Unable to initiate payment with Razorpay. Please check gateway credentials or try again.' });
      return;
    }

    const rzpOrder = (await rzpResp.json()) as { id: string; amount: number; currency: string };
    await db.insert(payments).values({
      orderId: createdOrder.id,
      gateway: 'razorpay',
      razorpayOrderId: rzpOrder.id,
      amountInr: totalInr,
      currency: 'INR',
      status: 'created',
      rawPayload: JSON.stringify(rzpOrder),
    });

    res.status(201).json({
      order: createdOrder,
      razorpay: {
        keyId: rzpKeyId,
        razorpayOrderId: rzpOrder.id,
        amountPaise: rzpOrder.amount,
        currency: rzpOrder.currency,
      },
    });
  } catch (err) {
    console.error('Checkout error:', err);
    res.status(500).json({ error: 'Checkout failed. Please review your details and try again.' });
  }
});

ordersRouter.post('/payments/razorpay/verify', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const razorpayOrderId = String(req.body?.razorpay_order_id ?? '');
    const razorpayPaymentId = String(req.body?.razorpay_payment_id ?? '');
    const razorpaySignature = String(req.body?.razorpay_signature ?? '');
    const rzpSecret = process.env['RAZORPAY_KEY_SECRET'];

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || !rzpSecret) {
      res.status(400).json({ error: 'Missing payment verification details.' });
      return;
    }

    // Duplicate payment protection
    const existingVerified = await db
      .select()
      .from(payments)
      .where(eq(payments.razorpayPaymentId, razorpayPaymentId))
      .limit(1);

    if (existingVerified[0] && existingVerified[0].status === 'verified') {
      const [ord] = await db.select().from(orders).where(eq(orders.id, existingVerified[0].orderId)).limit(1);
      res.json({ verified: true, duplicateIgnored: true, order: ord });
      return;
    }

    const expectedSignature = crypto
      .createHmac('sha256', rzpSecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    const sigBuf = Buffer.from(razorpaySignature);
    const expBuf = Buffer.from(expectedSignature);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(400).json({ error: 'Payment signature verification failed.' });
      return;
    }

    const payRows = await db.select().from(payments).where(eq(payments.razorpayOrderId, razorpayOrderId)).limit(1);
    const payment = payRows[0];
    if (!payment) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }

    const updatedOrder = await db.transaction(async (tx) => {
      await tx
        .update(payments)
        .set({
          razorpayPaymentId,
          razorpaySignature,
          status: 'verified',
        })
        .where(eq(payments.id, payment.id));

      const [ord] = await tx
        .update(orders)
        .set({
          paymentStatus: 'paid',
          orderStatus: 'Confirmed',
          updatedAt: new Date(),
        })
        .where(eq(orders.id, payment.orderId))
        .returning();

      await tx.insert(orderStatusHistory).values({
        orderId: ord.id,
        status: 'Confirmed',
        note: `Razorpay payment verified (${razorpayPaymentId}).`,
        updatedBy: 'razorpay_verify',
      });

      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, ord.id));
      for (const item of items) {
        if (item.productId) {
          await tx
            .update(products)
            .set({ stockQty: sql`GREATEST(0, ${products.stockQty} - ${item.quantity})` })
            .where(eq(products.id, item.productId));
        }
      }

      if (ord.userId) {
        const userCart = await tx.select().from(carts).where(eq(carts.userId, ord.userId)).limit(1);
        if (userCart[0]) {
          await tx.delete(cartItems).where(eq(cartItems.cartId, userCart[0].id));
        }
      }

      return { ord, items };
    });

    const { whatsappUrl } = await dispatchOrderNotifications(
      {
        orderId: updatedOrder.ord.id,
        orderNumber: updatedOrder.ord.orderNumber,
        customerName: updatedOrder.ord.customerName,
        customerEmail: updatedOrder.ord.customerEmail,
        customerPhone: updatedOrder.ord.customerPhone,
        shippingAddress: updatedOrder.ord.shippingAddress,
        city: updatedOrder.ord.city,
        state: updatedOrder.ord.state,
        pincode: updatedOrder.ord.pincode,
        totalInr: updatedOrder.ord.totalInr,
        paymentStatus: updatedOrder.ord.paymentStatus,
        orderStatus: updatedOrder.ord.orderStatus,
        items: updatedOrder.items.map((i) => ({
          productName: i.productName,
          quantity: i.quantity,
          lineTotalInr: i.lineTotalInr,
        })),
      },
      'payment_confirmed',
    );

    res.json({ verified: true, order: updatedOrder.ord, whatsappUrl });
  } catch (err) {
    console.error('Razorpay verify error:', err);
    res.status(500).json({ error: 'Payment verification failed.' });
  }
});

ordersRouter.post('/payments/razorpay/webhook', async (req, res) => {
  try {
    const webhookSecret = process.env['RAZORPAY_WEBHOOK_SECRET'];
    const sig = String(req.headers['x-razorpay-signature'] ?? '');
    if (!webhookSecret || !sig) {
      res.status(400).json({ error: 'Webhook secret or signature missing.' });
      return;
    }
    const rawBody = JSON.stringify(req.body);
    const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    if (sig !== expected) {
      res.status(400).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const event = req.body?.event;
    if (event === 'payment.captured') {
      const entity = req.body?.payload?.payment?.entity;
      if (entity?.order_id) {
        const payRows = await db.select().from(payments).where(eq(payments.razorpayOrderId, entity.order_id)).limit(1);
        if (payRows[0]) {
          await db
            .update(payments)
            .set({
              razorpayPaymentId: entity.id,
              status: 'verified',
              webhookVerified: true,
              rawPayload: rawBody,
            })
            .where(eq(payments.id, payRows[0].id));
          await db
            .update(orders)
            .set({ paymentStatus: 'paid', orderStatus: 'Confirmed', updatedAt: new Date() })
            .where(eq(orders.id, payRows[0].orderId));
        }
      }
    }
    res.json({ received: true });
  } catch (err) {
    console.error('Webhook error:', err);
    res.status(500).json({ error: 'Webhook processing error.' });
  }
});

ordersRouter.get('/orders/track', async (req, res) => {
  try {
    const orderNumber = String(req.query['orderNumber'] ?? '').trim().toUpperCase();
    const email = String(req.query['email'] ?? '').trim().toLowerCase();
    if (!orderNumber || !email) {
      res.status(400).json({ error: 'Order number and email address are required.' });
      return;
    }

    const found = await db
      .select()
      .from(orders)
      .where(and(eq(orders.orderNumber, orderNumber), ilike(orders.customerEmail, email)))
      .limit(1);

    if (!found[0]) {
      res.status(404).json({ error: 'No matching order found for that order number and email.' });
      return;
    }

    const [items, history] = await Promise.all([
      db.select().from(orderItems).where(eq(orderItems.orderId, found[0].id)),
      db.select().from(orderStatusHistory).where(eq(orderStatusHistory.orderId, found[0].id)).orderBy(asc(orderStatusHistory.createdAt)),
    ]);

    res.json({ order: found[0], items, history });
  } catch (err) {
    console.error('Order tracking error:', err);
    res.status(500).json({ error: 'Unable to track order.' });
  }
});
