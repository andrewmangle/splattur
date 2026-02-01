/**
 * Database Connection & Setup
 * Using better-sqlite3 for SQLite (easily swappable to PostgreSQL)
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Ensure data directory exists
const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = process.env.DATABASE_PATH || path.join(dataDir, 'splattur.db');
const db = new Database(dbPath);

// Enable foreign keys
db.pragma('foreign_keys = ON');

// ======================
// Schema Creation
// ======================

const schema = `
-- Users table
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('candidate', 'employer', 'creator', 'admin')),
    company TEXT,
    bio TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Cases table
CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    title TEXT NOT NULL,
    domain TEXT NOT NULL,
    description TEXT NOT NULL,
    deliverable TEXT NOT NULL,
    difficulty TEXT NOT NULL CHECK (difficulty IN ('junior', 'mid', 'mid-senior', 'senior', 'principal')),
    time_limit_minutes INTEGER NOT NULL,
    ambiguity_level TEXT NOT NULL CHECK (ambiguity_level IN ('low', 'medium', 'high', 'very_high')),
    status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
    is_public INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    published_at DATETIME,
    FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Case constraints
CREATE TABLE IF NOT EXISTS case_constraints (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    constraint_text TEXT NOT NULL,
    order_index INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

-- Signal dimensions
CREATE TABLE IF NOT EXISTS signal_dimensions (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    name TEXT NOT NULL,
    display_name TEXT NOT NULL,
    description TEXT NOT NULL,
    enabled INTEGER DEFAULT 1,
    order_index INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

-- Case flags (red/green)
CREATE TABLE IF NOT EXISTS case_flags (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    flag_type TEXT NOT NULL CHECK (flag_type IN ('red', 'green')),
    flag_text TEXT NOT NULL,
    order_index INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

-- Submissions
CREATE TABLE IF NOT EXISTS submissions (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    candidate_id TEXT NOT NULL,
    anonymous_id TEXT NOT NULL UNIQUE,
    memo TEXT NOT NULL,
    key_assumptions TEXT,
    what_changes_answer TEXT,
    confidence_level INTEGER CHECK (confidence_level >= 0 AND confidence_level <= 100),
    time_spent_seconds INTEGER NOT NULL,
    status TEXT DEFAULT 'submitted' CHECK (status IN ('in_progress', 'submitted', 'evaluated', 'reviewed')),
    started_at DATETIME NOT NULL,
    submitted_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE,
    FOREIGN KEY (candidate_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE (candidate_id, case_id)
);

-- Evaluations
CREATE TABLE IF NOT EXISTS evaluations (
    id TEXT PRIMARY KEY,
    submission_id TEXT NOT NULL,
    evaluator_id TEXT NOT NULL,
    overall_summary TEXT NOT NULL,
    overall_pattern TEXT,
    artifact_excerpt TEXT,
    status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'complete')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    completed_at DATETIME,
    FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE,
    FOREIGN KEY (evaluator_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Evaluation scores per dimension
CREATE TABLE IF NOT EXISTS evaluation_scores (
    id TEXT PRIMARY KEY,
    evaluation_id TEXT NOT NULL,
    dimension_id TEXT NOT NULL,
    score TEXT NOT NULL CHECK (score IN ('weak', 'moderate', 'strong')),
    notes TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (evaluation_id) REFERENCES evaluations(id) ON DELETE CASCADE,
    FOREIGN KEY (dimension_id) REFERENCES signal_dimensions(id) ON DELETE CASCADE
);

-- Evaluation flags triggered
CREATE TABLE IF NOT EXISTS evaluation_flags (
    id TEXT PRIMARY KEY,
    evaluation_id TEXT NOT NULL,
    flag_id TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (evaluation_id) REFERENCES evaluations(id) ON DELETE CASCADE,
    FOREIGN KEY (flag_id) REFERENCES case_flags(id) ON DELETE CASCADE
);

-- Employer interests
CREATE TABLE IF NOT EXISTS employer_interests (
    id TEXT PRIMARY KEY,
    employer_id TEXT NOT NULL,
    submission_id TEXT NOT NULL,
    interest_type TEXT NOT NULL CHECK (interest_type IN ('saved', 'interview_requested', 'contacted')),
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (employer_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_cases_creator ON cases(creator_id);
CREATE INDEX IF NOT EXISTS idx_cases_domain ON cases(domain);
CREATE INDEX IF NOT EXISTS idx_cases_status ON cases(status);
CREATE INDEX IF NOT EXISTS idx_submissions_case ON submissions(case_id);
CREATE INDEX IF NOT EXISTS idx_submissions_candidate ON submissions(candidate_id);
CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status);
CREATE INDEX IF NOT EXISTS idx_evaluations_submission ON evaluations(submission_id);
`;

// Run schema
db.exec(schema);

console.log('✓ Database initialized');

module.exports = db;
