# 📨 Event Schema Registry

In our Event-Driven Architecture, the message structure is the contract between microservices. Changes to these schemas must be backward-compatible or handled via explicit versioning (e.g., `v2.order.created`).

All events share a common envelope (headers) for routing and traceability.

---

## Standard Event Envelope

Every payload published to RabbitMQ is wrapped in this structure:

```json
{
  "event_id": "uuid-v4",
  "event_type": "string",
  "aggregate_id": "uuid-v4",
  "timestamp": "ISO-8601",
  "version": 1,
  "payload": { ... } // See domain events below
}
```
- `aggregate_id`: Typically the `order_id` in this system, used as the Redis Idempotency Key.

---

## 1. `order.created`
**Producer:** Order Service
**Consumer(s):** Inventory Service
**Description:** Emitted when a user successfully submits an order.

**Payload:**
```json
{
  "order_id": "ord_123",
  "customer_id": "cust_456",
  "total_amount": 150.00,
  "items": [
    {
      "product_id": "prod_789",
      "quantity": 1
    }
  ]
}
```

---

## 2. `inventory.reserved`
**Producer:** Inventory Service
**Consumer(s):** Payment Service
**Description:** Emitted when the requested items have been successfully reserved (but not yet permanently deducted).

**Payload:**
```json
{
  "order_id": "ord_123",
  "reservation_id": "res_999",
  "status": "SUCCESS" // or FAILED if out of stock
}
```

---

## 3. `payment.completed`
**Producer:** Payment Service
**Consumer(s):** Order Service, Notification Service
**Description:** Emitted when the credit card is successfully charged.

**Payload:**
```json
{
  "order_id": "ord_123",
  "transaction_id": "txn_stripe_abc",
  "amount_charged": 150.00,
  "currency": "USD"
}
```

---

## 4. `payment.failed`
**Producer:** Payment Service
**Consumer(s):** Order Service, Inventory Service (for compensation/rollback)
**Description:** Emitted when the charge declines.

**Payload:**
```json
{
  "order_id": "ord_123",
  "reason": "insufficient_funds",
  "error_code": "DECLINED"
}
```
