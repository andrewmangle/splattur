# Splattur Backend API

Case-Based Hiring Platform - API Server

## Quick Start

```bash
# Install dependencies
npm install

# Copy environment file
cp .env.example .env

# Edit .env with your settings (especially JWT_SECRET)
nano .env

# Run database migrations & seed
npm run seed

# Start development server
npm run dev

# Or production
npm start
```

The server runs at `http://localhost:3001` by default.

## Test Accounts

After seeding, these accounts are available:

| Role | Email | Password |
|------|-------|----------|
| Creator | creator@splattur.com | password123 |
| Employer | employer@splattur.com | password123 |
| Candidate | candidate@splattur.com | password123 |
| Admin | admin@splattur.com | password123 |

## API Endpoints

### Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register new user |
| POST | `/api/auth/login` | Login, get JWT token |
| GET | `/api/auth/me` | Get current user (requires auth) |

### Users

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/users/:id` | Get user profile |
| PUT | `/api/users/:id` | Update user profile |

### Cases

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/cases` | List published cases | Optional |
| GET | `/api/cases/:id` | Get case details | Optional |
| POST | `/api/cases` | Create new case | Creator |
| PUT | `/api/cases/:id` | Update case | Owner |
| POST | `/api/cases/:id/publish` | Publish case | Owner |
| DELETE | `/api/cases/:id` | Delete/archive case | Owner |
| GET | `/api/cases/my/created` | Get my created cases | Creator |

### Submissions

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/api/submissions/start/:caseId` | Start case attempt | Required |
| PUT | `/api/submissions/:id` | Save progress | Owner |
| POST | `/api/submissions/:id/submit` | Final submit | Owner |
| GET | `/api/submissions/:id` | Get submission | Owner/Reviewer |
| GET | `/api/submissions/my/list` | Get my submissions | Required |
| GET | `/api/submissions/case/:caseId` | Get case submissions | Creator |
| GET | `/api/submissions/review/list` | Get for employer review | Employer |

### Evaluations

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/api/evaluations` | Create evaluation | Creator |
| PUT | `/api/evaluations/:id` | Update evaluation | Evaluator |
| POST | `/api/evaluations/:id/complete` | Finalize evaluation | Evaluator |
| GET | `/api/evaluations/:id` | Get evaluation | Required |
| POST | `/api/evaluations/interest` | Record employer interest | Employer |
| GET | `/api/evaluations/interests/list` | Get my interests | Employer |

## Authentication

Include JWT token in Authorization header:

```
Authorization: Bearer <token>
```

## Example Requests

### Register

```bash
curl -X POST http://localhost:3001/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "newuser@example.com",
    "password": "securepassword",
    "name": "New User",
    "role": "candidate"
  }'
```

### Login

```bash
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "candidate@splattur.com",
    "password": "password123"
  }'
```

### Get Cases

```bash
curl http://localhost:3001/api/cases
```

### Start Case Attempt

```bash
curl -X POST http://localhost:3001/api/submissions/start/<case-id> \
  -H "Authorization: Bearer <token>"
```

### Submit Response

```bash
curl -X POST http://localhost:3001/api/submissions/<submission-id>/submit \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "memo": "My decision memo...",
    "keyAssumptions": "My assumptions...",
    "whatChangesAnswer": "What would change my answer...",
    "confidenceLevel": 75,
    "timeSpentSeconds": 4200
  }'
```

## Database

Default: SQLite (stored in `./data/splattur.db`)

### Switching to PostgreSQL

1. Install pg: `npm install pg`
2. Update `.env`:
   ```
   DATABASE_URL=postgresql://user:password@localhost:5432/splattur
   ```
3. Replace `better-sqlite3` imports with `pg` in `models/database.js`
4. Adjust query syntax as needed (SQLite uses `?`, PostgreSQL uses `$1, $2...`)

See `/docs/DATA_MODEL.md` for complete schema documentation.

## Deployment

### Environment Variables

Required in production:

```
NODE_ENV=production
PORT=3001
JWT_SECRET=<strong-random-secret>
CORS_ORIGIN=https://splattur.com
DATABASE_PATH=./data/splattur.db
```

### Docker

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 3001
CMD ["npm", "start"]
```

### Platforms

Works on any Node.js hosting:
- Railway
- Render
- Fly.io
- DigitalOcean App Platform
- AWS/GCP/Azure
- VPS with PM2

## Project Structure

```
backend/
├── server.js           # Express app entry
├── package.json
├── .env.example
├── data/               # SQLite database (created automatically)
├── models/
│   └── database.js     # Database connection & schema
├── middleware/
│   └── auth.js         # JWT authentication
├── routes/
│   ├── auth.js         # Authentication endpoints
│   ├── users.js        # User management
│   ├── cases.js        # Case CRUD
│   ├── submissions.js  # Submission handling
│   └── evaluations.js  # Evaluation & employer interest
└── migrations/
    └── seed.js         # Sample data seeder
```
