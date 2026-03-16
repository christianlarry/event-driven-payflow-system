# 📐 System Design & Architecture

## 1. Introduction & Problem Statement
In a monolithic application, processing an order involves synchronous calls to check inventory, charge a credit card, and send an email. If the payment gateway is slow, the entire thread is blocked. If the email service goes down, the checkout fails. 

**PayFlow** solves this using an **Event-Driven Architecture (EDA)**. By decoupling services and using a message broker (RabbitMQ), we achieve:
- **High Availability**: Services can go offline without bringing down the system; events are queued.
- **Scalability**: We can scale the Payment Service independently of the Inventory Service.
- **Performance**: The client receives a fast acknowledgment (Order Pending) while heavy processing happens asynchronously.

## 2. Core Architectural Principles
- **Microservices Architecture**: The system is split by business domains (Order, Inventory, Payment, Notification).
- **Database-per-Service**: Each service owns its data. The Order Service cannot query the Inventory DB directly; it must rely on events or API calls.
- **Event Choreography**: Instead of a central orchestrator telling services what to do, services emit domain events (`OrderCreated`) and other services react to them.
- **Eventual Consistency**: Because transactions span multiple databases, the system relies on eventual consistency. We handle failures via compensatory transactions (e.g., if payment fails, we must un-reserve inventory).

## 3. High-Level Architecture Diagram

```mermaid
graph TD
    Client([Mobile/Web Client]) -->|POST /orders| API_Gateway[API Gateway]
    
    API_Gateway -->|REST| OrderService[Order Service]
    
    subgraph Microservices
        OrderService
        InventoryService[Inventory Service]
        PaymentService[Payment Service]
        NotificationService[Notification Service]
    end

    subgraph Message Broker
        RabbitMQ[(RabbitMQ Topic Exchange)]
    end

    subgraph Databases
        OrderDB[(Order DB - Postgres)]
        InventoryDB[(Inventory DB - Postgres)]
        PaymentDB[(Payment DB - Postgres)]
    end
    
    subgraph Caches
        Redis[(Redis - Distributed Locks & Idempotency)]
    end

    OrderService -->|Writes| OrderDB
    InventoryService -->|Writes| InventoryDB
    PaymentService -->|Writes| PaymentDB
    
    OrderService -.->|Publishes: order.created| RabbitMQ
    RabbitMQ -.->|Consumes: order.created| InventoryService
    
    InventoryService -.->|Publishes: inventory.reserved| RabbitMQ
    RabbitMQ -.->|Consumes: inventory.reserved| PaymentService
    
    PaymentService -.->|Publishes: payment.completed / payment.failed| RabbitMQ
    RabbitMQ -.->|Consumes: payment.*| OrderService
    RabbitMQ -.->|Consumes: *| NotificationService
    
    PaymentService --- Redis
    OrderService --- Redis
```

## 4. Component Breakdown & Responsibilities

### 4.1. Order Service
- **Role**: The source of truth for the user's order lifecycle.
- **Flow**: Receives checkout request -> Validates payload -> Saves order as `PENDING` -> Publishes `order.created`.
- **State Machine**: `PENDING` -> `PROCESSING` (after inventory) -> `COMPLETED` (after payment) or `CANCELLED` (if payment/inventory fails).

### 4.2. Inventory Service
- **Role**: Manages stock levels and prevents overselling.
- **Flow**: Listens to `order.created` -> Uses Redis distributed lock on SKU -> Checks `stock_level` -> Updates `reserved_quantity` -> Publishes `inventory.reserved` OR `inventory.exhausted`.

### 4.3. Payment Service
- **Role**: Integrates with external payment gateways (Stripe, PayPal - mocked for this project).
- **Flow**: Listens to `inventory.reserved` -> Checks Redis for idempotency key to prevent double charging -> Attempts charge -> Publishes `payment.completed` OR `payment.failed`.

### 4.4. Notification Service
- **Role**: Informs the user of system state changes.
- **Flow**: Listens to a wildcard routing key (`#`) or specific events (`payment.completed`, `order.cancelled`) and pushes emails/SMS.

## 5. Resiliency & Reliability Patterns

### 5.1. Idempotency (Preventing Double Actions)
In distributed systems, a message might be delivered more than once (At-Least-Once delivery).
- **Solution**: Services use Redis to store an `idempotency_key` (usually the `event_id` or `order_id`). Before processing a payment, the Payment Service checks Redis. If the key exists, it skips processing.

### 5.2. Dead-Letter Queues (DLQ)
What happens if the Notification Service has a bug and crashes every time it reads a specific message?
- **Solution**: If a message fails processing X times (using an exponential backoff retry), RabbitMQ routes it to a Dead-Letter Exchange (DLX). Engineers can then inspect the DLQ, fix the bug, and replay the messages.

### 5.3. Compensating Transactions (Saga Pattern - Choreography)
If the Payment Service fails to charge the card, the order must be cancelled, and the reserved inventory must be returned.
- **Flow**: Payment Service publishes `payment.failed` -> Order Service updates to `CANCELLED` -> Inventory Service listens to `payment.failed` and decrements `reserved_quantity`.

### 5.4. Transactional Outbox Pattern (Planned)
How do we guarantee that an order is saved to the Postgres DB *and* the event is published to RabbitMQ without distributed transactions (2PC)?
- **Solution**: The Order Service saves the order AND an `Event` record to an `Outbox` table in the same Postgres transaction. A separate process (e.g., Debezium or a polling worker) reads the `Outbox` table and publishes to RabbitMQ, ensuring At-Least-Once delivery even if the service crashes immediately after DB commit.

## 6. Technology Justification
- **Node.js / TypeScript**: Excellent ecosystem for asynchronous I/O and rapid API development. TypeScript provides necessary safety for complex event payloads.
- **PostgreSQL**: ACID compliance is non-negotiable for financial and inventory data.
- **RabbitMQ**: Chosen over Kafka because this system requires complex routing (Topic Exchanges) and immediate, reliable processing rather than stream processing or log replay.
- **Redis**: Fast, in-memory datastore perfect for short-lived distributed locks and idempotency keys.
