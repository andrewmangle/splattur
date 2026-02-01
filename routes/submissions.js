/**
 * Submissions Routes
 * POST   /api/submissions/start/:caseId   - Start a case attempt
 * PUT    /api/submissions/:id             - Update in-progress submission
 * POST   /api/submissions/:id/submit      - Final submit
 * GET    /api/submissions/:id             - Get submission details
 * GET    /api/submissions/my              - Get current user's submissions
 * GET    /api/submissions/case/:caseId    - Get submissions for a case (evaluators)
 * GET    /api/submissions/review          - Get submissions for employer review
 */

const express = require('express');
const { body, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/database');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

/**
 * Generate anonymous ID like "Splattur #4721"
 */
function generateAnonymousId() {
    const num = Math.floor(1000 + Math.random() * 9000);
    let id = `Splattur #${num}`;
    
    // Ensure uniqueness
    const existing = db.prepare('SELECT id FROM submissions WHERE anonymous_id = ?').get(id);
    if (existing) {
        return generateAnonymousId(); // Recursively try again
    }
    
    return id;
}

/**
 * Start a case attempt
 * POST /api/submissions/start/:caseId
 */
router.post('/start/:caseId', authenticate, (req, res) => {
    try {
        const caseData = db.prepare("SELECT * FROM cases WHERE id = ? AND status = 'published'").get(req.params.caseId);
        
        if (!caseData) {
            return res.status(404).json({ error: 'Case not found or not available' });
        }
        
        // Check if user already has a submission for this case
        const existing = db.prepare('SELECT * FROM submissions WHERE case_id = ? AND candidate_id = ?')
            .get(req.params.caseId, req.user.id);
        
        if (existing) {
            // If in progress, return it
            if (existing.status === 'in_progress') {
                return res.json({ 
                    message: 'Resuming existing attempt',
                    submission: existing,
                    case: caseData
                });
            }
            // Otherwise, they've already completed it
            return res.status(400).json({ error: 'You have already completed this case' });
        }
        
        // Create new submission
        const id = uuidv4();
        const anonymousId = generateAnonymousId();
        
        db.prepare(`
            INSERT INTO submissions (id, case_id, candidate_id, anonymous_id, memo, time_spent_seconds, status, started_at)
            VALUES (?, ?, ?, ?, '', 0, 'in_progress', CURRENT_TIMESTAMP)
        `).run(id, req.params.caseId, req.user.id, anonymousId);
        
        const submission = db.prepare('SELECT * FROM submissions WHERE id = ?').get(id);
        
        res.status(201).json({
            message: 'Case attempt started',
            submission,
            case: caseData
        });
    } catch (error) {
        console.error('Start submission error:', error);
        res.status(500).json({ error: 'Failed to start case attempt' });
    }
});

/**
 * Update in-progress submission (auto-save)
 * PUT /api/submissions/:id
 */
router.put('/:id', authenticate, [
    body('memo').optional().isString(),
    body('keyAssumptions').optional().isString(),
    body('whatChangesAnswer').optional().isString(),
    body('confidenceLevel').optional().isInt({ min: 0, max: 100 }),
    body('timeSpentSeconds').optional().isInt({ min: 0 })
], (req, res) => {
    try {
        const submission = db.prepare('SELECT * FROM submissions WHERE id = ?').get(req.params.id);
        
        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }
        
        if (submission.candidate_id !== req.user.id) {
            return res.status(403).json({ error: 'Not authorized' });
        }
        
        if (submission.status !== 'in_progress') {
            return res.status(400).json({ error: 'Submission already finalized' });
        }
        
        const { memo, keyAssumptions, whatChangesAnswer, confidenceLevel, timeSpentSeconds } = req.body;
        
        const updates = [];
        const values = [];
        
        if (memo !== undefined) { updates.push('memo = ?'); values.push(memo); }
        if (keyAssumptions !== undefined) { updates.push('key_assumptions = ?'); values.push(keyAssumptions); }
        if (whatChangesAnswer !== undefined) { updates.push('what_changes_answer = ?'); values.push(whatChangesAnswer); }
        if (confidenceLevel !== undefined) { updates.push('confidence_level = ?'); values.push(confidenceLevel); }
        if (timeSpentSeconds !== undefined) { updates.push('time_spent_seconds = ?'); values.push(timeSpentSeconds); }
        
        if (updates.length === 0) {
            return res.status(400).json({ error: 'No fields to update' });
        }
        
        values.push(req.params.id);
        db.prepare(`UPDATE submissions SET ${updates.join(', ')} WHERE id = ?`).run(...values);
        
        res.json({ message: 'Submission saved' });
    } catch (error) {
        console.error('Update submission error:', error);
        res.status(500).json({ error: 'Failed to save submission' });
    }
});

/**
 * Final submit
 * POST /api/submissions/:id/submit
 */
router.post('/:id/submit', authenticate, [
    body('memo').trim().notEmpty().withMessage('Decision memo is required'),
    body('keyAssumptions').optional().trim(),
    body('whatChangesAnswer').optional().trim(),
    body('confidenceLevel').isInt({ min: 0, max: 100 }),
    body('timeSpentSeconds').isInt({ min: 0 })
], (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }
        
        const submission = db.prepare('SELECT * FROM submissions WHERE id = ?').get(req.params.id);
        
        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }
        
        if (submission.candidate_id !== req.user.id) {
            return res.status(403).json({ error: 'Not authorized' });
        }
        
        if (submission.status !== 'in_progress') {
            return res.status(400).json({ error: 'Submission already finalized' });
        }
        
        const { memo, keyAssumptions, whatChangesAnswer, confidenceLevel, timeSpentSeconds } = req.body;
        
        db.prepare(`
            UPDATE submissions 
            SET memo = ?, key_assumptions = ?, what_changes_answer = ?, 
                confidence_level = ?, time_spent_seconds = ?,
                status = 'submitted', submitted_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `).run(memo, keyAssumptions || null, whatChangesAnswer || null, confidenceLevel, timeSpentSeconds, req.params.id);
        
        const updated = db.prepare('SELECT * FROM submissions WHERE id = ?').get(req.params.id);
        
        res.json({
            message: 'Submission received successfully',
            submission: updated
        });
    } catch (error) {
        console.error('Submit error:', error);
        res.status(500).json({ error: 'Failed to submit' });
    }
});

/**
 * Get submission details
 * GET /api/submissions/:id
 */
router.get('/:id', authenticate, (req, res) => {
    try {
        const submission = db.prepare(`
            SELECT s.*, c.title as case_title, c.domain, c.difficulty
            FROM submissions s
            JOIN cases c ON s.case_id = c.id
            WHERE s.id = ?
        `).get(req.params.id);
        
        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }
        
        // Candidates can only see their own
        // Employers/creators/admins can see evaluated submissions
        const isOwner = submission.candidate_id === req.user.id;
        const canReview = ['employer', 'creator', 'admin'].includes(req.user.role);
        
        if (!isOwner && !canReview) {
            return res.status(403).json({ error: 'Not authorized' });
        }
        
        // If reviewer, hide candidate identity
        if (!isOwner) {
            delete submission.candidate_id;
        }
        
        // Get evaluation if exists
        const evaluation = db.prepare(`
            SELECT * FROM evaluations WHERE submission_id = ? AND status = 'complete'
        `).get(req.params.id);
        
        if (evaluation) {
            // Get scores
            evaluation.scores = db.prepare(`
                SELECT es.*, sd.display_name as dimension_name
                FROM evaluation_scores es
                JOIN signal_dimensions sd ON es.dimension_id = sd.id
                WHERE es.evaluation_id = ?
            `).all(evaluation.id);
            
            // Get triggered flags
            evaluation.flags = db.prepare(`
                SELECT cf.flag_type, cf.flag_text
                FROM evaluation_flags ef
                JOIN case_flags cf ON ef.flag_id = cf.id
                WHERE ef.evaluation_id = ?
            `).all(evaluation.id);
        }
        
        res.json({ submission, evaluation });
    } catch (error) {
        console.error('Get submission error:', error);
        res.status(500).json({ error: 'Failed to get submission' });
    }
});

/**
 * Get current user's submissions
 * GET /api/submissions/my
 */
router.get('/my/list', authenticate, (req, res) => {
    try {
        const submissions = db.prepare(`
            SELECT 
                s.*,
                c.title as case_title,
                c.domain,
                c.difficulty,
                (SELECT status FROM evaluations WHERE submission_id = s.id LIMIT 1) as evaluation_status
            FROM submissions s
            JOIN cases c ON s.case_id = c.id
            WHERE s.candidate_id = ?
            ORDER BY s.created_at DESC
        `).all(req.user.id);
        
        res.json({ submissions });
    } catch (error) {
        console.error('Get my submissions error:', error);
        res.status(500).json({ error: 'Failed to get submissions' });
    }
});

/**
 * Get submissions for a case (for evaluators)
 * GET /api/submissions/case/:caseId
 */
router.get('/case/:caseId', authenticate, requireRole('creator', 'admin'), (req, res) => {
    try {
        // Verify user owns or can evaluate this case
        const caseData = db.prepare('SELECT * FROM cases WHERE id = ?').get(req.params.caseId);
        
        if (!caseData) {
            return res.status(404).json({ error: 'Case not found' });
        }
        
        if (caseData.creator_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Not authorized to view submissions for this case' });
        }
        
        const submissions = db.prepare(`
            SELECT 
                s.id, s.anonymous_id, s.time_spent_seconds, s.confidence_level,
                s.status, s.submitted_at,
                (SELECT status FROM evaluations WHERE submission_id = s.id LIMIT 1) as evaluation_status
            FROM submissions s
            WHERE s.case_id = ? AND s.status != 'in_progress'
            ORDER BY s.submitted_at DESC
        `).all(req.params.caseId);
        
        res.json({ submissions });
    } catch (error) {
        console.error('Get case submissions error:', error);
        res.status(500).json({ error: 'Failed to get submissions' });
    }
});

/**
 * Get submissions for employer review
 * GET /api/submissions/review
 */
router.get('/review/list', authenticate, requireRole('employer', 'admin'), (req, res) => {
    try {
        const { caseId, domain, limit = 20, offset = 0 } = req.query;
        
        let whereClause = "WHERE s.status IN ('evaluated', 'reviewed') AND e.status = 'complete'";
        const params = [];
        
        if (caseId) {
            whereClause += " AND s.case_id = ?";
            params.push(caseId);
        }
        
        if (domain) {
            whereClause += " AND c.domain LIKE ?";
            params.push(`%${domain}%`);
        }
        
        params.push(parseInt(limit), parseInt(offset));
        
        const submissions = db.prepare(`
            SELECT 
                s.id, s.anonymous_id, s.time_spent_seconds, s.confidence_level,
                s.submitted_at,
                c.id as case_id, c.title as case_title, c.domain, c.difficulty,
                e.overall_summary, e.overall_pattern, e.artifact_excerpt,
                (
                    SELECT COUNT(*) FROM evaluation_flags ef 
                    JOIN case_flags cf ON ef.flag_id = cf.id 
                    WHERE ef.evaluation_id = e.id AND cf.flag_type = 'green'
                ) as green_flags_count,
                (
                    SELECT COUNT(*) FROM evaluation_flags ef 
                    JOIN case_flags cf ON ef.flag_id = cf.id 
                    WHERE ef.evaluation_id = e.id AND cf.flag_type = 'red'
                ) as red_flags_count
            FROM submissions s
            JOIN cases c ON s.case_id = c.id
            JOIN evaluations e ON s.id = e.submission_id
            ${whereClause}
            ORDER BY s.submitted_at DESC
            LIMIT ? OFFSET ?
        `).all(...params);
        
        res.json({ submissions });
    } catch (error) {
        console.error('Get review submissions error:', error);
        res.status(500).json({ error: 'Failed to get submissions' });
    }
});

module.exports = router;
