# Order Service - Quick Start Guide

Panduan cepat untuk memulai development dan memahami Order Service.

## 📥 Installation

### Prerequisites
- Node.js 20+
- pnpm or npm
- PostgreSQL 12+ (untuk database)
- RabbitMQ atau Kafka (untuk event-driven)

### Setup Development Environment

```bash
# 1. Install dependencies
pnpm install

# 2. Copy environment configuration
cp .env.example .env

# 3. Update .env dengan kredensial lokal Anda
# Edit: DB_HOST, DB_PORT, DB_NAME, etc.

# 4. Start database services
pnpm run dev:services

# 5. Run database migrations
# (Jika menggunakan Prisma)
npx prisma migrate dev

# 6. Start development server
pnpm run dev
```

Server akan berjalan di `http://localhost:3001`

---

## 🚀 Quick Reference

### API Endpoints Cheatsheet

| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | `/orders` | Create new order |
| GET | `/orders/{orderId}` | Get order details |
| PATCH | `/orders/{orderId}/status` | Update order status |
| POST | `/orders/{orderId}/cancel` | Cancel order |
| GET | `/customers/{customerId}/orders` | List customer orders |

### Create Order (Minimal)

```bash
curl -X POST http://localhost:3001/orders \
  -H "Content-Type: application/json" \
  -d '{
    "customerId": "CUST-123",
    "items": [
      {
        "productId": "PROD-001",
        "quantity": 1,
        "price": 50000
      }
    ],
    "shippingAddress": {
      "street": "Jl. Main Street",
      "city": "Jakarta",
      "zipCode": "12190",
      "country": "ID"
    },
    "paymentMethod": "CARD"
  }'
```

### Get Order Status

```bash
curl http://localhost:3001/orders/{orderId}
```

### Update Order Status

```bash
curl -X PATCH http://localhost:3001/orders/{orderId}/status \
  -H "Content-Type: application/json" \
  -d '{
    "status": "SHIPPED",
    "trackingNumber": "JNE123456789"
  }'
```

### Cancel Order

```bash
curl -X POST http://localhost:3001/orders/{orderId}/cancel \
  -H "Content-Type: application/json" \
  -d '{
    "reason": "Changed my mind",
    "initiatedBy": "CUSTOMER"
  }'
```

---

## 📊 Order Status Flow

```
┌─────────┐
│ PENDING │  Order created, waiting for payment
└────┬────┘
     │ (Payment Success)
     ▼
┌──────────┐
│CONFIRMED │  Payment received
└────┬─────┘
     │ (Warehouse packs)
     ▼
┌──────┐
│PACKED│  Ready for shipment
└───┬──┘
    │ (Shipping partner ships)
    ▼
┌─────────┐
│ SHIPPED │  In transit
└────┬────┘
     │ (Delivery confirmed)
     ▼
┌───────────┐
│ DELIVERED │  Order complete ✓
└─────┬─────┘
      │ (Customer returns)
      ▼
┌──────────┐
│ RETURNED │  Item returned
└──────────┘

Alternative Paths:
PENDING ──(Payment Failed)──> FAILED
PENDING ──(Customer Cancel)──> CANCELLED
CONFIRMED ──(Admin Cancel)──> CANCELLED
```

---

## 🔄 Event Types

### Events Published by Order Service

```javascript
// When order is created
"order.created"
{
  "orderId": "UUID",
  "orderNumber": "ORD-20240315-001",
  "customerId": "CUST-123",
  "totalAmount": 100000,
  "items": [...]
}

// When order is confirmed (payment success)
"order.confirmed"
{
  "orderId": "UUID",
  "customerId": "CUST-123"
}

// When order is shipped
"order.shipped"
{
  "orderId": "UUID",
  "trackingNumber": "JNE123456789"
}

// When order is delivered
"order.delivered"
{
  "orderId": "UUID",
  "deliveredAt": "2024-03-15T16:30:00Z"
}

// When order is cancelled
"order.cancelled"
{
  "orderId": "UUID",
  "reason": "Changed my mind",
  "initiatedBy": "CUSTOMER"
}
```

### Events Consumed by Order Service

```javascript
// From Payment Service
"payment.success"
→ Update order status to CONFIRMED

"payment.failed"
→ Update order status to FAILED

// From Warehouse Service
"warehouse.order_packed"
→ Update order status to PACKED

// From Shipping Service
"shipping.shipment_dispatched"
→ Update order status to SHIPPED

"shipping.delivery_confirmed"
→ Update order status to DELIVERED
```

---

## 💾 Database Schema Quick Look

### Main Tables

```
orders
├── id (UUID)
├── orderNumber (VARCHAR, unique)
├── customerId (VARCHAR)
├── status (VARCHAR) - PENDING|CONFIRMED|PACKED|SHIPPED|DELIVERED|CANCELLED|RETURNED
├── paymentStatus (VARCHAR) - PENDING|SUCCESS|FAILED|REFUNDED
├── totalAmount (BIGINT) - in smallest currency unit
├── shippingAddress (JSONB)
├── trackingNumber (VARCHAR)
├── createdAt, confirmedAt, packedAt, shippedAt, deliveredAt (TIMESTAMPTZ)
└── ...

order_items
├── id
├── orderId (FK → orders)
├── productId
├── quantity
└── unitPrice, subtotal
```

---

## 🧪 Testing Commands

```bash
# Run all tests
pnpm test

# Run specific test file
pnpm test order.service.test.ts

# Run with coverage
pnpm test -- --coverage

# Run integration tests only
pnpm test --testPathPattern=integration

# Watch mode
pnpm test -- --watch
```

---

## 📝 Project Structure

```
src/
├── main.ts                          # Entry point
│
├── modules/
│   └── order/                       # Order module
│       ├── order.controller.ts      # HTTP handlers
│       ├── order.route.ts           # Route definitions
│       │
│       ├── services/
│       │   ├── order.service.ts     # Business logic ⭐
│       │   └── order-service.types.ts
│       │
│       ├── repository/
│       │   └── order.repository.ts  # Database queries ⭐
│       │
│       ├── schemas/
│       │   └── order.schema.ts      # Zod validation schemas
│       │
│       └── errors/
│           └── index.ts             # Custom exceptions
│
├── core/                            # Shared code
│   ├── events/
│   │   ├── event-publisher.ts       # Publish events
│   │   └── event-consumer.ts        # Listen events
│   ├── database/
│   │   └── connection.ts
│   └── middleware/
│       ├── error-handler.ts
│       └── validation.ts
│
└── config/
    └── fastify.config.ts            # Fastify setup
```

**⭐ Focus on these two untuk memahami flow:**
- `order.service.ts` - Business logic utama
- `order.repository.ts` - Query database

---

## 🔍 Understanding Key Files

### order.service.ts
File ini berisi **business logic** utama:
- `createOrder()` - Membuat order baru
- `confirmOrder()` - Confirm setelah payment success
- `updateOrderStatus()` - Update status dengan validasi
- `cancelOrder()` - Batalkan order

### order.repository.ts
File ini berisi **database queries**:
- `create()` - Insert order
- `findById()` - Query order by ID
- `update()` - Update order fields
- `findAll()` - Query dengan filter & pagination

### order.controller.ts
File ini adalah **HTTP endpoint handlers** yang menerima request dan response.

---

## 🐛 Debugging Tips

### Enable Verbose Logging

```bash
# Add ke .env
LOG_LEVEL=debug
```

### Check Order Status

```bash
# Lihat order apa yang ada di database
# Via API:
curl http://localhost:3001/orders/{orderId}

# Via Database:
psql -d order_service -c "SELECT * FROM orders LIMIT 10;"
```

### View Event Logs

```bash
# If using RabbitMQ
# Access Management UI: http://localhost:15672

# If using Kafka
./kafka-console-consumer.sh --bootstrap-servers localhost:9092 --topic order-events
```

### Check Service Logs

```bash
# Terminal dimana pnpm run dev berjalan akan menunjukkan logs
# Format:
# [Order Service] INFO: Creating order for customer CUST-123
# [Order Service] INFO: Order created successfully orderId: xxx
```

---

## 🔧 Common Development Tasks

### Add New Order Status

1. **Update database constraint:**
   ```sql
   -- Drop old constraint
   ALTER TABLE orders DROP CONSTRAINT valid_status;
   
   -- Add new constraint
   ALTER TABLE orders ADD CONSTRAINT valid_status 
   CHECK (status IN ('PENDING', 'CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED', 'NEW_STATUS'));
   ```

2. **Update type:**
   ```typescript
   // order.schema.ts
   type OrderStatus = 
     | "PENDING"
     | "CONFIRMED"
     | "PACKED"
     | "SHIPPED"
     | "DELIVERED"
     | "CANCELLED"
     | "RETURNED"
     | "NEW_STATUS";  // ← Add here
   ```

3. **Update status transition logic:**
   ```typescript
   // order.service.ts
   private validateStatusTransition(current: string, next: string) {
     const transitions = {
       // ... existing
       "RETURNED": ["NEW_STATUS"]  // ← Add here if needed
     };
   }
   ```

### Add New API Endpoint

1. **Add controller method:**
   ```typescript
   // order.controller.ts
   async getOrderTimeline(request: FastifyRequest) {
     const orderId = request.params.orderId;
     return await this.orderService.getOrderTimeline(orderId);
   }
   ```

2. **Add route:**
   ```typescript
   // order.route.ts
   router.get('/:orderId/timeline', controller.getOrderTimeline);
   ```

3. **Add service method:**
   ```typescript
   // order.service.ts
   async getOrderTimeline(orderId: string) {
     // Implementation
   }
   ```

### Add New Event Listener

```typescript
// core/events/event-consumer.ts in registerHandlers()

this.eventBus.on('some.event', (event) => 
  this.handleSomeEvent(event)
);

private async handleSomeEvent(event: any) {
  // Implementation
}
```

---

## 📚 Documentation Files

| File | Kegunaan |
|------|----------|
| [ORDER_SERVICE.md](ORDER_SERVICE.md) | Dokumentasi lengkap, use cases, flows |
| [API_REFERENCE.md](API_REFERENCE.md) | OpenAPI spec, curl examples, errors |
| [IMPLEMENTATION_GUIDE.md](IMPLEMENTATION_GUIDE.md) | Database schema, kode examples, testing |
| [QUICK_START.md](QUICK_START.md) | File ini - panduan cepat |

---

## 🆘 Troubleshooting

### Port 3001 Already in Use

```bash
# Find process using port 3001
lsof -i :3001

# Kill the process
kill -9 <PID>

# Or use different port
SERVICE_PORT=3002 pnpm run dev
```

### Database Connection Error

```bash
# Check PostgreSQL is running
psql -U postgres -h localhost

# Check connection string in .env
# Format: postgres://user:password@host:port/database
```

### Event Not Being Processed

```bash
# Check RabbitMQ/Kafka is running
# Check consumer is registered in event-consumer.ts
# Check event name matches exactly
# Check logs untuk error messages
```

### Order Status Won't Update

```bash
# 1. Check current status
curl http://localhost:3001/orders/{orderId}

# 2. Check valid transitions untuk status itu
# See: validateStatusTransition() in order.service.ts

# 3. Check database records
psql -d order_service -c "SELECT status FROM orders WHERE id = 'xxx';"
```

---

## 🔗 Related Services Integration

### Payment Service
```
Order created → OrderCreated event
                    ↓
              Payment Service listens
                    ↓
              Process payment
                    ↓
              PaymentSuccess/Failed event
                    ↓
              Order Service updates status
```

### Inventory Service
```
Order created → Check inventory availability
                    ↓
              Reserve items
                    ↓
              Order confirmed → Release/commit reservation
```

### Shipping Service
```
Order confirmed → Warehouse packs
                    ↓
              OrderPacked event
                    ↓
              Shipping Service: assign tracking
                    ↓
              ShipmentDispatched event
                    ↓
              Order Service: update status
```

---

## 📞 Getting Help

1. **Read the documentation:**
   - Use cases? → ORDER_SERVICE.md
   - API format? → API_REFERENCE.md
   - Code structure? → IMPLEMENTATION_GUIDE.md

2. **Check logs:**
   ```bash
   # Terminal logs menunjukkan request/response
   # Check LOG_LEVEL=debug untuk detail
   ```

3. **Test with curl:**
   - Use examples di QUICK_START.md ini
   - Check API_REFERENCE.md untuk selengkapnya

4. **Review code:**
   - order.service.ts untuk business logic
   - order.controller.ts untuk API handlers
   - order.repository.ts untuk database queries

---

## ⚡ Performance Tips

1. **Long-running requests?**
   - Async events → tidak menunggu listener selesai
   - Chunked query hasil → gunakan pagination

2. **Database slow?**
   - Check indexes ada
   - Gunakan EXPLAIN ANALYZE untuk query

3. **Memory leak?**
   - Check event listener deregistered properly
   - Monitor dengan `node --inspect`

---

## 🚢 Production Checklist

- [ ] Environment variables sudah configured
- [ ] Database migrations sudah run
- [ ] Message broker (RabbitMQ/Kafka) sudah running
- [ ] Logging configured dengan level INFO
- [ ] Error handling proper (tidak leak internal details)
- [ ] Rate limiting configured
- [ ] Health check endpoint tested
- [ ] Graceful shutdown implemented
- [ ] Monitoring & alerting setup
- [ ] Backup strategy for database

---

**Last Updated**: March 2024
**Quick Start Version**: 1.0
