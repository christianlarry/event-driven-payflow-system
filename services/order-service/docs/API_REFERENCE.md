# Order Service - API Reference & Specifications

## OpenAPI 3.0 Specification

```yaml
openapi: 3.0.0
info:
  title: Order Service API
  description: Microservice untuk mengelola order dalam sistem e-commerce event-driven
  version: 1.0.0
  contact:
    name: Order Service Team
  license:
    name: ISC

servers:
  - url: http://localhost:3001
    description: Development Server
  - url: https://api.example.com/order-service
    description: Production Server

tags:
  - name: Orders
    description: Order management operations
  - name: Order Status
    description: Order status tracking
  - name: Cancellations
    description: Order cancellation operations

paths:
  /orders:
    post:
      tags:
        - Orders
      summary: Create new order
      description: Submit a new order dengan items, quantity, dan shipping address
      operationId: createOrder
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/CreateOrderRequest'
            examples:
              standard:
                summary: Standard order with single address
                value:
                  customerId: "CUST-12345"
                  items:
                    - productId: "PROD-001"
                      quantity: 2
                      price: 50000
                  shippingAddress:
                    street: "Jl. Sudirman No. 1"
                    city: "Jakarta"
                    zipCode: "12190"
                    country: "ID"
                  paymentMethod: "CARD"
      responses:
        201:
          description: Order successfully created
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/OrderResponse'
        400:
          description: Bad request - invalid input
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'
              examples:
                invalidInput:
                  value:
                    error:
                      code: "INVALID_INPUT"
                      message: "Items array tidak boleh kosong"
        422:
          description: Unprocessable entity - business validation failed
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'
              examples:
                insufficientInventory:
                  value:
                    error:
                      code: "INSUFFICIENT_INVENTORY"
                      message: "Item PROD-001 tidak cukup stok"
                      details:
                        requested: 5
                        available: 2

    get:
      tags:
        - Orders
      summary: List all orders (admin)
      description: Retrieve paginated list of all orders
      operationId: listAllOrders
      parameters:
        - name: status
          in: query
          schema:
            type: string
            enum: [PENDING, CONFIRMED, PACKED, SHIPPED, DELIVERED, CANCELLED, RETURNED]
          description: Filter by order status
        - name: customerId
          in: query
          schema:
            type: string
          description: Filter by customer ID
        - name: limit
          in: query
          schema:
            type: integer
            default: 20
            minimum: 1
            maximum: 100
          description: Number of items per page
        - name: offset
          in: query
          schema:
            type: integer
            default: 0
            minimum: 0
          description: Number of items to skip
      responses:
        200:
          description: List of orders
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/OrderListResponse'

  /orders/{orderId}:
    get:
      tags:
        - Orders
      summary: Get order details
      description: Retrieve detailed information about a specific order
      operationId: getOrder
      parameters:
        - name: orderId
          in: path
          required: true
          schema:
            type: string
            format: uuid
          description: Unique order identifier
      responses:
        200:
          description: Order details
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/OrderResponse'
        404:
          description: Order not found
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'

  /orders/{orderId}/status:
    patch:
      tags:
        - Order Status
      summary: Update order status
      description: |
        Update order status dengan validasi state machine.
        
        Valid transitions:
        - PENDING → CONFIRMED (after payment success)
        - CONFIRMED → PACKED (by warehouse)
        - PACKED → SHIPPED (by shipping partner)
        - SHIPPED → DELIVERED (by shipping partner)
        - PENDING/CONFIRMED → CANCELLED (by customer/admin)
      operationId: updateOrderStatus
      parameters:
        - name: orderId
          in: path
          required: true
          schema:
            type: string
            format: uuid
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/UpdateOrderStatusRequest'
      responses:
        200:
          description: Order status updated successfully
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/OrderResponse'
        400:
          description: Invalid status transition
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'
        404:
          description: Order not found
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'
        409:
          description: Invalid state for this operation
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'

  /orders/{orderId}/cancel:
    post:
      tags:
        - Cancellations
      summary: Cancel order
      description: |
        Cancel an order. Hanya bisa dibatalkan jika status PENDING atau CONFIRMED.
        Jika order sudah dibayar, refund akan diproses otomatis.
      operationId: cancelOrder
      parameters:
        - name: orderId
          in: path
          required: true
          schema:
            type: string
            format: uuid
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/CancelOrderRequest'
      responses:
        200:
          description: Order cancelled successfully
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/OrderResponse'
        400:
          description: Order cannot be cancelled
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'
        404:
          description: Order not found
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'

  /customers/{customerId}/orders:
    get:
      tags:
        - Orders
      summary: List customer orders
      description: Retrieve paginated list of orders for a specific customer
      operationId: listCustomerOrders
      parameters:
        - name: customerId
          in: path
          required: true
          schema:
            type: string
          description: Customer identifier
        - name: status
          in: query
          schema:
            type: string
            enum: [PENDING, CONFIRMED, PACKED, SHIPPED, DELIVERED, CANCELLED, RETURNED]
          description: Filter by order status
        - name: limit
          in: query
          schema:
            type: integer
            default: 20
            minimum: 1
            maximum: 100
        - name: offset
          in: query
          schema:
            type: integer
            default: 0
            minimum: 0
      responses:
        200:
          description: List of customer orders
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/OrderListResponse'

components:
  schemas:
    # Request/Response Objects
    
    CreateOrderRequest:
      type: object
      required:
        - customerId
        - items
        - shippingAddress
        - paymentMethod
      properties:
        customerId:
          type: string
          description: Customer ID
          example: "CUST-12345"
        items:
          type: array
          minItems: 1
          items:
            $ref: '#/components/schemas/OrderItemRequest'
          description: Items dalam order
        shippingAddress:
          $ref: '#/components/schemas/Address'
        billingAddress:
          $ref: '#/components/schemas/Address'
          description: Jika kosong, gunakan shippingAddress
        paymentMethod:
          type: string
          enum: [CARD, BANK_TRANSFER, E_WALLET, COD]
          description: Metode pembayaran
        notes:
          type: string
          maxLength: 500
          description: Catatan tambahan untuk order

    OrderItemRequest:
      type: object
      required:
        - productId
        - quantity
        - price
      properties:
        productId:
          type: string
          example: "PROD-001"
        quantity:
          type: integer
          minimum: 1
          example: 2
        price:
          type: integer
          minimum: 0
          description: Price per unit in smallest currency unit
          example: 50000

    UpdateOrderStatusRequest:
      type: object
      required:
        - status
      properties:
        status:
          type: string
          enum: [PENDING, CONFIRMED, PACKED, SHIPPED, DELIVERED, CANCELLED]
        trackingNumber:
          type: string
          description: Tracking number (required for SHIPPED status)
        notes:
          type: string
          description: Status update notes

    CancelOrderRequest:
      type: object
      required:
        - reason
      properties:
        reason:
          type: string
          minLength: 1
          maxLength: 500
          description: Reason untuk pembatalan
          example: "Changed my mind"
        initiatedBy:
          type: string
          enum: [CUSTOMER, ADMIN, SYSTEM]
          default: CUSTOMER
          description: Who initiated the cancellation

    # Entity Objects

    OrderResponse:
      type: object
      properties:
        id:
          type: string
          format: uuid
          description: Order ID
        orderNumber:
          type: string
          description: Business-friendly order number
          example: "ORD-20240315-001"
        customerId:
          type: string
          description: Customer ID
        items:
          type: array
          items:
            $ref: '#/components/schemas/OrderItem'
        status:
          type: string
          enum: [PENDING, CONFIRMED, PACKED, SHIPPED, DELIVERED, CANCELLED, RETURNED]
        paymentStatus:
          type: string
          enum: [PENDING, SUCCESS, FAILED, REFUNDED]
        totalAmount:
          type: integer
          description: Total price in smallest currency unit
        currency:
          type: string
          description: ISO 4217 currency code
          example: "IDR"
        shippingAddress:
          $ref: '#/components/schemas/Address'
        billingAddress:
          $ref: '#/components/schemas/Address'
        shippingMethod:
          type: string
          example: "JNE_REGULAR"
        trackingNumber:
          type: string
          nullable: true
          description: Shipping tracking number
        createdAt:
          type: string
          format: date-time
        confirmedAt:
          type: string
          format: date-time
          nullable: true
        packedAt:
          type: string
          format: date-time
          nullable: true
        shippedAt:
          type: string
          format: date-time
          nullable: true
        deliveredAt:
          type: string
          format: date-time
          nullable: true
        cancelledAt:
          type: string
          format: date-time
          nullable: true

    OrderItem:
      type: object
      properties:
        id:
          type: string
          format: uuid
        productId:
          type: string
        quantity:
          type: integer
        unitPrice:
          type: integer
        subtotal:
          type: integer

    Address:
      type: object
      required:
        - street
        - city
        - zipCode
        - country
      properties:
        street:
          type: string
          example: "Jl. Sudirman No. 1"
        district:
          type: string
          description: District/subdistrict
          example: "Senayan"
        city:
          type: string
          example: "Jakarta"
        state:
          type: string
          description: State/province
        zipCode:
          type: string
          example: "12190"
        country:
          type: string
          description: ISO 3166-1 alpha-2 country code
          example: "ID"

    OrderListResponse:
      type: object
      properties:
        data:
          type: array
          items:
            $ref: '#/components/schemas/OrderResponse'
        pagination:
          $ref: '#/components/schemas/Pagination'

    Pagination:
      type: object
      properties:
        total:
          type: integer
          description: Total number of items
        limit:
          type: integer
          description: Items per page
        offset:
          type: integer
          description: Items skipped
        hasMore:
          type: boolean
          description: More items available

    ErrorResponse:
      type: object
      properties:
        error:
          type: object
          properties:
            code:
              type: string
              description: Error code for programmatic handling
              example: "ORDER_NOT_FOUND"
            message:
              type: string
              description: Human-readable error message
              example: "Order dengan ID ORD-123 tidak ditemukan"
            details:
              type: object
              nullable: true
              description: Additional error details
            timestamp:
              type: string
              format: date-time
              description: When the error occurred
            traceId:
              type: string
              description: Correlation ID for debugging

  securitySchemes:
    BearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT

security:
  - BearerAuth: []
```

---

## Request/Response Examples

### Create Order - Full Example

**Request:**
```bash
curl -X POST http://localhost:3001/orders \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "customerId": "CUST-12345",
    "items": [
      {
        "productId": "PROD-001",
        "quantity": 2,
        "price": 50000
      },
      {
        "productId": "PROD-002",
        "quantity": 1,
        "price": 100000
      }
    ],
    "shippingAddress": {
      "street": "Jl. Sudirman No. 1",
      "district": "Senayan",
      "city": "Jakarta",
      "state": "Jakarta",
      "zipCode": "12190",
      "country": "ID"
    },
    "billingAddress": {
      "street": "Jl. Sudirman No. 1",
      "city": "Jakarta",
      "zipCode": "12190",
      "country": "ID"
    },
    "paymentMethod": "CARD",
    "notes": "Please deliver in the morning"
  }'
```

**Response (201 Created):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "orderNumber": "ORD-20240315-001",
  "customerId": "CUST-12345",
  "status": "PENDING",
  "paymentStatus": "PENDING",
  "items": [
    {
      "id": "i-001",
      "productId": "PROD-001",
      "quantity": 2,
      "unitPrice": 50000,
      "subtotal": 100000
    },
    {
      "id": "i-002",
      "productId": "PROD-002",
      "quantity": 1,
      "unitPrice": 100000,
      "subtotal": 100000
    }
  ],
  "totalAmount": 200000,
  "currency": "IDR",
  "shippingAddress": {
    "street": "Jl. Sudirman No. 1",
    "district": "Senayan",
    "city": "Jakarta",
    "state": "Jakarta",
    "zipCode": "12190",
    "country": "ID"
  },
  "shippingMethod": "STANDARD",
  "createdAt": "2024-03-15T10:30:00Z"
}
```

---

### Get Order Details

**Request:**
```bash
curl -X GET http://localhost:3001/orders/550e8400-e29b-41d4-a716-446655440000 \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Response (200 OK):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "orderNumber": "ORD-20240315-001",
  "customerId": "CUST-12345",
  "status": "SHIPPED",
  "paymentStatus": "SUCCESS",
  "items": [...],
  "totalAmount": 200000,
  "currency": "IDR",
  "shippingAddress": {...},
  "trackingNumber": "JNE123456789",
  "createdAt": "2024-03-15T10:30:00Z",
  "confirmedAt": "2024-03-15T10:35:00Z",
  "packedAt": "2024-03-15T12:00:00Z",
  "shippedAt": "2024-03-15T14:00:00Z"
}
```

---

### Update Order Status

**Request (Mark as delivered):**
```bash
curl -X PATCH http://localhost:3001/orders/550e8400-e29b-41d4-a716-446655440000/status \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "status": "DELIVERED",
    "notes": "Delivered to recipient"
  }'
```

**Response (200 OK):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "orderNumber": "ORD-20240315-001",
  "status": "DELIVERED",
  "deliveredAt": "2024-03-15T16:30:00Z",
  ...
}
```

---

### Cancel Order

**Request:**
```bash
curl -X POST http://localhost:3001/orders/550e8400-e29b-41d4-a716-446655440000/cancel \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "reason": "Changed my mind, found better price elsewhere",
    "initiatedBy": "CUSTOMER"
  }'
```

**Response (200 OK):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "orderNumber": "ORD-20240315-001",
  "status": "CANCELLED",
  "cancelledAt": "2024-03-15T11:00:00Z",
  ...
}
```

---

### List Customer Orders

**Request:**
```bash
curl -X GET "http://localhost:3001/customers/CUST-12345/orders?status=SHIPPED&limit=10&offset=0" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "orderNumber": "ORD-20240315-001",
      "status": "SHIPPED",
      "totalAmount": 200000,
      "currency": "IDR",
      "createdAt": "2024-03-15T10:30:00Z"
    },
    {
      "id": "660e8400-e29b-41d4-a716-446655440001",
      "orderNumber": "ORD-20240314-001",
      "status": "SHIPPED",
      "totalAmount": 150000,
      "currency": "IDR",
      "createdAt": "2024-03-14T15:20:00Z"
    }
  ],
  "pagination": {
    "total": 45,
    "limit": 10,
    "offset": 0,
    "hasMore": true
  }
}
```

---

## Error Examples

### Invalid Input (400)
```json
{
  "error": {
    "code": "INVALID_INPUT",
    "message": "Request body validation failed",
    "details": {
      "errors": [
        {
          "field": "items",
          "message": "Items array must contain at least 1 item"
        },
        {
          "field": "shippingAddress.zipCode",
          "message": "zipCode must be a valid format"
        }
      ]
    },
    "timestamp": "2024-03-15T10:30:00Z",
    "traceId": "trace-123abc"
  }
}
```

### Business Validation Error (422)
```json
{
  "error": {
    "code": "INSUFFICIENT_INVENTORY",
    "message": "One or more items are out of stock",
    "details": {
      "outOfStockItems": [
        {
          "productId": "PROD-001",
          "requested": 5,
          "available": 2
        }
      ]
    },
    "timestamp": "2024-03-15T10:30:00Z",
    "traceId": "trace-123abc"
  }
}
```

### Not Found (404)
```json
{
  "error": {
    "code": "ORDER_NOT_FOUND",
    "message": "Order dengan ID 550e8400-e29b-41d4-a716-446655440000 tidak ditemukan",
    "timestamp": "2024-03-15T10:30:00Z",
    "traceId": "trace-123abc"
  }
}
```

### Invalid State Transition (409)
```json
{
  "error": {
    "code": "INVALID_STATUS_TRANSITION",
    "message": "Cannot transition from DELIVERED to PENDING",
    "details": {
      "currentStatus": "DELIVERED",
      "requestedStatus": "PENDING",
      "validTransitions": ["RETURNED"]
    },
    "timestamp": "2024-03-15T10:30:00Z",
    "traceId": "trace-123abc"
  }
}
```

---

**Document Version**: 1.0
**Last Updated**: March 2024
**OpenAPI Version**: 3.0.0
