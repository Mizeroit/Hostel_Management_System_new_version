const jwt = require('jsonwebtoken');

function requireAuth(req, res, next) {
  const authorization = String(req.headers.authorization || '').trim();
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';

  if (!token) {
    return res.status(401).json({ message: 'Authentication is required.' });
  }

  try {
    req.admin = jwt.verify(token, process.env.JWT_SECRET);
    return next();
  } catch (error) {
    return res.status(401).json({ message: 'Your session is invalid or has expired.' });
  }
}

module.exports = requireAuth;
