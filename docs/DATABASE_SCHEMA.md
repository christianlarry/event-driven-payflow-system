# 🗄️ Database Schemas (Database-per-Service)

To enforce true decoupling, PayFlow uses a "Database-per-Service" pattern. Each microservice connects to its own isolated logical database within the PostgreSQL instance.

**Important Note:** The `Order Service` cannot join tables with the `Inventory Service`. All cross-domain data needs must be resolved via APIs or Event duplication (if absolutely necessary).

---

## 1. Order Service DB (`payflow_orders`)

The Order Service acts as the orchestrator of the state machine.

```mermaid
erDiagram
    orders {
        uuid id PK "Primary Key"
        string customer_id "FK to User System (external)"
        enum status "PENDING, PROCESSING, COMPLETED, CANCELLED"
        decimal total_amount
        string currency
        timestamp created_at
        timestamp updated_at
    }
    order_items {
        uuid id PK
        uuid order_id FK "Linked to orders"
        string product_id
        integer quantity
        decimal unit_price
    }
    
    orders ||--o{ order_items : contains
```

---

## 2. Inventory Service DB (`payflow_inventory`)

The Inventory Service focuses purely on stock levels. Note that we store `reserved_quantity` to handle concurrent checkouts gracefully.

```mermaid
erDiagram
    products {
        string product_id PK "Usually SKU or external ID"
        string name
        integer total_stock "Physical stock available"
        integer reserved_quantity "Stock currently tied up in PENDING orders"
        timestamp updated_at
    }
    
    reservations {
        uuid id PK
        string product_id FK
        uuid order_id "Reference ID from the Event"
        integer quantity
        enum status "RESERVED, RELEASED, COMMITTED"
        timestamp expires_at "If TTL passes, auto-release"
    }

    products ||--o{ reservations : has
```

*Formula for available stock: `total_stock - reserved_quantity`*

---

## 3. Payment Service DB (`payflow_payments`)

The Payment Service maintains a ledger of all transaction attempts, ensuring auditability and handling retries.

```mermaid
erDiagram
    transactions {
        uuid id PK
        uuid order_id "Reference to the external Order"
        decimal amount
        string currency
        string provider "stripe, paypal, mock"
        string provider_transaction_id "ID from the external gateway"
        enum status "PENDING, SUCCESS, FAILED, REFUNDED"
        string failure_reason "Nullable"
        timestamp created_at
    }
```
