# NOVA — Dockerized E-Commerce Demo

A portfolio-ready learning project demonstrating a small e-commerce storefront and a multi-container Docker architecture.

## Architecture

```text
Browser
   |
   v
Nginx (static frontend + reverse proxy)
   |                         |
   | /                       | /api/*
   v                         v
HTML / CSS / JavaScript   Flask + Gunicorn
                              |          |
                              v          v
                         PostgreSQL    Redis
```

**Containers/services:** Nginx, Flask API, PostgreSQL, Redis. The frontend is static HTML/CSS/JavaScript served by Nginx, so it does not need a separate application container.

## Features

- Responsive storefront with product cards and category filters
- Shopping cart stored in browser localStorage
- Checkout form that creates a real order record in PostgreSQL
- Product inventory validation and stock decrement in a database transaction
- Redis caching for the product list, invalidated after an order
- Nginx serves the frontend and reverse-proxies `/api/*` to Flask
- Docker Compose health checks, service dependencies, private bridge network and persistent volumes

## Requirements

- Docker Engine
- Docker Compose v2 (`docker compose`)

## Run locally

1. Extract the project and enter the folder:
   ```bash
   cd ecommerce-docker
   ```
2. Review `.env` and replace `POSTGRES_PASSWORD` with a strong local development password.
3. Validate the Compose configuration:
   ```bash
   docker compose config
   ```
4. Build and start:
   ```bash
   docker compose up -d --build
   ```
5. Check service status:
   ```bash
   docker compose ps
   ```
6. Open:
   - Storefront: `http://localhost:8080`
   - API health: `http://localhost:8080/api/health`
   - Products API: `http://localhost:8080/api/products`

## Useful commands

```bash
docker compose logs -f
docker compose logs -f backend
docker compose restart backend
docker compose down
```

To remove the database and Redis data permanently (destructive):
```bash
docker compose down -v
```
The SQL seed script runs only when PostgreSQL initializes a new, empty data volume.

## Test the order API

```bash
curl -X POST http://localhost:8080/api/orders \
  -H "Content-Type: application/json" \
  -d '{
    "customer": {
      "name": "Demo Customer",
      "email": "demo@example.com",
      "address": "Mansoura, Egypt"
    },
    "items": [{"product_id": 1, "quantity": 1}]
  }'
```

## Important scope / production notes

This is a learning and portfolio demo, not a production commerce platform. It does not process real payments, provide customer authentication, admin product management, email notifications, TLS certificates, or production-grade secrets management. Product photos are loaded from remote Unsplash URLs, so an internet connection is needed for those images. Before public deployment, use HTTPS, strong secrets, backups, stricter validation/rate limits, security review, and a real payment provider.

Never commit `.env` to GitHub. Commit `.env.example` instead.
