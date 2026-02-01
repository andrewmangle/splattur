/**
 * Cases Routes
 * GET    /api/cases              - List all published cases
 * GET    /api/cases/:id          - Get case details
 * POST   /api/cases              - Create new case (creators only)
 * PUT    /api/cases/:id          - Update case (owner only)
 * POST   /api/cases/:id/publish  - Publish case
 * DELETE /api/cases/:id          - Delete/archive case
 */

const express = require('express');
const { body, query, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/database');
const { authenticate, optionalAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

/**
 * List published cases
 * GET /api/cases
 */
router.get('/', optionalAuth, (req, res) => {
    try {
        const { domain, difficulty, search, limit = 20, offset = 0 } = req.query;
        
        let whereClause = "WHERE c.status = 'published' AND c.is_public = 1";
        const params = [];
        
        if (domain) {
            whereClause += " AND c.domain LIKE ?";
            params.push(`%${domain}%`);
        }
        
        if (difficulty) {
            whereClause += " AND c.difficulty = ?";
            params.push(difficulty);
        }
        
        if (search) {
            whereClause += " AND (c.title LIKE ? OR c.description LIKE ?)";
            params.push(`%${search}%`, `%${search}%`);
        }
        
        params.push(parseInt(limit), parseInt(offset));
        
        const cases = db.prepare(`
            SELECT 
                c.*,
                u.name as creator_name,
                (SELECT COUNT(*) FROM submissions s WHERE s.case_id = c.id AND s.status != 'in_progress') as submission_count,
                (SELECT AVG(s.time_spent_seconds) FROM submissions s WHERE s.case_id = c.id AND s.status != 'in_progress') as avg_time_seconds
            FROM cases c
            JOIN users u ON c.creator_id = u.id
            ${whereClause}
            ORDER BY c.published_at DESC
            LIMIT ? OFFSET ?
        `).all(...params);
        
        // Get constraints count for each case
        const casesWithCounts = cases.map(c => {
            const constraints = db.prepare('SELECT COUNT(*) as count FROM case_constraints WHERE case_id = ?').get(c.id);
            return {
                ...c,
                constraint_count: constraints.count,
                avg_completion_time: c.avg_time_seconds ? Math.round(c.avg_time_seconds / 60) + ' min' : null
            };
        });
        
        const total = db.prepare(`
            SELECT COUNT(*) as count FROM cases c ${whereClause.replace('LIMIT ? OFFSET ?', '')}
        `).get(...params.slice(0, -2));
        
        res.json({
            cases: casesWithCounts,
            pagination: {
                total: total.count,
                limit: parseInt(limit),
                offset: parseInt(offset)
            }
        });
    } catch (error) {
        console.error('List cases error:', error);
        res.status(500).json({ error: 'Failed to list cases' });
    }
});

/**
 * Get case details with all components
 * GET /api/cases/:id
 */
router.get('/:id', optionalAuth, (req, res) => {
    try {
        const caseData = db.prepare(`
            SELECT c.*, u.name as creator_name
            FROM cases c
            JOIN users u ON c.creator_id = u.id
            WHERE c.id = ?
        `).get(req.params.id);
        
        if (!caseData) {
            return res.status(404).json({ error: 'Case not found' });
        }
        
        // Check access - draft cases only visible to owner
        if (caseData.status === 'draft' && (!req.user || req.user.id !== caseData.creator_id)) {
            return res.status(404).json({ error: 'Case not found' });
        }
        
        // Get constraints
        const constraints = db.prepare(`
            SELECT * FROM case_constraints 
            WHERE case_id = ? 
            ORDER BY order_index
        `).all(req.params.id);
        
        // Get signal dimensions
        const signalDimensions = db.prepare(`
            SELECT * FROM signal_dimensions 
            WHERE case_id = ? 
            ORDER BY order_index
        `).all(req.params.id);
        
        // Get flags
        const flags = db.prepare(`
            SELECT * FROM case_flags 
            WHERE case_id = ? 
            ORDER BY flag_type, order_index
        `).all(req.params.id);
        
        const redFlags = flags.filter(f => f.flag_type === 'red');
        const greenFlags = flags.filter(f => f.flag_type === 'green');
        
        // Get stats
        const stats = db.prepare(`
            SELECT 
                COUNT(*) as submission_count,
                AVG(time_spent_seconds) as avg_time_seconds
            FROM submissions 
            WHERE case_id = ? AND status != 'in_progress'
        `).get(req.params.id);
        
        res.json({
            case: {
                ...caseData,
                constraints,
                signalDimensions,
                redFlags,
                greenFlags,
                stats: {
                    submissionCount: stats.submission_count || 0,
                    avgCompletionTime: stats.avg_time_seconds 
                        ? Math.round(stats.avg_time_seconds / 60) + ' min' 
                        : null
                }
            }
        });
    } catch (error) {
        console.error('Get case error:', error);
        res.status(500).json({ error: 'Failed to get case' });
    }
});

/**
 * Create new case
 * POST /api/cases
 */
router.post('/', authenticate, requireRole('creator', 'admin'), [
    body('title').trim().notEmpty().isLength({ max: 255 }),
    body('domain').trim().notEmpty(),
    body('description').trim().notEmpty(),
    body('deliverable').trim().notEmpty(),
    body('difficulty').isIn(['junior', 'mid', 'mid-senior', 'senior', 'principal']),
    body('timeLimitMinutes').isInt({ min: 15, max: 240 }),
    body('ambiguityLevel').isIn(['low', 'medium', 'high', 'very_high']),
    body('constraints').isArray({ min: 2 }),
    body('signalDimensions').isArray({ min: 2 }),
    body('redFlags').optional().isArray(),
    body('greenFlags').optional().isArray()
], (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }
        
        const {
            title, domain, description, deliverable, difficulty,
            timeLimitMinutes, ambiguityLevel, constraints,
            signalDimensions, redFlags = [], greenFlags = []
        } = req.body;
        
        const caseId = uuidv4();
        
        // Start transaction
        const insertCase = db.transaction(() => {
            // Insert case
            db.prepare(`
                INSERT INTO cases (id, creator_id, title, domain, description, deliverable, difficulty, time_limit_minutes, ambiguity_level)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(caseId, req.user.id, title, domain, description, deliverable, difficulty, timeLimitMinutes, ambiguityLevel);
            
            // Insert constraints
            const insertConstraint = db.prepare(`
                INSERT INTO case_constraints (id, case_id, constraint_text, order_index)
                VALUES (?, ?, ?, ?)
            `);
            constraints.forEach((text, index) => {
                if (text && text.trim()) {
                    insertConstraint.run(uuidv4(), caseId, text.trim(), index);
                }
            });
            
            // Insert signal dimensions
            const insertDimension = db.prepare(`
                INSERT INTO signal_dimensions (id, case_id, name, display_name, description, enabled, order_index)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `);
            signalDimensions.forEach((dim, index) => {
                if (dim.name && dim.description) {
                    insertDimension.run(
                        uuidv4(), caseId, dim.name,
                        dim.displayName || dim.name.replace(/([A-Z])/g, ' $1').trim(),
                        dim.description,
                        dim.enabled !== false ? 1 : 0,
                        index
                    );
                }
            });
            
            // Insert flags
            const insertFlag = db.prepare(`
                INSERT INTO case_flags (id, case_id, flag_type, flag_text, order_index)
                VALUES (?, ?, ?, ?, ?)
            `);
            
            redFlags.forEach((text, index) => {
                if (text && text.trim()) {
                    insertFlag.run(uuidv4(), caseId, 'red', text.trim(), index);
                }
            });
            
            greenFlags.forEach((text, index) => {
                if (text && text.trim()) {
                    insertFlag.run(uuidv4(), caseId, 'green', text.trim(), index);
                }
            });
        });
        
        insertCase();
        
        // Return created case
        const createdCase = db.prepare('SELECT * FROM cases WHERE id = ?').get(caseId);
        
        res.status(201).json({
            message: 'Case created successfully',
            case: createdCase
        });
    } catch (error) {
        console.error('Create case error:', error);
        res.status(500).json({ error: 'Failed to create case' });
    }
});

/**
 * Update case
 * PUT /api/cases/:id
 */
router.put('/:id', authenticate, requireRole('creator', 'admin'), (req, res) => {
    try {
        const caseData = db.prepare('SELECT * FROM cases WHERE id = ?').get(req.params.id);
        
        if (!caseData) {
            return res.status(404).json({ error: 'Case not found' });
        }
        
        // Check ownership
        if (caseData.creator_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Not authorized to edit this case' });
        }
        
        // Can't edit core fields of published cases
        if (caseData.status === 'published') {
            return res.status(400).json({ 
                error: 'Cannot edit published cases. Archive and create a new version instead.' 
            });
        }
        
        const {
            title, domain, description, deliverable, difficulty,
            timeLimitMinutes, ambiguityLevel, constraints,
            signalDimensions, redFlags, greenFlags
        } = req.body;
        
        const updateCase = db.transaction(() => {
            // Update case fields
            if (title || domain || description || deliverable || difficulty || timeLimitMinutes || ambiguityLevel) {
                const updates = [];
                const values = [];
                
                if (title) { updates.push('title = ?'); values.push(title); }
                if (domain) { updates.push('domain = ?'); values.push(domain); }
                if (description) { updates.push('description = ?'); values.push(description); }
                if (deliverable) { updates.push('deliverable = ?'); values.push(deliverable); }
                if (difficulty) { updates.push('difficulty = ?'); values.push(difficulty); }
                if (timeLimitMinutes) { updates.push('time_limit_minutes = ?'); values.push(timeLimitMinutes); }
                if (ambiguityLevel) { updates.push('ambiguity_level = ?'); values.push(ambiguityLevel); }
                
                updates.push('updated_at = CURRENT_TIMESTAMP');
                values.push(req.params.id);
                
                db.prepare(`UPDATE cases SET ${updates.join(', ')} WHERE id = ?`).run(...values);
            }
            
            // Replace constraints if provided
            if (constraints) {
                db.prepare('DELETE FROM case_constraints WHERE case_id = ?').run(req.params.id);
                const insertConstraint = db.prepare(`
                    INSERT INTO case_constraints (id, case_id, constraint_text, order_index)
                    VALUES (?, ?, ?, ?)
                `);
                constraints.forEach((text, index) => {
                    if (text && text.trim()) {
                        insertConstraint.run(uuidv4(), req.params.id, text.trim(), index);
                    }
                });
            }
            
            // Replace signal dimensions if provided
            if (signalDimensions) {
                db.prepare('DELETE FROM signal_dimensions WHERE case_id = ?').run(req.params.id);
                const insertDimension = db.prepare(`
                    INSERT INTO signal_dimensions (id, case_id, name, display_name, description, enabled, order_index)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                `);
                signalDimensions.forEach((dim, index) => {
                    if (dim.name && dim.description) {
                        insertDimension.run(
                            uuidv4(), req.params.id, dim.name,
                            dim.displayName || dim.name.replace(/([A-Z])/g, ' $1').trim(),
                            dim.description,
                            dim.enabled !== false ? 1 : 0,
                            index
                        );
                    }
                });
            }
            
            // Replace flags if provided
            if (redFlags !== undefined || greenFlags !== undefined) {
                if (redFlags !== undefined) {
                    db.prepare("DELETE FROM case_flags WHERE case_id = ? AND flag_type = 'red'").run(req.params.id);
                    const insertFlag = db.prepare(`
                        INSERT INTO case_flags (id, case_id, flag_type, flag_text, order_index)
                        VALUES (?, ?, 'red', ?, ?)
                    `);
                    redFlags.forEach((text, index) => {
                        if (text && text.trim()) {
                            insertFlag.run(uuidv4(), req.params.id, text.trim(), index);
                        }
                    });
                }
                
                if (greenFlags !== undefined) {
                    db.prepare("DELETE FROM case_flags WHERE case_id = ? AND flag_type = 'green'").run(req.params.id);
                    const insertFlag = db.prepare(`
                        INSERT INTO case_flags (id, case_id, flag_type, flag_text, order_index)
                        VALUES (?, ?, 'green', ?, ?)
                    `);
                    greenFlags.forEach((text, index) => {
                        if (text && text.trim()) {
                            insertFlag.run(uuidv4(), req.params.id, text.trim(), index);
                        }
                    });
                }
            }
        });
        
        updateCase();
        
        res.json({ message: 'Case updated successfully' });
    } catch (error) {
        console.error('Update case error:', error);
        res.status(500).json({ error: 'Failed to update case' });
    }
});

/**
 * Publish case
 * POST /api/cases/:id/publish
 */
router.post('/:id/publish', authenticate, requireRole('creator', 'admin'), (req, res) => {
    try {
        const caseData = db.prepare('SELECT * FROM cases WHERE id = ?').get(req.params.id);
        
        if (!caseData) {
            return res.status(404).json({ error: 'Case not found' });
        }
        
        if (caseData.creator_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Not authorized' });
        }
        
        if (caseData.status === 'published') {
            return res.status(400).json({ error: 'Case is already published' });
        }
        
        // Validate case has required components
        const constraints = db.prepare('SELECT COUNT(*) as count FROM case_constraints WHERE case_id = ?').get(req.params.id);
        const dimensions = db.prepare('SELECT COUNT(*) as count FROM signal_dimensions WHERE case_id = ? AND enabled = 1').get(req.params.id);
        
        if (constraints.count < 2) {
            return res.status(400).json({ error: 'Case must have at least 2 constraints' });
        }
        
        if (dimensions.count < 2) {
            return res.status(400).json({ error: 'Case must have at least 2 active signal dimensions' });
        }
        
        db.prepare(`
            UPDATE cases 
            SET status = 'published', published_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `).run(req.params.id);
        
        res.json({ message: 'Case published successfully' });
    } catch (error) {
        console.error('Publish case error:', error);
        res.status(500).json({ error: 'Failed to publish case' });
    }
});

/**
 * Delete/archive case
 * DELETE /api/cases/:id
 */
router.delete('/:id', authenticate, requireRole('creator', 'admin'), (req, res) => {
    try {
        const caseData = db.prepare('SELECT * FROM cases WHERE id = ?').get(req.params.id);
        
        if (!caseData) {
            return res.status(404).json({ error: 'Case not found' });
        }
        
        if (caseData.creator_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Not authorized' });
        }
        
        // If case has submissions, archive instead of delete
        const submissions = db.prepare('SELECT COUNT(*) as count FROM submissions WHERE case_id = ?').get(req.params.id);
        
        if (submissions.count > 0) {
            db.prepare("UPDATE cases SET status = 'archived', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(req.params.id);
            return res.json({ message: 'Case archived (has existing submissions)' });
        }
        
        // Otherwise, hard delete
        db.prepare('DELETE FROM cases WHERE id = ?').run(req.params.id);
        res.json({ message: 'Case deleted successfully' });
    } catch (error) {
        console.error('Delete case error:', error);
        res.status(500).json({ error: 'Failed to delete case' });
    }
});

/**
 * Get cases created by current user
 * GET /api/cases/my/created
 */
router.get('/my/created', authenticate, requireRole('creator', 'admin'), (req, res) => {
    try {
        const cases = db.prepare(`
            SELECT 
                c.*,
                (SELECT COUNT(*) FROM submissions s WHERE s.case_id = c.id) as submission_count
            FROM cases c
            WHERE c.creator_id = ?
            ORDER BY c.created_at DESC
        `).all(req.user.id);
        
        res.json({ cases });
    } catch (error) {
        console.error('Get my cases error:', error);
        res.status(500).json({ error: 'Failed to get cases' });
    }
});

module.exports = router;
