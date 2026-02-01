/**
 * Users Routes
 * GET    /api/users/:id
 * PUT    /api/users/:id
 */

const express = require('express');
const { body, validationResult } = require('express-validator');
const db = require('../models/database');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

/**
 * Get user profile
 * GET /api/users/:id
 */
router.get('/:id', authenticate, (req, res) => {
    try {
        const user = db.prepare(`
            SELECT id, email, name, role, company, bio, created_at
            FROM users WHERE id = ?
        `).get(req.params.id);
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        // Only show full details to self or admins
        if (req.user.id !== user.id && req.user.role !== 'admin') {
            delete user.email;
        }
        
        res.json({ user });
    } catch (error) {
        console.error('Get user error:', error);
        res.status(500).json({ error: 'Failed to get user' });
    }
});

/**
 * Update user profile
 * PUT /api/users/:id
 */
router.put('/:id', authenticate, [
    body('name').optional().trim().notEmpty(),
    body('company').optional().trim(),
    body('bio').optional().trim()
], (req, res) => {
    try {
        // Can only update own profile (unless admin)
        if (req.user.id !== req.params.id && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Cannot update other users' });
        }
        
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }
        
        const { name, company, bio } = req.body;
        const updates = [];
        const values = [];
        
        if (name) {
            updates.push('name = ?');
            values.push(name);
        }
        if (company !== undefined) {
            updates.push('company = ?');
            values.push(company || null);
        }
        if (bio !== undefined) {
            updates.push('bio = ?');
            values.push(bio || null);
        }
        
        if (updates.length === 0) {
            return res.status(400).json({ error: 'No fields to update' });
        }
        
        updates.push('updated_at = CURRENT_TIMESTAMP');
        values.push(req.params.id);
        
        db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values);
        
        const user = db.prepare(`
            SELECT id, email, name, role, company, bio, created_at, updated_at
            FROM users WHERE id = ?
        `).get(req.params.id);
        
        res.json({ message: 'Profile updated', user });
    } catch (error) {
        console.error('Update user error:', error);
        res.status(500).json({ error: 'Failed to update user' });
    }
});

module.exports = router;
