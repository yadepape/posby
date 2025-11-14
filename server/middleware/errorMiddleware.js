const notFound = (req, res, next) => {
  const error = new Error(`Route non trouvée - ${req.originalUrl}`);
  res.status(404);
  next(error);
};

const errorHandler = (err, req, res, next) => {
  let statusCode = res.statusCode === 200 ? 500 : res.statusCode;
  let message = err.message;

  // Erreurs Sequelize
  if (err.name === 'SequelizeValidationError') {
    statusCode = 400;
    message = 'Erreur de validation';
    const errors = err.errors.map(error => ({
      field: error.path,
      message: error.message
    }));
    
    return res.status(statusCode).json({
      success: false,
      message,
      errors,
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    });
  }

  if (err.name === 'SequelizeUniqueConstraintError') {
    statusCode = 409;
    message = 'Conflit - Cette ressource existe déjà';
    const errors = err.errors.map(error => ({
      field: error.path,
      message: `${error.path} doit être unique`
    }));
    
    return res.status(statusCode).json({
      success: false,
      message,
      errors,
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    });
  }

  if (err.name === 'SequelizeForeignKeyConstraintError') {
    statusCode = 400;
    message = 'Erreur de contrainte - Référence invalide';
    
    return res.status(statusCode).json({
      success: false,
      message,
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    });
  }

  if (err.name === 'SequelizeDatabaseError') {
    statusCode = 500;
    message = 'Erreur de base de données';
    
    return res.status(statusCode).json({
      success: false,
      message,
      ...(process.env.NODE_ENV === 'development' && { 
        stack: err.stack,
        sql: err.sql 
      })
    });
  }

  // Erreurs JWT
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Token invalide';
  }

  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Token expiré';
  }

  // Erreurs de validation Joi
  if (err.isJoi) {
    statusCode = 400;
    message = 'Erreur de validation';
    const errors = err.details.map(detail => ({
      field: detail.path.join('.'),
      message: detail.message
    }));
    
    return res.status(statusCode).json({
      success: false,
      message,
      errors,
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    });
  }

  // Erreurs de cast MongoDB (si utilisé)
  if (err.name === 'CastError') {
    statusCode = 400;
    message = 'Ressource non trouvée';
  }

  // Erreurs de fichier trop volumineux
  if (err.code === 'LIMIT_FILE_SIZE') {
    statusCode = 413;
    message = 'Fichier trop volumineux';
  }

  // Erreurs de syntaxe JSON
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    message = 'JSON invalide';
  }

  // Log des erreurs en production
  if (process.env.NODE_ENV === 'production') {
    console.error('Erreur:', {
      message: err.message,
      stack: err.stack,
      url: req.originalUrl,
      method: req.method,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      timestamp: new Date().toISOString()
    });
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(process.env.NODE_ENV === 'development' && { 
      stack: err.stack,
      url: req.originalUrl,
      method: req.method
    })
  });
};

module.exports = {
  notFound,
  errorHandler
};
