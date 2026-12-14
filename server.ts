import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { categories, products } from './src/db/schema.ts';
import { storefrontRouter } from './src/routes/storefront.ts';
import { authRouter } from './src/routes/auth.ts';
import { ordersRouter } from './src/routes/orders.ts';
import { adminRouter } from './src/routes/admin.ts';

dotenv.config();

const app = express();
const PORT = 3000;

app.set('trust proxy', 1);

// Basic security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Simple sliding-window in-memory rate limiter for API routes
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
app.use('/api', (req, res, next) => {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  bucket.count += 1;
  if (bucket.count > 240) {
    res.status(429).json({ error: 'Too many requests. Please slow down briefly.' });
    return;
  }
  next();
});

app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: true }));

// API Routes
app.use('/api', storefrontRouter);
app.use('/api', authRouter);
app.use('/api', ordersRouter);
app.use('/api/admin', adminRouter);

// Dynamic SEO Sitemap & Robots.txt
app.get('/robots.txt', (req, res) => {
  const baseUrl = process.env['APP_URL'] || `${req.protocol}://${req.get('host')}`;
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin/\nSitemap: ${baseUrl}/sitemap.xml\n`);
});

app.get('/sitemap.xml', async (req, res) => {
  const baseUrl = process.env['APP_URL'] || `${req.protocol}://${req.get('host')}`;
  try {
    const [cats, prods] = await Promise.all([
      db.select({ slug: categories.slug }).from(categories).where(eq(categories.isActive, true)),
      db.select({ slug: products.slug }).from(products).where(eq(products.isActive, true)),
    ]);
    const staticPages = ['/', '/shop.html', '/ai-finder.html', '/about.html', '/contact.html', '/reviews.html', '/faq.html', '/policies.html', '/track-order.html'];
    const urls = [
      ...staticPages.map((p) => `<url><loc>${baseUrl}${p}</loc></url>`),
      ...cats.map((c) => `<url><loc>${baseUrl}/shop.html?category=${encodeURIComponent(c.slug)}</loc></url>`),
      ...prods.map((p) => `<url><loc>${baseUrl}/product.html?slug=${encodeURIComponent(p.slug)}</loc></url>`),
    ];
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`);
  } catch {
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>`);
  }
});

// Static assets & uploaded images
app.use('/assets', express.static(path.resolve('public', 'assets')));
app.use('/src/assets', express.static(path.resolve('src/assets')));
const uploadsPath = process.env['VERCEL']
  ? path.join('/tmp', 'uploads')
  : path.resolve('uploads');
if (!fs.existsSync(uploadsPath)) {
  fs.mkdirSync(uploadsPath, { recursive: true });
}
app.use('/uploads', express.static(uploadsPath));

// Serve Vanilla HTML/CSS/JS Storefront & Admin Dashboard
const frontendDir = path.resolve('frontend');
app.use(express.static(frontendDir, { extensions: ['html'] }));

// Clean extensionless /admin route
app.get('/admin', (_req, res) => {
  res.sendFile(path.join(frontendDir, 'admin', 'dashboard.html'));
});

app.get('/', (_req, res) => {
  res.sendFile(path.join(frontendDir, 'index.html'));
});

if (!process.env['VERCEL']) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Redicon Concepts server listening on http://localhost:${PORT}`);
  });
}

export default app;
