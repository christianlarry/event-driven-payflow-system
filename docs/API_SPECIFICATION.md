# 🔌 API Specification

This document defines the REST API contracts exposed via the API Gateway. Internal service-to-service communication is handled via RabbitMQ events, not REST.

## Base URL
`http://localhost:3000/api/v1`

---

## 1. Orders

### `POST /orders`
Creates a new order and initiates the processing pipeline.

**Request Body:**
```json
{
  "customer_id": "cust_12345",
  "items": [
    {
      "product_id": "prod_987",
      "quantity": 2,
      "price": 150.00
    }
  ],
  "payment_method_id": "pm_card_visa"
}
```

**Response (202 Accepted):**
*The system returns 202 because the order is accepted but processing happens asynchronously.*
```json
{
  "status": "success",
  "message": "Order accepted and is pending processing.",
  "data": {
    "order_id": "ord_abc123",
    "status": "PENDING",
    "estimated_total": 300.00
  }
}
```

### `GET /orders/{order_id}`
Polls the current status of an order.

**Response (200 OK):**
```json
{
  "order_id": "ord_abc123",
  "status": "COMPLETED", 
  "total_amount": 300.00,
  "created_at": "2026-03-14T10:00:00Z",
  "updated_at": "2026-03-14T10:00:05Z"
}
```
*(Status enum: `PENDING`, `PROCESSING`, `COMPLETED`, `CANCELLED`)*

---

## 2. Products / Inventory

### `GET /products`
List available products.

**Response (200 OK):**
```json
{
  "data": [
    {
      "product_id": "prod_987",
      "name": "Mechanical Keyboard",
      "price": 150.00,
      "available_stock": 45
    }
  ]
}
```

### `GET /products/{product_id}/availability`
Check stock before checking out.

**Response (200 OK):**
```json
{
  "product_id": "prod_987",
  "in_stock": true,
  "available_quantity": 45
}
```
