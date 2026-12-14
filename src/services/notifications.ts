import nodemailer from 'nodemailer';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { notifications } from '../db/schema.ts';

interface OrderNotificationPayload {
  orderId: number;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  city: string;
  state: string;
  pincode: string;
  totalInr: number;
  paymentStatus: string;
  orderStatus: string;
  trackingNumber?: string;
  courierName?: string;
  items: Array<{ productName: string; quantity: number; lineTotalInr: number }>;
}

const getAdminNotifyEmail = () => process.env['ADMIN_EMAILS']?.split(',')[0]?.trim() || 'rediconconcepts@gmail.com';
const getWhatsappNumber = () => (process.env['WHATSAPP_BUSINESS_NUMBER'] || '918424022111').replace(/\D/g, '');

function buildTransporter() {
  const host = process.env['SMTP_HOST'];
  const user = process.env['SMTP_USER'];
  const pass = process.env['SMTP_PASS'];
  if (!host || !user || !pass || pass === 'YOUR_APP_PASSWORD') {
    return null;
  }
  const port = Number(process.env['SMTP_PORT'] || 587);
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

async function sendEmailOrLog(opts: {
  orderId?: number;
  reviewId?: number;
  recipient: string;
  eventType: string;
  subject: string;
  html: string;
  textSummary: string;
}): Promise<{ status: string; message: string }> {
  const transporter = buildTransporter();
  let deliveryStatus = 'logged_fallback';
  let errorMessage = '';

  if (transporter) {
    try {
      await transporter.sendMail({
        from: process.env['SMTP_FROM'] || 'Redicon Concepts <rediconconcepts@gmail.com>',
        to: opts.recipient,
        subject: opts.subject,
        text: opts.textSummary,
        html: opts.html,
      });
      deliveryStatus = 'sent';
    } catch (err) {
      deliveryStatus = 'failed';
      errorMessage = err instanceof Error ? err.message : 'SMTP delivery error';
    }
  } else {
    errorMessage = 'SMTP not configured in environment; logged for manual/admin dispatch.';
  }

  await db.insert(notifications).values({
    orderId: opts.orderId ?? null,
    reviewId: opts.reviewId ?? null,
    channel: 'email',
    recipient: opts.recipient,
    eventType: opts.eventType,
    subject: opts.subject,
    payload: opts.textSummary,
    deliveryStatus,
    errorMessage,
  });

  return { status: deliveryStatus, message: errorMessage };
}

export function buildOrderWhatsAppLink(payload: OrderNotificationPayload): string {
  const lines = [
    `Hello Redicon Concepts,`,
    `Order Confirmation: ${payload.orderNumber}`,
    `Customer: ${payload.customerName} (${payload.customerPhone})`,
    `Items:`,
    ...payload.items.map((i) => `- ${i.productName} x ${i.quantity} (INR ${i.lineTotalInr.toLocaleString('en-IN')})`),
    `Total Amount: INR ${payload.totalInr.toLocaleString('en-IN')}`,
    `Payment Status: ${payload.paymentStatus}`,
    `Order Status: ${payload.orderStatus}`,
    `Delivery Address: ${payload.shippingAddress}, ${payload.city}, ${payload.state} - ${payload.pincode}`,
  ];
  if (payload.trackingNumber) {
    lines.push(`Tracking: ${payload.courierName ? payload.courierName + ' ' : ''}${payload.trackingNumber}`);
  }
  return `https://wa.me/${getWhatsappNumber()}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export async function dispatchOrderNotifications(
  payload: OrderNotificationPayload,
  eventType: 'order_placed' | 'payment_confirmed' | 'order_dispatched' | 'order_delivered' | 'order_cancelled',
): Promise<{ whatsappUrl: string }> {
  // Prevent duplicate order confirmation emails for the same order & event
  const existing = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.orderId, payload.orderId),
        eq(notifications.eventType, eventType),
        eq(notifications.channel, 'email'),
      ),
    )
    .limit(1);

  const whatsappUrl = buildOrderWhatsAppLink(payload);

  if (existing.length > 0) {
    return { whatsappUrl };
  }

  const itemsHtml = payload.items
    .map(
      (i) =>
        `<tr><td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;">${i.productName}</td><td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;">${i.quantity}</td><td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;">₹${i.lineTotalInr.toLocaleString('en-IN')}</td></tr>`,
    )
    .join('');

  const itemsText = payload.items
    .map((i) => `${i.productName} x ${i.quantity} = INR ${i.lineTotalInr}`)
    .join('; ');

  const statusHeading = {
    order_placed: `Order Received — ${payload.orderNumber}`,
    payment_confirmed: `Payment Confirmed — ${payload.orderNumber}`,
    order_dispatched: `Order Dispatched — ${payload.orderNumber}`,
    order_delivered: `Order Delivered — ${payload.orderNumber}`,
    order_cancelled: `Order Cancelled — ${payload.orderNumber}`,
  }[eventType];

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;color:#0f172a;">
      <h2 style="margin-bottom:8px;">Redicon Concepts — ${statusHeading}</h2>
      <p>Dear ${payload.customerName},</p>
      <p>Your order <strong>${payload.orderNumber}</strong> is currently <strong>${payload.orderStatus}</strong> (Payment: <strong>${payload.paymentStatus}</strong>).</p>
      ${payload.trackingNumber ? `<p>Tracking Details: <strong>${payload.courierName || 'Courier'} — ${payload.trackingNumber}</strong></p>` : ''}
      <table style="width:100%;border-collapse:collapse;margin:16px 0;">
        <thead><tr style="background:#f8fafc;text-align:left;"><th style="padding:8px 10px;">Item</th><th style="padding:8px 10px;">Qty</th><th style="padding:8px 10px;">Total</th></tr></thead>
        <tbody>${itemsHtml}</tbody>
      </table>
      <p><strong>Grand Total: ₹${payload.totalInr.toLocaleString('en-IN')}</strong></p>
      <p>Delivery Address: ${payload.shippingAddress}, ${payload.city}, ${payload.state} - ${payload.pincode}</p>
      <p style="font-size:13px;color:#475569;">Need help? Call 022 24101144 / 8424022111 or email rediconconcepts@gmail.com.</p>
    </div>
  `;

  const textSummary = `${statusHeading} | Customer: ${payload.customerName} (${payload.customerPhone}) | Items: ${itemsText} | Total: INR ${payload.totalInr} | Payment: ${payload.paymentStatus} | Status: ${payload.orderStatus}`;

  // Customer email
  await sendEmailOrLog({
    orderId: payload.orderId,
    recipient: payload.customerEmail,
    eventType,
    subject: `Redicon Concepts: ${statusHeading}`,
    html,
    textSummary,
  });

  // Admin notification to rediconconcepts@gmail.com
  const adminEmail = getAdminNotifyEmail();
  await sendEmailOrLog({
    orderId: payload.orderId,
    recipient: adminEmail,
    eventType: `admin_${eventType}`,
    subject: `[Admin Alert] ${statusHeading} (₹${payload.totalInr.toLocaleString('en-IN')})`,
    html,
    textSummary,
  });

  // Log WhatsApp click-to-chat payload
  await db.insert(notifications).values({
    orderId: payload.orderId,
    channel: 'whatsapp',
    recipient: payload.customerPhone,
    eventType,
    subject: statusHeading,
    payload: whatsappUrl,
    deliveryStatus: 'logged_fallback',
    errorMessage: 'Free click-to-WhatsApp link generated (WhatsApp Business API requires paid template fees).',
  });

  // Optional SMS hook (non-blocking)
  await db.insert(notifications).values({
    orderId: payload.orderId,
    channel: 'sms',
    recipient: payload.customerPhone,
    eventType,
    subject: statusHeading,
    payload: `Redicon Concepts: Order ${payload.orderNumber} is ${payload.orderStatus}. Total INR ${payload.totalInr}.`,
    deliveryStatus: 'skipped',
    errorMessage: 'Optional SMS provider not configured (DLT-registered SMS incurs per-message carrier fees).',
  });

  return { whatsappUrl };
}

export async function dispatchReviewNotification(opts: {
  reviewId: number;
  productName: string;
  reviewerName: string;
  rating: number;
  title: string;
  comment: string;
  isVerifiedPurchase: boolean;
}) {
  const adminEmail = getAdminNotifyEmail();
  const textSummary = `New Review for ${opts.productName} (${opts.rating}/5) by ${opts.reviewerName} [Verified: ${opts.isVerifiedPurchase}]: "${opts.title}" - ${opts.comment}`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;color:#0f172a;">
      <h3>New Customer Review Submitted</h3>
      <p><strong>Product:</strong> ${opts.productName}</p>
      <p><strong>Reviewer:</strong> ${opts.reviewerName} (${opts.isVerifiedPurchase ? 'Verified Purchase' : 'Unverified'})</p>
      <p><strong>Rating:</strong> ${opts.rating} / 5</p>
      <p><strong>Title:</strong> ${opts.title}</p>
      <p>${opts.comment}</p>
      <p>Please review and approve/reject this submission in the Redicon Concepts Admin Dashboard.</p>
    </div>
  `;

  await sendEmailOrLog({
    reviewId: opts.reviewId,
    recipient: adminEmail,
    eventType: 'review_submitted',
    subject: `[Review Moderation] ${opts.rating}★ on ${opts.productName}`,
    html,
    textSummary,
  });

  const waUrl = `https://wa.me/${getWhatsappNumber()}?text=${encodeURIComponent(textSummary)}`;
  await db.insert(notifications).values({
    reviewId: opts.reviewId,
    channel: 'whatsapp',
    recipient: getWhatsappNumber(),
    eventType: 'review_submitted',
    subject: `Review on ${opts.productName}`,
    payload: waUrl,
    deliveryStatus: 'logged_fallback',
    errorMessage: 'Click-to-WhatsApp moderation notification link generated.',
  });
}
