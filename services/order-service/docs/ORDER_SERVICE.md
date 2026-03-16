# Order Service Documentation

## 📋 Table of Contents
- [Overview](#overview)
- [Architecture](#architecture)
- [Use Cases](#use-cases)
- [Data Models](#data-models)
- [API Endpoints](#api-endpoints)
- [Business Flows](#business-flows)
- [Event-Driven Architecture](#event-driven-architecture)
- [Error Handling](#error-handling)
- [Development Guide](#development-guide)

---

## Overview

### Purpose
Order Service adalah microservice yang bertanggung jawab untuk mengelola seluruh siklus hidup pesanan (order) dalam sistem e-commerce. Service ini menangani pembuatan, pembaruan, tracking, dan penyelesaian order dengan mengikuti prinsip-prinsip event-driven architecture.

### Scope
- ✅ Order creation dan validation
- ✅ Order status management
- ✅ Order fulfillment tracking
- ✅ Order history dan audit trail
- ✅ Integration dengan Payment Service dan Inventory Service

### Technology Stack
- **Framework**: Fastify
- **Language**: TypeScript
- **Validation**: Zod
- **Logging**: Winston
- **Runtime**: Node.js 20+
- **Architecture**: Microservices + Event-Driven

---

## Architecture

### Service Components

```
Order Service
├── Controllers
│   └── Menangani HTTP requests dan responses
├── Services
│   └── Business logic dan order processing
├── Repositories
│   └── Data access dan persistence
├── Schemas
│   └── Validation schemas dan type definitions
└── Events
    └── Event publishing dan handling
```

### Responsibility
Order Service bertanggung jawab untuk:
1. **Menerima request order** dari customer
2. **Validasi order** (inventory, pricing, customer)
3. **Publish order events** untuk notifikasi service lain
4. **Track status order** dari creation hingga delivery
5. **Handle order modifications** dan cancellations

---

## Use Cases

### 1. Create Order (Membuat Pesanan Baru)

**Actor**: Customer/Buyer
**Trigger**: Customer melakukan checkout

**Main Flow**:
```
1. Customer submit order dengan items, quantity, shipping address
2. Order Service menerima request
3. Validasi items dan pricing
4. Check inventory availability
5. Generate order ID dan set initial status (PENDING)
6. Save order ke database
7. Publish "OrderCreated" event
8. Return order confirmation ke customer
```

**Preconditions**:
- Customer sudah authenticated
- Items tersedia di catalog
- Inventory sufficient

**Postconditions**:
- Order tersimpan di database
- Event "OrderCreated" di-publish
- Customer menerima order confirmation

**Example**:
```json
{
  "customerId": "CUST-12345",
  "items": [
    {
      "productId": "PROD-001",
      "quantity": 2,
      "price": 50000
    }
  ],
  "shippingAddress": {
    "street": "Jl. Sudirman No. 1",
    "city": "Jakarta",
    "zipCode": "12190"
  },
  "paymentMethod": "CARD"
}
```

---

### 2. Process Payment (Memproses Pembayaran)

**Actor**: Payment Service (triggered by Order Service)
**Trigger**: Order created, status = PENDING

**Main Flow**:
```
1. Order Service publish "OrderCreated" event
2. Payment Service listen event dan menerima order details
3. Charge customer payment
4. If payment success:
   - Publish "PaymentSuccess" event
   - Order Service update status to CONFIRMED
5. If payment failed:
   - Publish "PaymentFailed" event
   - Order Service update status to FAILED
```

**Preconditions**:
- Order sudah created (status PENDING)
- Valid payment method

**Postconditions**:
- Payment status recorded
- Order status updated accordingly

---

### 3. Pick & Pack (Persiapan Pengiriman)

**Actor**: Warehouse / Fulfillment Service
**Trigger**: Order status = CONFIRMED

**Main Flow**:
```
1. Order Service publish "PaymentSuccess" event
2. Warehouse Service listen dan process
3. Pick items dari warehouse
4. Pack items dan generate packing list
5. Publish "OrderPacked" event
6. Order Service update status to PACKED
```

---

### 4. Ship Order (Pengiriman Barang)

**Actor**: Shipping Partner / Logistics Service
**Trigger**: Order status = PACKED

**Main Flow**:
```
1. Warehouse publish "OrderPacked" event
2. Shipping Service pickup order
3. Assign tracking number
4. Update shipping status
5. Publish "OrderShipped" event
6. Order Service update status to SHIPPED
7. Send tracking info to customer
```

---

### 5. Delivery Confirmation (Konfirmasi Pengiriman)

**Actor**: Shipping Partner / Customer
**Trigger**: Barang tiba di customer

**Main Flow**:
```
1. Shipping Service publish "OrderDelivered" event
2. Order Service update status to DELIVERED
3. Publish "OrderCompleted" event
4. Send delivery confirmation ke customer
5. Enable return/review window
```

---

### 6. Cancel Order (Pembatalan Pesanan)

**Actor**: Customer / Admin
**Trigger**: Customer request cancellation

**Main Flow**:
```
1. Customer request cancel order
2. Check if order is cancellable (status PENDING or CONFIRMED)
3. If order paid:
   - Publish "RefundRequest" event
   - Payment Service process refund
4. Update order status to CANCELLED
5. Publish "OrderCancelled" event
6. Restore inventory
7. Send cancellation confirmation ke customer
```

---

### 7. Return Order (Pengembalian Barang)

**Actor**: Customer
**Trigger**: Customer request return (within return window)

**Main Flow**:
```
1. Customer create return request
2. Generate return ID dan label
3. Customer ships item back
4. Warehouse Service receive dan inspect
5. If item acceptable:
   - Publish "ReturnApproved" event
   - Publish "RefundRequest" event
6. Refund processed by Payment Service
7. Update order status to RETURNED
```

---

## Data Models

### Order Entity

```typescript
interface Order {
  // Identifiers
  id: string;                    // UUID
  customerId: string;
  orderNumber: string;           // Business key (e.g., ORD-20240315-001)
  
  // Order Details
  items: OrderItem[];
  totalAmount: number;           // In smallest currency unit (e.g., cents)
  currency: string;              // ISO 4217 (e.g., "IDR", "USD")
  
  // Status Tracking
  status: OrderStatus;           // PENDING | CONFIRMED | PACKED | SHIPPED | DELIVERED | CANCELLED | RETURNED
  paymentStatus: PaymentStatus;  // PENDING | SUCCESS | FAILED | REFUNDED
  
  // Shipping Information
  shippingAddress: Address;
  billingAddress: Address;
  shippingMethod: string;
  trackingNumber?: string;
  
  // Timestamps
  createdAt: Date;
  confirmedAt?: Date;
  packedAt?: Date;
  shippedAt?: Date;
  deliveredAt?: Date;
  cancelledAt?: Date;
  
  // Metadata
  notes?: string;
  metadata?: Record<string, any>;
}

interface OrderItem {
  id: string;
  productId: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

interface Address {
  street: string;
  district?: string;
  city: string;
  state?: string;
  zipCode: string;
  country: string;
}

type OrderStatus = 
  | "PENDING"      // Order created, waiting for payment
  | "CONFIRMED"    // Payment received
  | "PACKED"       // Items packed by warehouse
  | "SHIPPED"      // In transit
  | "DELIVERED"    // Delivered to customer
  | "CANCELLED"    // Order cancelled
  | "RETURNED";    // Item returned

type PaymentStatus = 
  | "PENDING"      // Awaiting payment
  | "SUCCESS"      // Payment received
  | "FAILED"       // Payment failed
  | "REFUNDED";    // Refunded to customer
```

---

## API Endpoints

### Order Management

#### 1. Create Order
```
POST /orders
Content-Type: application/json

Request:
{
  "customerId": "CUST-12345",
  "items": [
    {
      "productId": "PROD-001",
      "quantity": 2,
      "price": 50000
    }
  ],
  "shippingAddress": {
    "street": "Jl. Sudirman No. 1",
    "city": "Jakarta",
    "zipCode": "12190",
    "country": "ID"
  },
  "billingAddress": { ... },
  "paymentMethod": "CARD"
}

Response (201 Created):
{
  "id": "ORD-123e4567-e89b-12d3",
  "orderNumber": "ORD-20240315-001",
  "customerId": "CUST-12345",
  "status": "PENDING",
  "paymentStatus": "PENDING",
  "totalAmount": 100000,
  "currency": "IDR",
  "createdAt": "2024-03-15T10:30:00Z"
}

Error Responses:
400 Bad Request - Invalid input
422 Unprocessable Entity - Business validation failed (e.g., insufficient inventory)
```

#### 2. Get Order Details
```
GET /orders/{orderId}

Response (200 OK):
{
  "id": "ORD-123e4567-e89b-12d3",
  "orderNumber": "ORD-20240315-001",
  "customerId": "CUST-12345",
  "items": [...],
  "status": "CONFIRMED",
  "paymentStatus": "SUCCESS",
  "totalAmount": 100000,
  "currency": "IDR",
  "shippingAddress": { ... },
  "trackingNumber": "JNE123456789",
  "createdAt": "2024-03-15T10:30:00Z",
  "confirmedAt": "2024-03-15T10:35:00Z"
}

Error Responses:
404 Not Found - Order tidak ditemukan
```

#### 3. Update Order Status
```
PATCH /orders/{orderId}/status
Content-Type: application/json

Request:
{
  "status": "SHIPPED",
  "trackingNumber": "JNE123456789"
}

Response (200 OK):
{
  "id": "ORD-123e4567-e89b-12d3",
  "status": "SHIPPED",
  "shippedAt": "2024-03-15T14:00:00Z"
}

Error Responses:
400 Bad Request - Invalid status transition
404 Not Found - Order tidak ditemukan
409 Conflict - Invalid state for this operation
```

#### 4. List Customer Orders
```
GET /customers/{customerId}/orders?status=SHIPPED&limit=10&offset=0

Response (200 OK):
{
  "data": [
    {
      "id": "ORD-123e4567-e89b-12d3",
      "orderNumber": "ORD-20240315-001",
      "status": "SHIPPED",
      "totalAmount": 100000,
      "currency": "IDR",
      "createdAt": "2024-03-15T10:30:00Z"
    }
  ],
  "pagination": {
    "total": 45,
    "limit": 10,
    "offset": 0
  }
}
```

#### 5. Cancel Order
```
POST /orders/{orderId}/cancel
Content-Type: application/json

Request:
{
  "reason": "Changed my mind",
  "initiatedBy": "CUSTOMER"  // CUSTOMER | ADMIN | SYSTEM
}

Response (200 OK):
{
  "id": "ORD-123e4567-e89b-12d3",
  "status": "CANCELLED",
  "cancelledAt": "2024-03-15T11:00:00Z"
}

Error Responses:
400 Bad Request - Order tidak bisa dibatalkan
409 Conflict - Order sudah diproses
```

---

## Business Flows

### Flow 1: Happy Path (Successful Order)

```
┌─────────────────────────────────────────────────────────────────┐
│                    CUSTOMER JOURNEY                              │
└─────────────────────────────────────────────────────────────────┘

[1] Customer submits order
         │
         ▼
[2] Order Service: Create order (PENDING)
    - Validate items & pricing
    - Check inventory
    - Save to database
    - Publish "OrderCreated"
         │
         ▼
[3] Payment Service: Process payment
    - Charge customer
    - If success: Publish "PaymentSuccess"
    - If failed: Publish "PaymentFailed" 
         │
         ▼
[4] Order Service: Order confirmed (CONFIRMED)
    - Update status
    - Publish "OrderConfirmed"
         │
         ▼
[5] Warehouse/Fulfillment Service: Pick & Pack
    - Pick items
    - Generate packing list
    - Publish "OrderPacked"
         │
         ▼
[6] Order Service: Order packed (PACKED)
    - Update status
         │
         ▼
[7] Shipping Service: Ship order
    - Assign tracking number
    - Update shipping status
    - Publish "OrderShipped"
         │
         ▼
[8] Order Service: Order shipped (SHIPPED)
    - Update status
    - Send tracking to customer
         │
         ▼
[9] Delivery: Item delivered
    - Carrier marks as delivered
    - Publish "OrderDelivered"
         │
         ▼
[10] Order Service: Order delivered (DELIVERED)
     - Update status
     - Enable review/return window
     - Publish "OrderCompleted"
         │
         ▼
[11] End: Customer receives order ✓
```

### Flow 2: Payment Failed

```
Order Created (PENDING)
         │
         ▼
Payment Service: Attempt payment
         │
         ├─> Payment Success → Continue to step 4
         │
         └─> Payment Failed
              │
              ▼
         Publish "PaymentFailed"
              │
              ▼
         Order Service: Mark as FAILED
         (Wait for retry or cancellation)
```

### Flow 3: Cancel Order After Payment

```
Order Confirmed (CONFIRMED)
         │
         ▼
Customer request cancel
         │
         ├─> If not yet shipped:
         │   │
         │   ├─> Update status to CANCELLED
         │   ├─> Publish "OrderCancelled"
         │   ├─> Publish "RefundRequest"
         │   │
         │   ▼
         │   Payment Service: Process refund
         │   └─> Refund to original payment method
         │
         └─> If already shipped:
             └─> Cannot cancel (customer must return)
```

### Flow 4: Return Order

```
Order Delivered (DELIVERED)
         │
         ▼ (within return window)
Customer request return
         │
         ▼
Order Service: Create return request
    - Generate return ID
    - Generate return label
    - Publish "ReturnRequested"
         │
         ▼
Customer ships item back
         │
         ▼
Warehouse Service: Receive & Inspect
         │
         ├─> Item acceptable → Publish "ReturnApproved"
         │                     └─> Publish "RefundRequest"
         │
         └─> Item damaged → Publish "ReturnRejected"
                            └─> Ship back to customer
```

---

## Event-Driven Architecture

### Events Published by Order Service

#### 1. OrderCreated
```json
{
  "eventId": "evt-789abc123",
  "eventType": "order.created",
  "timestamp": "2024-03-15T10:30:00Z",
  "version": 1,
  "data": {
    "orderId": "ORD-123e4567-e89b-12d3",
    "customerId": "CUST-12345",
    "totalAmount": 100000,
    "currency": "IDR",
    "items": [
      {
        "productId": "PROD-001",
        "quantity": 2,
        "price": 50000
      }
    ]
  }
}
```
**Listeners**: Payment Service, Inventory Service, Notification Service

#### 2. OrderConfirmed
```json
{
  "eventType": "order.confirmed",
  "timestamp": "2024-03-15T10:35:00Z",
  "data": {
    "orderId": "ORD-123e4567-e89b-12d3",
    "customerId": "CUST-12345",
    "confirmedAt": "2024-03-15T10:35:00Z"
  }
}
```
**Listeners**: Warehouse Service, Notification Service

#### 3. OrderShipped
```json
{
  "eventType": "order.shipped",
  "timestamp": "2024-03-15T14:00:00Z",
  "data": {
    "orderId": "ORD-123e4567-e89b-12d3",
    "trackingNumber": "JNE123456789",
    "shippedAt": "2024-03-15T14:00:00Z"
  }
}
```
**Listeners**: Notification Service, Analytics Service

#### 4. OrderDelivered
```json
{
  "eventType": "order.delivered",
  "timestamp": "2024-03-15T16:30:00Z",
  "data": {
    "orderId": "ORD-123e4567-e89b-12d3",
    "deliveredAt": "2024-03-15T16:30:00Z"
  }
}
```
**Listeners**: Notification Service, Analytics Service

#### 5. OrderCancelled
```json
{
  "eventType": "order.cancelled",
  "timestamp": "2024-03-15T11:00:00Z",
  "data": {
    "orderId": "ORD-123e4567-e89b-12d3",
    "reason": "Changed my mind",
    "initiatedBy": "CUSTOMER",
    "cancelledAt": "2024-03-15T11:00:00Z"
  }
}
```
**Listeners**: Payment Service (refund), Notification Service, Inventory Service

### Events Consumed by Order Service

#### 1. PaymentSuccess
```
From: Payment Service
Action:
  - Update order status to CONFIRMED
  - Publish OrderConfirmed event
  - Start fulfillment process
```

#### 2. PaymentFailed
```
From: Payment Service
Action:
  - Update order status to FAILED
  - Publish OrderFailed event
  - Notify customer to retry payment
```

#### 3. OrderPacked
```
From: Warehouse Service
Action:
  - Update order status to PACKED
  - Trigger shipping
```

#### 4. ShipmentDispatched
```
From: Shipping Service
Action:
  - Update order status to SHIPPED
  - Store tracking number
  - Publish OrderShipped event
```

---

## Error Handling

### HTTP Status Codes

| Code | Scenario | Example |
|------|----------|---------|
| 200 | Success | Order updated successfully |
| 201 | Created | Order successfully created |
| 400 | Bad Request | Invalid input format |
| 404 | Not Found | Order tidak ditemukan |
| 409 | Conflict | Invalid status transition |
| 422 | Unprocessable Entity | Business validation failed |
| 500 | Server Error | Database connection error |

### Error Response Format

```json
{
  "error": {
    "code": "ORDER_NOT_FOUND",
    "message": "Order dengan ID ORD-123 tidak ditemukan",
    "details": {
      "orderId": "ORD-123"
    },
    "timestamp": "2024-03-15T10:30:00Z"
  }
}
```

### Common Business Errors

```typescript
// Insufficient Inventory
{
  "code": "INSUFFICIENT_INVENTORY",
  "message": "Item PROD-001 tidak cukup stok",
  "details": { "requested": 5, "available": 2 }
}

// Invalid Status Transition
{
  "code": "INVALID_STATUS_TRANSITION",
  "message": "Tidak bisa mengubah status dari DELIVERED ke PENDING",
  "details": { "current": "DELIVERED", "requested": "PENDING" }
}

// Order Cancellation Not Allowed
{
  "code": "CANNOT_CANCEL_ORDER",
  "message": "Order tidak bisa dibatalkan karena sudah dikirim",
  "details": { "status": "SHIPPED" }
}

// Payment Processing Error
{
  "code": "PAYMENT_PROCESSING_ERROR",
  "message": "Gagal memproses pembayaran",
  "details": { "reason": "Connection timeout" }
}
```

---

## Development Guide

### Project Structure
```
src/
├── main.ts                          # Entry point
├── modules/
│   └── order/
│       ├── order.controller.ts      # HTTP handlers
│       ├── order.route.ts           # Route definitions
│       ├── services/
│       │   ├── order.service.ts     # Business logic
│       │   └── order-service.types.ts # Type definitions
│       ├── repository/
│       │   └── order.repository.ts  # Data access
│       └── schemas/
│           └── order.schema.ts      # Validation schemas
├── core/                            # Shared utilities
├── config/                          # Configuration
└── utils/                           # Helper functions
```

### Running the Service

```bash
# Install dependencies
pnpm install

# Start development server
pnpm run dev

# Build for production
pnpm run build

# Start production server
pnpm run start

# Run linting
pnpm run lint
pnpm run lint:fix
```

### Testing Checklist

- [ ] Create order with valid items
- [ ] Create order with insufficient inventory (should fail)
- [ ] Update order status through valid transitions
- [ ] Attempt invalid status transitions (should fail)
- [ ] Cancel order before payment (should allow)
- [ ] Cancel order after shipment (should fail)
- [ ] List orders with pagination
- [ ] Handle concurrent order creation
- [ ] Test event publishing
- [ ] Verify idempotency on retries

---

## References

### Related Services
- **Payment Service**: Handle payment processing & refunds
- **Inventory Service**: Track stock & reserve items
- **Shipping Service**: Handle shipment & tracking
- **Notification Service**: Send updates to customers

### Standards & Patterns
- **Event-Driven Architecture**: Loose coupling between services
- **Saga Pattern**: Distributed transaction (Create order → Payment → Fulfillment)
- **Idempotency**: Safe retries using event IDs
- **Status Machine**: Order status follows specific transitions

### Best Practices
1. Always publish events after data mutation
2. Use message queue (RabbitMQ/Kafka) for reliability
3. Implement retry logic for failed events
4. Log all important state changes
5. Use correlation IDs for request tracing
6. Validate input at API boundary
7. Return business-friendly error messages

---

**Document Version**: 1.0
**Last Updated**: March 2024
**Format**: OpenAPI 3.0 compatible
