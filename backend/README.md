# Tarzo's Hub AI — Java 21 + Spring Boot 3 + MySQL Backend

Complete standalone Spring Boot 3 REST API implementing JWT authentication, BCrypt password hashing, role-based access control (`ROLE_USER`, `ROLE_ADMIN`), MySQL 8 persistence via Spring Data JPA/Hibernate, sliding-window rate limiting on AI routes, and server-side Google Gemini integration.

## Prerequisites
- Java 21 (JDK 21+)
- Apache Maven 3.9+
- MySQL 8+

## 1. Initialize MySQL Database
```bash
mysql -u root -p < schema.sql
```
This creates the `tarzoshub_ai` database and all 11 relational tables:
`roles`, `users`, `categories`, `products`, `cart`, `cart_items`, `wishlist`, `orders`, `order_items`, `reviews`, and `browsing_history`.

## 2. Configure Environment Variables
Copy `.env.example` to your shell environment or container config (never commit real secrets):
```bash
export DB_URL="jdbc:mysql://localhost:3306/tarzoshub_ai?createDatabaseIfNotExist=true&useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC"
export DB_USERNAME="root"
export DB_PASSWORD="your_mysql_password"
export JWT_SECRET="replace-with-a-random-string-at-least-32-chars"
export GEMINI_API_KEY="your_google_gemini_api_key"
export CORS_ALLOWED_ORIGINS="http://localhost:3000,https://tarzoshub.netlify.app"
```

## 3. Run Locally
```bash
cd backend
mvn spring-boot:run
```
API starts at `http://localhost:8080`. Health check: `GET http://localhost:8080/api/health`.

To grant an account `ROLE_ADMIN` in MySQL:
```sql
UPDATE users u
JOIN roles r ON r.name = 'ROLE_ADMIN'
SET u.role_id = r.id
WHERE u.email = 'your-admin-email@example.com';
```

## 4. REST API Reference

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Service health check |
| `POST` | `/api/auth/register` | Public | Register customer (BCrypt + JWT) |
| `POST` | `/api/auth/login` | Public | Authenticate user & issue JWT |
| `GET` | `/api/products` | Public | List/search products (`query`, `category`, `maxPrice`) |
| `GET` | `/api/products/{id}` | Public | Product details |
| `GET` | `/api/categories` | Public | List categories |
| `GET/POST/DELETE` | `/api/cart`, `/api/cart/items` | Auth | Persistent shopping cart |
| `GET/POST/DELETE` | `/api/wishlist` | Auth | Persistent wishlist |
| `GET/POST` | `/api/orders` | Auth | Order history & checkout (stock validation + sandbox payment status) |
| `GET/POST/DELETE` | `/api/reviews/product/{id}` | Public GET / Auth POST | Product reviews & rating recalculation |
| `GET/POST` | `/api/history` | Auth | Browsing history tracking |
| `POST` | `/api/ai/chat` | Public (rate limited) | Grounded Gemini shopping assistant |
| `POST` | `/api/ai/search` | Public (rate limited) | Natural-language AI product search |
| `POST` | `/api/ai/reviews/analyze?productId=` | Public (rate limited) | AI sentiment & pros/cons review analyzer |
| `POST` | `/api/recommendations` | Public | Personalized, similar & bought-together scoring |
| `POST` | `/api/ai/generate-description` | Admin (rate limited) | Gemini SEO title, description & highlights |
| `POST/PUT/DELETE` | `/api/admin/products` | Admin | Product & inventory CRUD |
| `POST` | `/api/admin/categories` | Admin | Create category |
| `GET/PATCH` | `/api/admin/orders` | Admin | Manage all orders & fulfillment statuses |

## 5. Postman Testing
Import `backend/postman_collection.json` into Postman, run **Login**, copy the returned `token` into the collection variable `jwtToken` (or `adminJwtToken` for admin accounts), and test all endpoints.

## 6. Deployment Notes
Build the runnable JAR with:
```bash
mvn clean package -DskipTests
java -jar target/tarzoshub-ai-backend-1.0.0.jar
```
Set all environment variables (`DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `JWT_SECRET`, `GEMINI_API_KEY`, `CORS_ALLOWED_ORIGINS`) in your cloud host (Render, Railway, AWS Elastic Beanstalk, or Cloud Run). Always use HTTPS and managed MySQL with SSL enabled (`useSSL=true`) in production.
