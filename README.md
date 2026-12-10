# Restaurant Order Management and Billing System

A full-stack, real-time web application that digitizes the end-to-end restaurant workflow — from order entry to kitchen display to billing.

## Architecture

```
Angular SPA (frontend) ──HTTPS──► Nginx ──► Express API (backend)
                                       └──► Socket.IO (real-time)
                                              │
                                         MongoDB + Redis
```

**Stack:**
- **Frontend:** Angular 17 + Angular Material + RxJS + Socket.IO client
- **Backend:** Node.js + Express.js (REST API `/api/v1/`)
- **Database:** MongoDB + Mongoose
- **Cache / Queue:** Redis + Bull
- **Real-time:** Socket.IO with Redis adapter
- **Auth:** JWT (access 15min + refresh 7d)
- **Deployment:** Docker + docker-compose + Nginx

## Prerequisites

- Node.js 20+
- MongoDB 7+
- Redis 7+
- Docker & docker-compose (for containerised deployment)

## Local Development Setup

### 1. Clone and install dependencies

```bash
# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install
```

### 2. Configure environment

```bash
cp backend/.env.example backend/.env
# Edit backend/.env with your values
```

Required variables:
| Variable | Description |
|---|---|
| `DB_URI` | MongoDB connection string |
| `JWT_ACCESS_SECRET` | Min 32-char secret for access tokens |
| `JWT_REFRESH_SECRET` | Min 32-char secret for refresh tokens |
| `REDIS_URL` | Redis connection URL |
| `ALLOWED_ORIGINS` | Comma-separated allowed CORS origins |
| `PORT` | Server port (default 3000) |
| `UPLOAD_DIR` | Directory for uploaded images |
| `MAX_DISCOUNT_PCT` | Maximum discount percentage (default 50) |

### 3. Seed the database

```bash
cd backend
npm run seed
```

Default credentials after seeding:
- **Admin:** `admin@restaurant.com` / `Admin@123`
- **Waiter:** `waiter1@restaurant.com` / `Waiter@123`
- **Chef:** `chef@restaurant.com` / `Waiter@123`
- **Counter:** `counter@restaurant.com` / `Waiter@123`

### 4. Start development servers

```bash
# Backend (terminal 1)
cd backend && npm run dev

# Frontend (terminal 2)
cd frontend && npm start
```

Frontend: http://localhost:4200  
Backend API: http://localhost:3000/api/v1

## Running Tests

```bash
# Backend unit + property-based tests
cd backend && npm test

# Backend with coverage
cd backend && npm test -- --coverage
```

## Production Deployment

For a free hosted deployment using Render and the existing MongoDB Atlas database, follow [Free Web Deployment](DEPLOYMENT_FREE.md).

Admins can change any active user's password from the Users screen. The reset requires an authenticated admin account with `users:update` permission, stores a bcrypt hash, and revokes existing sessions for that user.

## API Reference

All endpoints are under `/api/v1/`. Authentication via `Authorization: Bearer <token>`.

| Module | Base Path |
|---|---|
| Auth | `/api/v1/auth` |
| Users | `/api/v1/users` |
| Tables | `/api/v1/tables` |
| Menu Categories | `/api/v1/menu/categories` |
| Menu Items | `/api/v1/menu/items` |
| Orders | `/api/v1/orders` |
| KDS | `/api/v1/kds` |
| Billing | `/api/v1/billing` |
| Dashboard | `/api/v1/dashboard` |
| Reports | `/api/v1/reports` |
| Audit Logs | `/api/v1/audit-logs` |

### Response Envelope

All responses follow:
```json
{
  "success": true,
  "data": {},
  "message": "Operation successful",
  "errors": null,
  "meta": { "page": 1, "pageSize": 20, "total": 100, "totalPages": 5 }
}
```

## Folder Structure

```
.
├── backend/
│   ├── src/
│   │   ├── config/        # env, db, redis, constants
│   │   ├── models/        # Mongoose schemas
│   │   ├── repositories/  # Data access layer
│   │   ├── services/      # Business logic
│   │   ├── controllers/   # HTTP handlers
│   │   ├── routes/        # Express routers
│   │   ├── middlewares/   # Auth, validation, error handling
│   │   ├── validators/    # Joi schemas
│   │   ├── sockets/       # Socket.IO server + handlers
│   │   ├── jobs/          # Bull queue processors
│   │   ├── utils/         # Helpers
│   │   └── tests/         # Property-based + integration tests
│   ├── server.js
│   └── Dockerfile
├── frontend/
│   ├── src/app/
│   │   ├── core/          # Services, guards, interceptors
│   │   ├── shared/        # Reusable components
│   │   └── features/      # Lazy-loaded feature modules
│   └── Dockerfile
├── nginx/
│   └── nginx.conf
├── docker-compose.yml
├── docker-compose.prod.yml
└── README.md
```

## Real-time Events

| Event | Direction | Description |
|---|---|---|
| `order:new` | Server→Client | New order created |
| `order:updated` | Server→Client | Order items modified |
| `order:status_changed` | Server→Client | Order status updated |
| `order:item_cancelled` | Server→Client | Individual item cancelled |
| `order:cancelled` | Server→Client | Entire order cancelled |
| `order:split` | Server→Client | Order split into two |
| `table:status_changed` | Server→Client | Table status updated |
| `billing:completed` | Server→Client | Bill paid |
| `menu:item_availability_changed` | Server→Client | Menu item toggled |


For MongoDB, set `STORAGE_DRIVER=mongo` and configure `DB_URI`.
