const errorHandler = (err, req, res, next) => {
  const statusCode = res.statusCode === 200 ? 500 : res.statusCode;
  console.error(`[Error] ${req.method} ${req.url} - ${err.message}`);
  if (err.stack && process.env.NODE_ENV !== 'production') {
    console.error(err.stack);
  }

  const wantsHtml =
    req.originalUrl.startsWith('/admin') &&
    (req.headers['accept'] || '').includes('text/html');

  if (wantsHtml) {
    return res.status(statusCode).send(`
      <html><body style="font-family:sans-serif;padding:2rem;background:#fef2f2;color:#991b1b">
        <h2>Request Error (${statusCode})</h2>
        <p>${String(err.message || 'An unexpected error occurred.').replace(/</g, '&lt;')}</p>
        <a href="javascript:history.back()" style="color:#1d4ed8;font-weight:bold">&larr; Go Back</a>
      </body></html>
    `);
  }

  res.status(statusCode).json({
    success: false,
    message: err.message || 'An unexpected server error occurred.',
    errors: err.errors || null,
    stack: process.env.NODE_ENV === 'production' ? null : err.stack
  });
};

const notFound = (req, res, next) => {
  const error = new Error(`Not Found - ${req.originalUrl}`);
  res.status(404);
  next(error);
};

module.exports = {
  errorHandler,
  notFound
};
