const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const path = require('path');
require('dotenv').config();

const { errorHandler, notFound } = require('./src/middleware/errorMiddleware');

const userRoutes = require('./src/routes/userRoutes');
const propertyRoutes = require('./src/routes/propertyRoutes');
const projectRoutes = require('./src/routes/projectRoutes');
const inquiryRoutes = require('./src/routes/inquiryRoutes');
const reviewRoutes = require('./src/routes/reviewRoutes');
const contentRoutes = require('./src/routes/contentRoutes');
const favoriteRoutes = require('./src/routes/favoriteRoutes');
const dashboardRoutes = require('./src/routes/dashboardRoutes');

const app = express();
const PORT = process.env.PORT || 5000;

// Configure EJS view engine for backend dashboard
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'src/views'));

// CORS configuration supporting credentials and custom ports
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5000',
  'https://jalaramestate.com',
  'https://www.jalaramestate.com',
  'https://shreejalaramestateagency.com',
  'https://www.shreejalaramestateagency.com',
  process.env.FRONTEND_URL
].filter(Boolean).map(url => url.replace(/\/$/, ''));

app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (mobile apps, curl, Postman)
    if (!origin) return callback(null, true);

    const cleanOrigin = origin.replace(/\/$/, '');

    // Allow: exact origins list, any vercel.app subdomain, localhost, or shreejalaramestateagency.com subdomains
    const isAllowed =
      allowedOrigins.includes(cleanOrigin) ||
      cleanOrigin.endsWith('.vercel.app') ||
      cleanOrigin.endsWith('.shreejalaramestateagency.com') ||
      cleanOrigin === 'https://shreejalaramestateagency.com' ||
      cleanOrigin === 'https://www.shreejalaramestateagency.com' ||
      /^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/.test(cleanOrigin);

    if (!isAllowed) {
      const msg = `CORS policy blocked access from origin: ${origin}`;
      return callback(new Error(msg), false);
    }
    return callback(null, true);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin']
}));

// Request loggers & parsers
if (process.env.NODE_ENV !== 'production') {
  app.use(morgan('dev'));
}
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Static folder configuration for uploaded local files (serve from /tmp on Vercel)
const isVercel = !!(process.env.VERCEL || process.env.NOW_REGION || __dirname.includes('/var/task') || __dirname.includes('var/task') || __dirname.includes('vercel'));
const staticUploadsDir = isVercel ? '/tmp' : path.join(__dirname, 'public/uploads');
app.use('/uploads', express.static(staticUploadsDir));

// Disable stale HTTP caching on dynamic API responses
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

// Main API Router Mount
app.use('/api/users', userRoutes);
app.use('/api/properties', propertyRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/inquiries', inquiryRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/content', contentRoutes);
app.use('/api/favorites', favoriteRoutes);

// Mount Admin Web Panel Dashboard Router
app.use('/admin', dashboardRoutes);

// Redirect root to Admin Dashboard
app.get('/', (req, res) => {
  res.redirect('/admin');
});

// SEO routes manifest for prerender & sitemap
app.get('/api/seo/routes', async (req, res) => {
  const todayIso = new Date().toISOString().split('T')[0];
  const staticRoutes = [
    { path: '/', changefreq: 'daily', priority: '1.0', lastmod: todayIso },
    { path: '/aboutus', changefreq: 'monthly', priority: '0.8', lastmod: todayIso },
    { path: '/projects', changefreq: 'weekly', priority: '0.9', lastmod: todayIso },
    { path: '/contactus', changefreq: 'monthly', priority: '0.8', lastmod: todayIso },
    { path: '/search', changefreq: 'daily', priority: '0.9', lastmod: todayIso },
    { path: '/reviews', changefreq: 'weekly', priority: '0.7', lastmod: todayIso },
    { path: '/residential', changefreq: 'daily', priority: '0.9', lastmod: todayIso },
    { path: '/commercial', changefreq: 'daily', priority: '0.9', lastmod: todayIso }
  ];

  try {
    const { supabase, isConfigured } = require('./src/config/supabaseClient');
    if (!isConfigured) {
      return res.status(200).json({ success: true, data: staticRoutes });
    }

    const [{ data: projects }, { data: properties }] = await Promise.all([
      supabase
        .from('projects')
        .select('slug, title, description, location, address, project_type, status, images, faqs, updated_at, created_at'),
      supabase
        .from('properties')
        .select('id, title, description, transaction_type, property_type, category, location, address, price, sqt, bedrooms, images, updated_at, created_at')
    ]);

    const slugify = (val = '') =>
      String(val).toLowerCase().trim().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

    const toDateOnly = (val) => {
      if (!val) return todayIso;
      const d = new Date(val);
      return Number.isNaN(d.getTime()) ? todayIso : d.toISOString().split('T')[0];
    };

    const projectRoutes = (projects || [])
      .map((p) => {
        const slug = p.slug || slugify(p.title);
        if (!slug) return null;
        return {
          path: `/project/${slug}`,
          type: 'project',
          changefreq: 'weekly',
          priority: '0.8',
          lastmod: toDateOnly(p.updated_at || p.created_at),
          title: p.title || '',
          description: p.description || '',
          location: p.location || 'Surat',
          address: p.address || '',
          projectType: p.project_type || '',
          status: p.status || '',
          image: Array.isArray(p.images) ? p.images[0] || '' : '',
          images: Array.isArray(p.images) ? p.images : [],
          faqs: Array.isArray(p.faqs) ? p.faqs : [],
        };
      })
      .filter(Boolean);

    const propertyRoutes = (properties || []).map((p) => {
      const s = slugify(p.title);
      return {
        path: `/property/${p.id}${s ? `-${s}` : ''}`,
        type: 'property',
        changefreq: 'daily',
        priority: '0.8',
        lastmod: toDateOnly(p.updated_at || p.created_at),
        title: p.title || '',
        description: p.description || '',
        location: p.location || 'Surat',
        address: p.address || '',
        transactionType: p.transaction_type || '',
        propertyType: p.property_type || '',
        subCategory: p.category || '',
        price: p.price || null,
        sqt: p.sqt || null,
        bedrooms: p.bedrooms || '',
        image: Array.isArray(p.images) ? p.images[0] || '' : '',
        images: Array.isArray(p.images) ? p.images : [],
      };
    });

    return res.status(200).json({
      success: true,
      data: [...staticRoutes, ...projectRoutes, ...propertyRoutes]
    });
  } catch {
    return res.status(200).json({ success: true, data: staticRoutes });
  }
});

// Dynamic XML sitemap endpoint for crawlers
app.get('/api/sitemap.xml', async (req, res) => {
  const siteUrl = (process.env.FRONTEND_URL || 'https://jalaramestate.com').replace(/\/+$/, '');
  const escapeXml = (str = '') =>
    String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  try {
    const todayIso = new Date().toISOString().split('T')[0];
    const urls = [
      { path: '/', changefreq: 'daily', priority: '1.0', lastmod: todayIso },
      { path: '/residential', changefreq: 'daily', priority: '0.9', lastmod: todayIso },
      { path: '/commercial', changefreq: 'daily', priority: '0.9', lastmod: todayIso },
      { path: '/projects', changefreq: 'weekly', priority: '0.9', lastmod: todayIso },
      { path: '/search', changefreq: 'daily', priority: '0.8', lastmod: todayIso },
      { path: '/aboutus', changefreq: 'monthly', priority: '0.8', lastmod: todayIso },
      { path: '/contactus', changefreq: 'monthly', priority: '0.8', lastmod: todayIso },
      { path: '/reviews', changefreq: 'weekly', priority: '0.7', lastmod: todayIso }
    ];

    const { supabase, isConfigured } = require('./src/config/supabaseClient');
    if (isConfigured) {
      const [{ data: projects }, { data: properties }] = await Promise.all([
        supabase.from('projects').select('slug, title, images, updated_at, created_at'),
        supabase.from('properties').select('id, title, images, updated_at, created_at')
      ]);

      const slugify = (val = '') =>
        String(val).toLowerCase().trim().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

      (projects || []).forEach((p) => {
        const slug = p.slug || slugify(p.title);
        if (!slug) return;
        urls.push({
          path: `/project/${slug}`,
          changefreq: 'weekly',
          priority: '0.8',
          lastmod: (p.updated_at || p.created_at || todayIso).slice(0, 10),
          image: Array.isArray(p.images) ? p.images[0] : ''
        });
      });

      (properties || []).forEach((p) => {
        const s = slugify(p.title);
        urls.push({
          path: `/property/${p.id}${s ? `-${s}` : ''}`,
          changefreq: 'daily',
          priority: '0.8',
          lastmod: (p.updated_at || p.created_at || todayIso).slice(0, 10),
          image: Array.isArray(p.images) ? p.images[0] : ''
        });
      });
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls
      .map((u) => {
        const imgAbs = u.image
          ? /^https?:\/\//i.test(u.image)
            ? u.image
            : `${siteUrl}${u.image.startsWith('/') ? u.image : `/${u.image}`}`
          : '';
        const imgXml = imgAbs ? `\n    <image:image><image:loc>${escapeXml(imgAbs)}</image:loc></image:image>` : '';
        return `  <url>\n    <loc>${escapeXml(`${siteUrl}${u.path}`)}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>${imgXml}\n  </url>`;
      })
      .join('\n')}\n</urlset>`;

    res.set('Content-Type', 'application/xml; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(xml);
  } catch (err) {
    return res.status(500).send('Unable to generate sitemap');
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  const { isConfigured } = require('./src/config/supabaseClient');
  res.status(200).json({
    success: true,
    message: 'Backend API is running.',
    timestamp: new Date(),
    supabaseConfigured: isConfigured
  });
});

// Fallback Middlewares
app.use(notFound);
app.use(errorHandler);

if (process.env.NODE_ENV !== 'production' || !process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server is running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
  });
}

module.exports = app;
