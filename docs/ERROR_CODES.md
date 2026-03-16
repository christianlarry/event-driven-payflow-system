# ⚠️ Standardized Error Codes

In an asynchronous distributed architecture, errors can happen synchronously (during the API call) or asynchronously (during event processing).

## Standard Error Response Object (REST API)

All services exposing REST endpoints return a consistent error object to the Gateway/Client:

```json
{
  "error": {
    "code": "PAYMENT_DECLINED",
    "message": "The payment provider rejected the transaction due to insufficient funds.",
    "status": 402,
    "timestamp": "2026-03-14T10:15:30Z",
    "trace_id": "req-1234abcd-5678" // OpenTelemetry Trace ID
  }
}
```

## Global Error Codes Dictionary

| Error Code | HTTP Status | Context | Description | Action Required |
| :--- | :--- | :--- | :--- | :--- |
| `VALIDATION_FAILED` | `400 Bad Request` | Any Service | The request payload is malformed or invalid. | Correct payload and retry. |
| `INSUFFICIENT_STOCK` | `409 Conflict` | Inventory Service | Order contains items that exceed available physical stock. | Remove items from cart. |
| `PAYMENT_DECLINED` | `402 Payment Required` | Payment Service | Gateway rejected charge (insufficient funds, blocked, etc). | Update payment method. |
| `GATEWAY_TIMEOUT` | `504 Gateway Timeout` | Payment Service | The external payment gateway is unresponsive. | System will retry via Exponential Backoff. |
| `ORDER_NOT_FOUND` | `404 Not Found` | Order Service | Client polled an `order_id` that doesn't exist. | Verify `order_id`. |
| `DUPLICATE_TRANSACTION`| `409 Conflict` | Payment Service | Redis Idempotency Check hit. A payment is already processing for this ID. | None, system self-heals. |
| `SERVICE_UNAVAILABLE` | `503 Service Unavailable` | API Gateway | One of the core services (e.g. Order) is currently offline. | Implement Client-side Circuit Breaker. |

## Asynchronous Error Handling (Dead Letter Exchange)
If a service consumes an event (e.g., `payment.completed`) but throws an unhandled exception 5 times during processing, the event is routed to a `Dead Letter Exchange (DLX)`. These are NOT exposed to the client; they are monitored by Engineering via Datadog/Prometheus.
