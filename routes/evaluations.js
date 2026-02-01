/**
 * Evaluations Routes
 * POST   /api/evaluations                - Create evaluation for submission
 * PUT    /api/evaluations/:id            - Update evaluation
 * POST   /api/evaluations/:id/complete   - Finalize evaluation
 * GET    /api/evaluations/:id            - Get evaluation details
 * POST   /api/evaluations/interest       - Record employer interest
 */

const express = require('express');
const { body, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/database');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

/**
 * Create evaluation for submission
 * POST /api/evaluations
 */
router.post('/', authenticate, requireRole('creator', 'admin'), [
    body('submissionId').notEmpty(),
    body('overallSummary').trim().notEmpty(),
    body('overallPattern').optional().trim(),
    body('artifactExcerpt').optional().trim(),
    body('scores').isArray(),
    body('scores.*.dimensionId').notEmpty(),
    body('scores.*.score').isIn(['weak', 'moderate', 'strong']),
    body('scores.*.notes').trim().notEmpty(),
    body('triggeredFlagIds').optional().isArray()
], (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }
        
        const { submissionId, overallSummary, overallPattern, artifactExcerpt, scores, triggeredFlagIds = [] } = req.body;
        
        // Verify submission exists and user can evaluate it
        const submission = db.prepare(`
            SELECT s.*, c.creator_id 
            FROM submissions s
            JOIN cases c ON s.case_id = c.id
            WHERE s.id = ?
        `).get(submissionId);
        
        if (!submission) {
            return res.status(404).json({ error: 'Submission not found' });
        }
        
        if (submission.creator_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Not authorized to evaluate this submission' });
        }
        
        if (submission.status === 'in_progress') {
            return res.status(400).json({ error: 'Cannot evaluate incomplete submission' });
        }
        
        // Check if evaluation already exists
        const existingEval = db.prepare('SELECT id FROM evaluations WHERE submission_id = ?').get(submissionId);
        if (existingEval) {
            return res.status(400).json({ error: 'Evaluation already exists for this submission' });
        }
        
        const evaluationId = uuidv4();
        
        const createEvaluation = db.transaction(() => {
            // Create evaluation
            db.prepare(`
                INSERT INTO evaluations (id, submission_id, evaluator_id, overall_summary, overall_pattern, artifact_excerpt, status)
                VALUES (?, ?, ?, ?, ?, ?, 'draft')
            `).run(evaluationId, submissionId, req.user.id, overallSummary, overallPattern || null, artifactExcerpt || null);
            
            // Insert scores
            const insertScore = db.prepare(`
                INSERT INTO evaluation_scores (id, evaluation_id, dimension_id, score, notes)
                VALUES (?, ?, ?, ?, ?)
            `);
            
            scores.forEach(score => {
                insertScore.run(uuidv4(), evaluationId, score.dimensionId, score.score, score.notes);
            });
            
            // Insert triggered flags
            const insertFlag = db.prepare(`
                INSERT INTO evaluation_flags (id, evaluation_id, flag_id)
                VALUES (?, ?, ?)
            `);
            
            triggeredFlagIds.forEach(flagId => {
                insertFlag.run(uuidv4(), evaluationId, flagId);
            });
        });
        
        createEvaluation();
        
        res.status(201).json({
            message: 'Evaluation created',
            evaluationId
        });
    } catch (error) {
        console.error('Create evaluation error:', error);
        res.status(500).json({ error: 'Failed to create evaluation' });
    }
});

/**
 * Update evaluation
 * PUT /api/evaluations/:id
 */
router.put('/:id', authenticate, requireRole('creator', 'admin'), (req, res) => {
    try {
        const evaluation = db.prepare('SELECT * FROM evaluations WHERE id = ?').get(req.params.id);
        
        if (!evaluation) {
            return res.status(404).json({ error: 'Evaluation not found' });
        }
        
        if (evaluation.evaluator_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Not authorized' });
        }
        
        if (evaluation.status === 'complete') {
            return res.status(400).json({ error: 'Cannot edit completed evaluation' });
        }
        
        const { overallSummary, overallPattern, artifactExcerpt, scores, triggeredFlagIds } = req.body;
        
        const updateEvaluation = db.transaction(() => {
            // Update main fields
            if (overallSummary || overallPattern !== undefined || artifactExcerpt !== undefined) {
                const updates = [];
                const values = [];
                
                if (overallSummary) { updates.push('overall_summary = ?'); values.push(overallSummary); }
                if (overallPattern !== undefined) { updates.push('overall_pattern = ?'); values.push(overallPattern || null); }
                if (artifactExcerpt !== undefined) { updates.push('artifact_excerpt = ?'); values.push(artifactExcerpt || null); }
                
                values.push(req.params.id);
                db.prepare(`UPDATE evaluations SET ${updates.join(', ')} WHERE id = ?`).run(...values);
            }
            
            // Replace scores if provided
            if (scores) {
                db.prepare('DELETE FROM evaluation_scores WHERE evaluation_id = ?').run(req.params.id);
                const insertScore = db.prepare(`
                    INSERT INTO evaluation_scores (id, evaluation_id, dimension_id, score, notes)
                    VALUES (?, ?, ?, ?, ?)
                `);
                scores.forEach(score => {
                    insertScore.run(uuidv4(), req.params.id, score.dimensionId, score.score, score.notes);
                });
            }
            
            // Replace flags if provided
            if (triggeredFlagIds !== undefined) {
                db.prepare('DELETE FROM evaluation_flags WHERE evaluation_id = ?').run(req.params.id);
                const insertFlag = db.prepare(`
                    INSERT INTO evaluation_flags (id, evaluation_id, flag_id)
                    VALUES (?, ?, ?)
                `);
                triggeredFlagIds.forEach(flagId => {
                    insertFlag.run(uuidv4(), req.params.id, flagId);
                });
            }
        });
        
        updateEvaluation();
        
        res.json({ message: 'Evaluation updated' });
    } catch (error) {
        console.error('Update evaluation error:', error);
        res.status(500).json({ error: 'Failed to update evaluation' });
    }
});

/**
 * Finalize evaluation
 * POST /api/evaluations/:id/complete
 */
router.post('/:id/complete', authenticate, requireRole('creator', 'admin'), (req, res) => {
    try {
        const evaluation = db.prepare('SELECT * FROM evaluations WHERE id = ?').get(req.params.id);
        
        if (!evaluation) {
            return res.status(404).json({ error: 'Evaluation not found' });
        }
        
        if (evaluation.evaluator_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'Not authorized' });
        }
        
        if (evaluation.status === 'complete') {
            return res.status(400).json({ error: 'Evaluation already complete' });
        }
        
        // Validate all required dimensions have scores
        const submission = db.prepare('SELECT case_id FROM submissions WHERE id = ?').get(evaluation.submission_id);
        const requiredDimensions = db.prepare(`
            SELECT COUNT(*) as count FROM signal_dimensions 
            WHERE case_id = ? AND enabled = 1
        `).get(submission.case_id);
        
        const providedScores = db.prepare(`
            SELECT COUNT(*) as count FROM evaluation_scores 
            WHERE evaluation_id = ?
        `).get(req.params.id);
        
        if (providedScores.count < requiredDimensions.count) {
            return res.status(400).json({ 
                error: 'All enabled signal dimensions must be scored',
                required: requiredDimensions.count,
                provided: providedScores.count
            });
        }
        
        // Complete evaluation and update submission status
        db.transaction(() => {
            db.prepare(`
                UPDATE evaluations 
                SET status = 'complete', completed_at = CURRENT_TIMESTAMP 
                WHERE id = ?
            `).run(req.params.id);
            
            db.prepare(`
                UPDATE submissions 
                SET status = 'evaluated' 
                WHERE id = ?
            `).run(evaluation.submission_id);
        })();
        
        res.json({ message: 'Evaluation completed' });
    } catch (error) {
        console.error('Complete evaluation error:', error);
        res.status(500).json({ error: 'Failed to complete evaluation' });
    }
});

/**
 * Get evaluation details
 * GET /api/evaluations/:id
 */
router.get('/:id', authenticate, (req, res) => {
    try {
        const evaluation = db.prepare(`
            SELECT e.*, u.name as evaluator_name
            FROM evaluations e
            JOIN users u ON e.evaluator_id = u.id
            WHERE e.id = ?
        `).get(req.params.id);
        
        if (!evaluation) {
            return res.status(404).json({ error: 'Evaluation not found' });
        }
        
        // Get scores
        const scores = db.prepare(`
            SELECT es.*, sd.display_name as dimension_name, sd.name as dimension_key
            FROM evaluation_scores es
            JOIN signal_dimensions sd ON es.dimension_id = sd.id
            WHERE es.evaluation_id = ?
            ORDER BY sd.order_index
        `).all(req.params.id);
        
        // Get triggered flags
        const flags = db.prepare(`
            SELECT cf.id, cf.flag_type, cf.flag_text
            FROM evaluation_flags ef
            JOIN case_flags cf ON ef.flag_id = cf.id
            WHERE ef.evaluation_id = ?
            ORDER BY cf.flag_type, cf.order_index
        `).all(req.params.id);
        
        res.json({
            evaluation: {
                ...evaluation,
                scores,
                redFlags: flags.filter(f => f.flag_type === 'red'),
                greenFlags: flags.filter(f => f.flag_type === 'green')
            }
        });
    } catch (error) {
        console.error('Get evaluation error:', error);
        res.status(500).json({ error: 'Failed to get evaluation' });
    }
});

/**
 * Record employer interest in a submission
 * POST /api/evaluations/interest
 */
router.post('/interest', authenticate, requireRole('employer', 'admin'), [
    body('submissionId').notEmpty(),
    body('interestType').isIn(['saved', 'interview_requested', 'contacted']),
    body('notes').optional().trim()
], (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }
        
        const { submissionId, interestType, notes } = req.body;
        
        // Verify submission exists and is evaluated
        const submission = db.prepare(`
            SELECT s.* FROM submissions s
            JOIN evaluations e ON s.id = e.submission_id
            WHERE s.id = ? AND e.status = 'complete'
        `).get(submissionId);
        
        if (!submission) {
            return res.status(404).json({ error: 'Submission not found or not yet evaluated' });
        }
        
        // Check for existing interest
        const existing = db.prepare(`
            SELECT id FROM employer_interests 
            WHERE employer_id = ? AND submission_id = ?
        `).get(req.user.id, submissionId);
        
        if (existing) {
            // Update existing
            db.prepare(`
                UPDATE employer_interests 
                SET interest_type = ?, notes = ?, created_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `).run(interestType, notes || null, existing.id);
            
            return res.json({ message: 'Interest updated' });
        }
        
        // Create new
        db.prepare(`
            INSERT INTO employer_interests (id, employer_id, submission_id, interest_type, notes)
            VALUES (?, ?, ?, ?, ?)
        `).run(uuidv4(), req.user.id, submissionId, interestType, notes || null);
        
        // Update submission status if interview requested
        if (interestType === 'interview_requested') {
            db.prepare("UPDATE submissions SET status = 'reviewed' WHERE id = ?").run(submissionId);
        }
        
        res.status(201).json({ message: 'Interest recorded' });
    } catch (error) {
        console.error('Record interest error:', error);
        res.status(500).json({ error: 'Failed to record interest' });
    }
});

/**
 * Get employer's saved/interested submissions
 * GET /api/evaluations/interests
 */
router.get('/interests/list', authenticate, requireRole('employer', 'admin'), (req, res) => {
    try {
        const interests = db.prepare(`
            SELECT 
                ei.*,
                s.anonymous_id,
                c.title as case_title,
                e.overall_summary
            FROM employer_interests ei
            JOIN submissions s ON ei.submission_id = s.id
            JOIN cases c ON s.case_id = c.id
            JOIN evaluations e ON s.id = e.submission_id
            WHERE ei.employer_id = ?
            ORDER BY ei.created_at DESC
        `).all(req.user.id);
        
        res.json({ interests });
    } catch (error) {
        console.error('Get interests error:', error);
        res.status(500).json({ error: 'Failed to get interests' });
    }
});

module.exports = router;
