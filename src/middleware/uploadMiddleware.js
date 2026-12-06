const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { supabaseAdmin, isAdminConfigured } = require('../config/supabaseClient');

const isVercel = !!(
  process.env.VERCEL ||
  process.env.NOW_REGION ||
  __dirname.includes('/var/task') ||
  __dirname.includes('var/task') ||
  __dirname.includes('vercel')
);
const uploadDir = isVercel ? '/tmp' : path.join(__dirname, '../../public/uploads');

// Ensure upload directory exists safely
try {
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
} catch (error) {
  console.warn("Warning: Could not create upload directory on startup:", error.message);
}

// Set up storage engine
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, file.fieldname + '-' + uniqueSuffix + ext);
  }
});

// File filter (images, videos, and PDFs/brochures)
const fileFilter = (req, file, cb) => {
  const allowedExtensions = [
    '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg', '.jfif',
    '.mp4', '.webm', '.mov', '.m4v',
    '.pdf'
  ];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowedExtensions.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error(`Invalid file type (${ext}). Allowed: images, MP4/WebM/MOV videos, or PDF.`), false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: { fileSize: 50 * 1024 * 1024 } // 50MB local (note: Vercel serverless limit is 4.5MB)
});

// Upload a single file to Supabase Storage — returns public URL or throws
const uploadFileToSupabase = async (file) => {
  const fileBuffer = fs.readFileSync(file.path);
  const filePath = file.filename;

  const { error } = await supabaseAdmin.storage
    .from('uploads')
    .upload(filePath, fileBuffer, {
      contentType: file.mimetype || 'application/octet-stream',
      upsert: true
    });

  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}. Make sure the 'uploads' bucket exists and is public in your Supabase dashboard.`);
  }

  const { data: { publicUrl } } = supabaseAdmin.storage
    .from('uploads')
    .getPublicUrl(filePath);

  file.supabaseUrl = publicUrl;

  try { fs.unlinkSync(file.path); } catch (_) {}

  return publicUrl;
};

// Middleware: upload all files to Supabase Storage
const uploadToSupabaseMiddleware = async (req, res, next) => {
  if (!isAdminConfigured) {
    return next();
  }

  const allFiles = [];
  if (req.file) {
    allFiles.push(req.file);
  }
  if (req.files) {
    if (Array.isArray(req.files)) {
      allFiles.push(...req.files);
    } else if (typeof req.files === 'object') {
      for (const key of Object.keys(req.files)) {
        allFiles.push(...req.files[key]);
      }
    }
  }

  if (allFiles.length === 0) {
    return next();
  }

  try {
    for (const file of allFiles) {
      await uploadFileToSupabase(file);
    }
    next();
  } catch (err) {
    console.error("Supabase Storage Upload Error:", err.message);

    if (isVercel) {
      const accept = req.headers['accept'] || '';
      if (accept.includes('text/html')) {
        return res.status(503).send(`
          <html><body style="font-family:sans-serif;padding:2rem;background:#fef2f2;color:#991b1b">
            <h2>Media Upload Failed</h2>
            <p><strong>Error:</strong> ${err.message}</p>
            <a href="javascript:history.back()" style="color:#1d4ed8">&larr; Go Back</a>
          </body></html>
        `);
      }
      return res.status(503).json({
        success: false,
        message: err.message
      });
    }

    console.warn("Continuing with local file path (non-Vercel environment)");
    next();
  }
};

module.exports = {
  upload,
  uploadToSupabase: uploadToSupabaseMiddleware
};
