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
  const staticRoutes = [
    { path: '/' },
    { path: '/aboutus' },
    { path: '/projects' },
    { path: '/contactus' },
    { path: '/search' },
    { path: '/reviews' },
    { path: '/residential' },
    { path: '/commercial' }
  ];

  try {
    const { supabase, isConfigured } = require('./src/config/supabaseClient');
    if (!isConfigured) {
      return res.status(200).json({ success: true, data: staticRoutes });
    }

    const [{ data: projects }, { data: properties }] = await Promise.all([
      supabase.from('projects').select('slug, title'),
      supabase.from('properties').select('id, title')
    ]);

    const slugify = (val = '') =>
      String(val).toLowerCase().trim().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

    const projectRoutes = (projects || [])
      .map((p) => ({ path: `/project/${p.slug || slugify(p.title)}` }))
      .filter((r) => r.path !== '/project/');

    const propertyRoutes = (properties || [])
      .map((p) => {
        const s = slugify(p.title);
        return { path: `/property/${p.id}${s ? `-${s}` : ''}` };
      });

    return res.status(200).json({
      success: true,
      data: [...staticRoutes, ...projectRoutes, ...propertyRoutes]
    });
  } catch {
    return res.status(200).json({ success: true, data: staticRoutes });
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
