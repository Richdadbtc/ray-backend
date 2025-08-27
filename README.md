# Ray Backend - Pi Network Social Media API

## Setup Instructions

### 1. Install Dependencies
```bash
cd ray-backend
npm install
```

### 2. Environment Setup
Copy `.env.example` to `.env` and update the values:
```bash
cp .env.example .env
```

### 3. Database Setup
Make sure MongoDB is running locally or update the `MONGODB_URI` in `.env`

### 4. Start the Server
```bash
# Development
npm run dev

# Production
npm start
```

### 5. API Endpoints

#### Authentication
- `POST /api/auth/pi-network` - Pi Network authentication
- `POST /api/auth/refresh` - Refresh JWT token
- `GET /api/auth/me` - Get current user
- `POST /api/auth/logout` - Logout

#### Users
- `GET /api/users/:username` - Get user profile
- `PUT /api/users/profile` - Update profile
- `GET /api/users/:username/posts` - Get user posts
- `GET /api/users/earnings/history` - Get earnings history
- `GET /api/users/search/:query` - Search users

#### Posts
- `GET /api/posts/feed` - Get feed posts
- `GET /api/posts/:postId` - Get single post
- `POST /api/posts` - Create new post
- `POST /api/posts/:postId/like` - Like post
- `POST /api/posts/:postId/share` - Share post

#### Rewards
- `GET /api/rewards/summary` - Get reward summary
- `POST /api/rewards/convert-to-pi` - Convert points to Pi
- `POST /api/rewards/withdraw-pi` - Withdraw Pi
- `POST /api/rewards/withdraw-usdt` - Withdraw USDT

### 6. Health Check
```bash
curl http://localhost:3000/health
```