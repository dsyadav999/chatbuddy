import AppError from '../utils/AppError.js';

// Forward unmatched API routes to the central error handler
export default function notFound(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}
