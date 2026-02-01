/**
 * Splattur API Server
 * Case-Based Hiring Platform
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');

// Import routes
const authRoutes = require('./routes/auth');
const usersRoutes = require('./routes/users');
const casesRoutes = require('./routes/cases');
const submissionsRoutes = require('./routes/submissions');
const evaluationsRoutes = require('./routes/evaluations');

// Import database
const db = require('./models/database');

const app = express();
const PORT = process.env.PORT || 3001;

// ======================
// Serve Frontend (Production)
// ======================
app.use(express.static(path.join(__dirname, 'public')));

// ======================
// Middleware
// ======================

// Security headers
app.use(helmet({
    contentSecurityPolicy: false // Allow inline scripts for the React frontend
}));

// CORS - allow all origins in dev, restrict in production
app.use(cors({
    origin: process.env.NODE_ENV === 'production' 
        ? process.env.CORS_ORIGIN || true 
        : '*',
    credentials: true
}));

// Request logging
app.use(morgan('dev'));

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ======================
// API Routes
// ======================

app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/cases', casesRoutes);
app.use('/api/submissions', submissionsRoutes);
app.use('/api/evaluations', evaluationsRoutes);

// Health check
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'ok', 
        timestamp: new Date().toISOString(),
        version: '1.0.0'
    });
});

// ======================
// SPA Catch-All (serve frontend for non-API routes)
// ======================
app.get('*', (req, res, next) => {
    // Skip API routes
    if (req.path.startsWith('/api')) {
        return next();
    }
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ======================
// Error Handling
// ======================

// 404 handler
app.use((req, res, next) => {
    res.status(404).json({ 
        error: 'Not Found',
        message: `Cannot ${req.method} ${req.path}`
    });
});

// Global error handler
app.use((err, req, res, next) => {
    console.error('Error:', err);
    
    // Validation errors
    if (err.name === 'ValidationError') {
        return res.status(400).json({
            error: 'Validation Error',
            details: err.details || err.message
        });
    }
    
    // JWT errors
    if (err.name === 'JsonWebTokenError') {
        return res.status(401).json({
            error: 'Invalid token'
        });
    }
    
    if (err.name === 'TokenExpiredError') {
        return res.status(401).json({
            error: 'Token expired'
        });
    }
    
    // Default error
    res.status(err.status || 500).json({
        error: err.message || 'Internal Server Error',
        ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    });
});

// ======================
// Start Server
// ======================

app.listen(PORT, () => {
    console.log(`
╔═══════════════════════════════════════════╗
║                                           ║
║   🎯 Splattur API Server                  ║
║   Case-Based Hiring Platform              ║
║                                           ║
║   Running on: http://localhost:${PORT}       ║
║   Environment: ${process.env.NODE_ENV || 'development'}              ║
║                                           ║
╚═══════════════════════════════════════════╝
    `);
});

module.exports = app;
