/**
 * Seed Database with Sample Data
 * Run with: npm run seed
 */

require('dotenv').config();
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/database');

async function seed() {
    console.log('🌱 Seeding database...\n');
    
    // Clear existing data
    db.exec(`
        DELETE FROM employer_interests;
        DELETE FROM evaluation_flags;
        DELETE FROM evaluation_scores;
        DELETE FROM evaluations;
        DELETE FROM submissions;
        DELETE FROM case_flags;
        DELETE FROM signal_dimensions;
        DELETE FROM case_constraints;
        DELETE FROM cases;
        DELETE FROM users;
    `);
    
    // ======================
    // Users
    // ======================
    
    const passwordHash = await bcrypt.hash('password123', 12);
    
    const users = [
        { id: uuidv4(), email: 'creator@splattur.com', name: 'Sarah Chen', role: 'creator', company: 'TechCorp Advisory' },
        { id: uuidv4(), email: 'employer@splattur.com', name: 'Michael Roberts', role: 'employer', company: 'Acme Ventures' },
        { id: uuidv4(), email: 'candidate@splattur.com', name: 'Alex Johnson', role: 'candidate', company: null },
        { id: uuidv4(), email: 'admin@splattur.com', name: 'Admin User', role: 'admin', company: 'Splattur' },
    ];
    
    const insertUser = db.prepare(`
        INSERT INTO users (id, email, password_hash, name, role, company)
        VALUES (?, ?, ?, ?, ?, ?)
    `);
    
    users.forEach(u => {
        insertUser.run(u.id, u.email, passwordHash, u.name, u.role, u.company);
    });
    
    console.log(`✓ Created ${users.length} users`);
    console.log('  Credentials: [email]@splattur.com / password123\n');
    
    // ======================
    // Cases
    // ======================
    
    const creatorId = users[0].id;
    
    const casesData = [
        {
            id: uuidv4(),
            title: 'The Integration Dilemma',
            domain: 'Information Systems',
            description: 'Your client just acquired a competitor. Two incompatible ERP systems. 6 months to integration. $2M budget. The CTO wants a big bang migration. The CFO wants parallel running. The CEO wants it done yesterday.',
            deliverable: 'A 1-page decision memo with your recommendation, key tradeoffs acknowledged, and what you would need to know to change your answer.',
            difficulty: 'senior',
            time_limit_minutes: 90,
            ambiguity_level: 'high',
            constraints: [
                'Incomplete data migration audit available',
                'Key technical lead just resigned',
                '40% of customer contracts require 99.9% uptime SLA',
                'Board meeting in 2 weeks needs a recommendation'
            ],
            dimensions: [
                { name: 'problemFraming', displayName: 'Problem Framing', description: 'How do they define the actual problem vs. the stated problem?' },
                { name: 'uncertaintyHandling', displayName: 'Uncertainty Handling', description: 'Do they acknowledge what they don\'t know?' },
                { name: 'tradeoffReasoning', displayName: 'Tradeoff Reasoning', description: 'Can they articulate what they\'re sacrificing?' },
                { name: 'communicationClarity', displayName: 'Communication Clarity', description: 'Is the recommendation actionable?' },
                { name: 'metaCognition', displayName: 'Meta-Cognition', description: 'Do they know the limits of their analysis?' }
            ],
            redFlags: [
                'Presents a "perfect" solution with no tradeoffs',
                'Ignores the political dynamics entirely',
                'Focuses only on technical considerations',
                'Doesn\'t address the timeline pressure'
            ],
            greenFlags: [
                'Reframes the problem around risk appetite',
                'Identifies the real decision-maker',
                'Proposes staged approach with clear decision points',
                'Acknowledges what would change their recommendation'
            ]
        },
        {
            id: uuidv4(),
            title: 'The AI Ethics Pivot',
            domain: 'Emerging Tech / Business Strategy',
            description: 'A Series B startup building AI hiring tools just got hit with a discrimination lawsuit. Their flagship product screens resumes. Early data suggests the model has demographic bias. You\'re advising the CEO.',
            deliverable: 'A structured response plan: what to say, what to do, and what you refuse to do. Include your reasoning.',
            difficulty: 'mid-senior',
            time_limit_minutes: 60,
            ambiguity_level: 'very_high',
            constraints: [
                'Next funding round closes in 8 weeks',
                'Removing the feature kills 60% of revenue',
                'Lead ML engineer says bias is "within industry norms"',
                'Two board members have opposing views on response',
                'Press inquiry coming in 48 hours'
            ],
            dimensions: [
                { name: 'ethicalReasoning', displayName: 'Ethical Reasoning', description: 'How do they balance competing obligations?' },
                { name: 'stakeholderMapping', displayName: 'Stakeholder Mapping', description: 'Do they see all the affected parties?' },
                { name: 'timeHorizonThinking', displayName: 'Time Horizon Thinking', description: 'Short-term survival vs. long-term viability?' },
                { name: 'boundaryDrawing', displayName: 'Boundary Drawing', description: 'What lines won\'t they cross?' },
                { name: 'uncertaintyComfort', displayName: 'Uncertainty Comfort', description: 'Can they recommend action without certainty?' }
            ],
            redFlags: [
                'Immediately recommends aggressive PR without substance',
                'Dismisses the bias concern as "overblown"',
                'Only considers legal/financial exposure',
                'Presents certainty where none exists'
            ],
            greenFlags: [
                'Distinguishes between legal and ethical obligations',
                'Considers the affected job candidates',
                'Proposes transparent uncertainty communication',
                'Draws clear ethical boundaries'
            ]
        },
        {
            id: uuidv4(),
            title: 'Platform Economics Under Pressure',
            domain: 'Business / Product Strategy',
            description: 'A two-sided marketplace for B2B services has hit a growth wall. Supply side (service providers) is complaining about fee increases. Demand side (buyers) wants more curation. Your competitor just raised $100M and is offering 0% fees for 12 months.',
            deliverable: 'A strategic options memo: 3 distinct paths forward, your recommendation, and the key assumption that makes you wrong.',
            difficulty: 'senior',
            time_limit_minutes: 75,
            ambiguity_level: 'high',
            constraints: [
                'Current take rate: 15% (industry: 10-20%)',
                'NPS: Suppliers at 23, Buyers at 67',
                '18 months of runway at current burn',
                'Top 5% of suppliers generate 40% of GMV',
                'Board wants path to profitability in 24 months'
            ],
            dimensions: [
                { name: 'systemsThinking', displayName: 'Systems Thinking', description: 'Do they see the two-sided dynamics?' },
                { name: 'quantitativeReasoning', displayName: 'Quantitative Reasoning', description: 'Can they work with the numbers given?' },
                { name: 'competitiveResponse', displayName: 'Competitive Response', description: 'How do they think about competitive moves?' },
                { name: 'optionGeneration', displayName: 'Option Generation', description: 'Can they see multiple viable paths?' },
                { name: 'assumptionAwareness', displayName: 'Assumption Awareness', description: 'Do they know what they\'re assuming?' }
            ],
            redFlags: [
                'Immediately matches competitor pricing',
                'Ignores the supplier relationship problem',
                'Presents only one path as "obvious"',
                'Doesn\'t engage with the unit economics'
            ],
            greenFlags: [
                'Segments suppliers by strategic value',
                'Considers network effects in their analysis',
                'Proposes differentiated value, not just price',
                'Articulates the key assumption clearly'
            ]
        }
    ];
    
    // Insert cases with all related data
    casesData.forEach(c => {
        // Insert case
        db.prepare(`
            INSERT INTO cases (id, creator_id, title, domain, description, deliverable, difficulty, time_limit_minutes, ambiguity_level, status, published_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', CURRENT_TIMESTAMP)
        `).run(c.id, creatorId, c.title, c.domain, c.description, c.deliverable, c.difficulty, c.time_limit_minutes, c.ambiguity_level);
        
        // Insert constraints
        c.constraints.forEach((text, i) => {
            db.prepare(`INSERT INTO case_constraints (id, case_id, constraint_text, order_index) VALUES (?, ?, ?, ?)`)
                .run(uuidv4(), c.id, text, i);
        });
        
        // Insert dimensions
        c.dimensions.forEach((dim, i) => {
            db.prepare(`INSERT INTO signal_dimensions (id, case_id, name, display_name, description, enabled, order_index) VALUES (?, ?, ?, ?, ?, 1, ?)`)
                .run(uuidv4(), c.id, dim.name, dim.displayName, dim.description, i);
        });
        
        // Insert flags
        c.redFlags.forEach((text, i) => {
            db.prepare(`INSERT INTO case_flags (id, case_id, flag_type, flag_text, order_index) VALUES (?, ?, 'red', ?, ?)`)
                .run(uuidv4(), c.id, text, i);
        });
        c.greenFlags.forEach((text, i) => {
            db.prepare(`INSERT INTO case_flags (id, case_id, flag_type, flag_text, order_index) VALUES (?, ?, 'green', ?, ?)`)
                .run(uuidv4(), c.id, text, i);
        });
    });
    
    console.log(`✓ Created ${casesData.length} cases with constraints, dimensions, and flags\n`);
    
    // ======================
    // Sample Submissions
    // ======================
    
    const candidateId = users[2].id;
    const firstCaseId = casesData[0].id;
    
    const submissionId = uuidv4();
    db.prepare(`
        INSERT INTO submissions (id, case_id, candidate_id, anonymous_id, memo, key_assumptions, what_changes_answer, confidence_level, time_spent_seconds, status, started_at, submitted_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', datetime('now', '-2 hours'), datetime('now', '-30 minutes'))
    `).run(
        submissionId,
        firstCaseId,
        candidateId,
        'Splattur #4721',
        `The question isn't big-bang vs. parallel — it's how much risk the board is willing to accept for speed.

Given the constraints (SLA requirements, missing tech lead, 6-month timeline), I recommend a phased approach:

Phase 1 (Months 1-2): Stabilize and assess
- Complete the data migration audit
- Hire or reassign technical leadership
- Document all SLA-critical integrations

Phase 2 (Months 3-4): Parallel preparation
- Build integration layer for critical systems
- Begin data migration for non-SLA systems
- Maintain full rollback capability

Phase 3 (Months 5-6): Controlled cutover
- Migrate SLA-critical systems with planned maintenance windows
- 2-week parallel running for verification
- Full cutover with 72-hour support escalation

Key tradeoff: This approach sacrifices speed for risk mitigation. If the board has higher risk tolerance, a faster approach is possible but increases the probability of SLA violations.`,
        `1. The $2M budget is sufficient for the phased approach
2. The technical lead vacancy can be filled or covered within 4 weeks
3. SLA violation penalties are significant enough to justify the conservative approach
4. Both ERP systems can support a parallel running period`,
        `If the board indicates they can accept a 5-10% chance of SLA violations, I would recommend an accelerated timeline. Also, if the acquired company's ERP is significantly simpler than assumed, big-bang becomes more viable.`,
        72,
        4320, // 72 minutes
    );
    
    console.log(`✓ Created 1 sample submission\n`);
    
    // ======================
    // Sample Evaluation
    // ======================
    
    const evaluationId = uuidv4();
    const dimensions = db.prepare('SELECT * FROM signal_dimensions WHERE case_id = ?').all(firstCaseId);
    const greenFlags = db.prepare("SELECT * FROM case_flags WHERE case_id = ? AND flag_type = 'green'").all(firstCaseId);
    
    db.prepare(`
        INSERT INTO evaluations (id, submission_id, evaluator_id, overall_summary, overall_pattern, artifact_excerpt, status, completed_at)
        VALUES (?, ?, ?, ?, ?, ?, 'complete', CURRENT_TIMESTAMP)
    `).run(
        evaluationId,
        submissionId,
        creatorId,
        'Strong structured thinker with excellent uncertainty tolerance. Reframed the problem effectively from technical choice to risk appetite question. Conservative recommendations but demonstrates clear awareness of their own bias toward caution.',
        'Structured thinker with strong uncertainty tolerance. Conservative recommendations but aware of it. Would benefit from more assertive positions in lower-stakes scenarios.',
        '"The question isn\'t big-bang vs. parallel — it\'s how much risk the board is willing to accept for speed."'
    );
    
    // Add scores
    const scores = [
        { dimension: 'problemFraming', score: 'strong', notes: 'Reframed from technical to strategic decision. Identified the real question: risk appetite, not migration method.' },
        { dimension: 'uncertaintyHandling', score: 'strong', notes: 'Explicitly listed 4 unknowns. Did not pretend certainty. Proposed staged approach with decision points.' },
        { dimension: 'tradeoffReasoning', score: 'moderate', notes: 'Acknowledged speed vs. safety tradeoff but didn\'t fully explore budget implications.' },
        { dimension: 'communicationClarity', score: 'strong', notes: 'Clear phased structure with specific timelines. Actionable recommendations.' },
        { dimension: 'metaCognition', score: 'strong', notes: 'Clear statement of what would change their answer. Aware of their own biases toward caution.' }
    ];
    
    scores.forEach(s => {
        const dim = dimensions.find(d => d.name === s.dimension);
        if (dim) {
            db.prepare(`INSERT INTO evaluation_scores (id, evaluation_id, dimension_id, score, notes) VALUES (?, ?, ?, ?, ?)`)
                .run(uuidv4(), evaluationId, dim.id, s.score, s.notes);
        }
    });
    
    // Add triggered flags (first 3 green flags)
    greenFlags.slice(0, 3).forEach(flag => {
        db.prepare(`INSERT INTO evaluation_flags (id, evaluation_id, flag_id) VALUES (?, ?, ?)`)
            .run(uuidv4(), evaluationId, flag.id);
    });
    
    // Update submission status
    db.prepare("UPDATE submissions SET status = 'evaluated' WHERE id = ?").run(submissionId);
    
    console.log(`✓ Created 1 sample evaluation with scores and flags\n`);
    
    console.log('═══════════════════════════════════════════');
    console.log('🎉 Database seeded successfully!');
    console.log('═══════════════════════════════════════════\n');
    console.log('Test accounts:');
    console.log('  Creator:   creator@splattur.com / password123');
    console.log('  Employer:  employer@splattur.com / password123');
    console.log('  Candidate: candidate@splattur.com / password123');
    console.log('  Admin:     admin@splattur.com / password123\n');
}

seed().catch(console.error);
