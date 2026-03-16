# Order Service - Implementation Guide

## 📚 Table of Contents
- [Database Schema](#database-schema)
- [Service Layer](#service-layer)
- [Repository Pattern](#repository-pattern)
- [Event Handling](#event-handling)
- [Validation](#validation)
- [Error Handling](#error-handling)
- [Testing Strategy](#testing-strategy)
- [Deployment](#deployment)

---

## Database Schema

### Order Table

```sql
CREATE TABLE orders (
  -- Primary Key
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Business Identifiers
  order_number VARCHAR(50) UNIQUE NOT NULL,
  customer_id VARCHAR(50) NOT NULL,
  
  -- Status
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    -- Values: PENDING, CONFIRMED, PACKED, SHIPPED, DELIVERED, CANCELLED, RETURNED
  payment_status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    -- Values: PENDING, SUCCESS, FAILED, REFUNDED
  
  -- Financial
  total_amount BIGINT NOT NULL,  -- in smallest currency unit (e.g., cents)
  currency VARCHAR(3) NOT NULL DEFAULT 'IDR',
  
  -- Addresses
  shipping_address JSONB NOT NULL,
  billing_address JSONB NOT NULL,
  
  -- Shipping
  shipping_method VARCHAR(50),
  tracking_number VARCHAR(100),
  
  -- Additional Info
  payment_method VARCHAR(50),
  notes TEXT,
  metadata JSONB,
  
  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  packed_at TIMESTAMPTZ,
  shipped_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  -- Indexes
  CONSTRAINT valid_status CHECK (status IN ('PENDING', 'CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED')),
  CONSTRAINT valid_payment_status CHECK (payment_status IN ('PENDING', 'SUCCESS', 'FAILED', 'REFUNDED'))
);

CREATE INDEX idx_orders_customer_id ON orders(customer_id);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_payment_status ON orders(payment_status);
CREATE INDEX idx_orders_order_number ON orders(order_number);
CREATE INDEX idx_orders_created_at ON orders(created_at DESC);
CREATE INDEX idx_orders_customer_id_status ON orders(customer_id, status);
```

### Order Items Table

```sql
CREATE TABLE order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Foreign Key
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  
  -- Product Info
  product_id VARCHAR(50) NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price BIGINT NOT NULL,
  subtotal BIGINT NOT NULL,
  
  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  CONSTRAINT valid_prices CHECK (unit_price >= 0 AND subtotal >= 0)
);

CREATE INDEX idx_order_items_order_id ON order_items(order_id);
CREATE INDEX idx_order_items_product_id ON order_items(product_id);
```

### Order Events Table (Event Sourcing)

```sql
CREATE TABLE order_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Event Info
  event_type VARCHAR(100) NOT NULL,
    -- e.g., order.created, order.confirmed, order.shipped
  event_id VARCHAR(100) UNIQUE NOT NULL,  -- Idempotency key
  
  -- Reference
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  aggregate_version INT NOT NULL,
  
  -- Payload
  payload JSONB NOT NULL,
  
  -- Metadata
  triggered_by VARCHAR(50),  -- CUSTOMER, ADMIN, SYSTEM, SERVICE_NAME
  correlation_id VARCHAR(100),
  caused_by_event_id VARCHAR(100),
  
  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_order_events_order_id ON order_events(order_id);
CREATE INDEX idx_order_events_event_type ON order_events(event_type);
CREATE INDEX idx_order_events_created_at ON order_events(created_at DESC);
CREATE INDEX idx_order_events_event_id ON order_events(event_id);
```

---

## Service Layer

### Order Service Structure

```typescript
// src/modules/order/services/order.service.ts

import { Logger } from 'winston';
import { OrderRepository } from '../repository/order.repository';
import { EventPublisher } from '@/core/events/event-publisher';
import { CreateOrderRequest, UpdateOrderStatusRequest } from '../schemas/order.schema';

export class OrderService {
  constructor(
    private orderRepository: OrderRepository,
    private eventPublisher: EventPublisher,
    private logger: Logger
  ) {}

  /**
   * Create a new order
   * 
   * Flow:
   * 1. Validate input (items, customer, inventory)
   * 2. Reserve inventory
   * 3. Create order in database
   * 4. Publish OrderCreated event
   * 5. Return order details
   */
  async createOrder(request: CreateOrderRequest): Promise<Order> {
    this.logger.info('Creating order for customer', { 
      customerId: request.customerId 
    });

    // 1. Validate request
    const validatedRequest = validateCreateOrderRequest(request);

    // 2. Check inventory availability
    const inventoryCheck = await this.checkInventory(validatedRequest.items);
    if (!inventoryCheck.available) {
      throw new InsufficientInventoryError(inventoryCheck.outOfStock);
    }

    // 3. Reserve inventory
    const reservationId = await this.inventoryService.reserve(
      validatedRequest.items,
      { correlationId: generateCorrelationId() }
    );

    try {
      // 4. Create order
      const orderNumber = await this.generateOrderNumber();
      const order = await this.orderRepository.create({
        orderNumber,
        customerId: request.customerId,
        items: validatedRequest.items,
        shippingAddress: validatedRequest.shippingAddress,
        billingAddress: validatedRequest.billingAddress,
        paymentMethod: validatedRequest.paymentMethod,
        status: 'PENDING',
        paymentStatus: 'PENDING',
        totalAmount: calculateTotal(validatedRequest.items),
        currency: 'IDR'
      });

      // 5. Publish event
      await this.eventPublisher.publish('order.created', {
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId,
        totalAmount: order.totalAmount,
        items: order.items,
        paymentMethod: order.paymentMethod
      });

      this.logger.info('Order created successfully', { orderId: order.id });
      return order;

    } catch (error) {
      // Rollback inventory reservation
      await this.inventoryService.releaseReservation(reservationId);
      throw error;
    }
  }

  /**
   * Confirm order after payment
   * 
   * Called by: Payment Service (via event)
   * Transition: PENDING → CONFIRMED
   */
  async confirmOrder(orderId: string): Promise<Order> {
    const order = await this.orderRepository.findById(orderId);
    
    if (!order) {
      throw new OrderNotFoundError(orderId);
    }

    if (order.status !== 'PENDING') {
      throw new InvalidStatusTransitionError(order.status, 'CONFIRMED');
    }

    const updatedOrder = await this.orderRepository.update(orderId, {
      status: 'CONFIRMED',
      paymentStatus: 'SUCCESS',
      confirmedAt: new Date()
    });

    // Publish event for warehouse to start fulfillment
    await this.eventPublisher.publish('order.confirmed', {
      orderId: updatedOrder.id,
      customerId: updatedOrder.customerId
    });

    return updatedOrder;
  }

  /**
   * Update order status with validation
   * 
   * Allowed transitions:
   * - PENDING → CONFIRMED (payment success)
   * - CONFIRMED → PACKED (warehouse)
   * - PACKED → SHIPPED (shipping partner)
   * - SHIPPED → DELIVERED (customer)
   */
  async updateOrderStatus(
    orderId: string,
    request: UpdateOrderStatusRequest
  ): Promise<Order> {
    const order = await this.orderRepository.findById(orderId);
    
    if (!order) {
      throw new OrderNotFoundError(orderId);
    }

    // Validate status transition
    this.validateStatusTransition(order.status, request.status);

    // Update order
    const updatedOrder = await this.orderRepository.update(orderId, {
      status: request.status,
      [this.getTimestampField(request.status)]: new Date(),
      ...(request.trackingNumber && { trackingNumber: request.trackingNumber })
    });

    // Publish event
    await this.eventPublisher.publish(`order.${request.status.toLowerCase()}`, {
      orderId: updatedOrder.id,
      status: updatedOrder.status,
      trackingNumber: updatedOrder.trackingNumber
    });

    return updatedOrder;
  }

  /**
   * Cancel order with refund if needed
   * 
   * Conditions:
   * - Only PENDING or CONFIRMED status can be cancelled
   * - If paid, trigger refund
   */
  async cancelOrder(
    orderId: string,
    reason: string,
    initiatedBy: 'CUSTOMER' | 'ADMIN' | 'SYSTEM'
  ): Promise<Order> {
    const order = await this.orderRepository.findById(orderId);
    
    if (!order) {
      throw new OrderNotFoundError(orderId);
    }

    // Check if cancellable
    if (!['PENDING', 'CONFIRMED'].includes(order.status)) {
      throw new CannotCancelOrderError(order.status);
    }

    // If paid, request refund
    if (order.paymentStatus === 'SUCCESS') {
      await this.eventPublisher.publish('payment.refund_requested', {
        orderId: order.id,
        amount: order.totalAmount,
        reason: `Order cancelled: ${reason}`
      });
    }

    // Release inventory reservation
    await this.inventoryService.release(order.id);

    // Update order
    const cancelledOrder = await this.orderRepository.update(orderId, {
      status: 'CANCELLED',
      cancelledAt: new Date()
    });

    // Publish event
    await this.eventPublisher.publish('order.cancelled', {
      orderId: cancelledOrder.id,
      reason,
      initiatedBy
    });

    return cancelledOrder;
  }

  /**
   * List orders with filtering and pagination
   */
  async listOrders(
    filters: OrderFilters,
    pagination: PaginationParams
  ): Promise<PaginatedResult<Order>> {
    return this.orderRepository.findAll(filters, pagination);
  }

  /**
   * Get order details
   */
  async getOrder(orderId: string): Promise<Order> {
    const order = await this.orderRepository.findById(orderId);
    
    if (!order) {
      throw new OrderNotFoundError(orderId);
    }

    return order;
  }

  // ===== Private Helper Methods =====

  private validateStatusTransition(currentStatus: string, newStatus: string): void {
    const validTransitions: Record<string, string[]> = {
      'PENDING': ['CONFIRMED', 'CANCELLED'],
      'CONFIRMED': ['PACKED', 'CANCELLED'],
      'PACKED': ['SHIPPED'],
      'SHIPPED': ['DELIVERED'],
      'DELIVERED': ['RETURNED'],
      'CANCELLED': [],
      'RETURNED': []
    };

    const allowed = validTransitions[currentStatus] || [];
    
    if (!allowed.includes(newStatus)) {
      throw new InvalidStatusTransitionError(currentStatus, newStatus);
    }
  }

  private getTimestampField(status: string): string {
    const timestampFields: Record<string, string> = {
      'CONFIRMED': 'confirmedAt',
      'PACKED': 'packedAt',
      'SHIPPED': 'shippedAt',
      'DELIVERED': 'deliveredAt',
      'CANCELLED': 'cancelledAt'
    };
    return timestampFields[status] || 'updatedAt';
  }

  private async checkInventory(items: OrderItemRequest[]): Promise<InventoryCheckResult> {
    // Call inventory service to check availability
    return this.inventoryService.check(items);
  }

  private async generateOrderNumber(): Promise<string> {
    const date = new Date();
    const dateStr = date.toISOString().slice(0, 10).replace(/-/g, '');
    const sequence = await this.orderRepository.getNextSequence(dateStr);
    return `ORD-${dateStr}-${String(sequence).padStart(3, '0')}`;
  }
}
```

---

## Repository Pattern

### Order Repository

```typescript
// src/modules/order/repository/order.repository.ts

import { Database } from '@/core/database';
import { Order, CreateOrderInput, UpdateOrderInput } from '../schemas/order.schema';

export class OrderRepository {
  constructor(private db: Database) {}

  /**
   * Create new order
   */
  async create(input: CreateOrderInput): Promise<Order> {
    const query = `
      INSERT INTO orders (
        order_number, customer_id, status, payment_status,
        total_amount, currency, shipping_address, billing_address,
        payment_method, notes
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *;
    `;

    const result = await this.db.query(query, [
      input.orderNumber,
      input.customerId,
      input.status,
      input.paymentStatus,
      input.totalAmount,
      input.currency,
      JSON.stringify(input.shippingAddress),
      JSON.stringify(input.billingAddress),
      input.paymentMethod,
      input.notes
    ]);

    if (result.rows.length === 0) {
      throw new Error('Failed to create order');
    }

    const order = result.rows[0];

    // Insert order items
    await this.insertOrderItems(order.id, input.items);

    // Return complete order with items
    return this.findById(order.id);
  }

  /**
   * Find order by ID
   */
  async findById(orderId: string): Promise<Order | null> {
    const query = `
      SELECT o.*, 
        array_agg(
          json_build_object(
            'id', oi.id,
            'productId', oi.product_id,
            'quantity', oi.quantity,
            'unitPrice', oi.unit_price,
            'subtotal', oi.subtotal
          ) ORDER BY oi.created_at
        ) as items
      FROM orders o
      LEFT JOIN order_items oi ON o.id = oi.order_id
      WHERE o.id = $1
      GROUP BY o.id;
    `;

    const result = await this.db.query(query, [orderId]);
    
    if (result.rows.length === 0) {
      return null;
    }

    return this.mapRowToOrder(result.rows[0]);
  }

  /**
   * Find by order number
   */
  async findByOrderNumber(orderNumber: string): Promise<Order | null> {
    const query = `
      SELECT o.*, 
        array_agg(
          json_build_object(
            'id', oi.id,
            'productId', oi.product_id,
            'quantity', oi.quantity,
            'unitPrice', oi.unit_price,
            'subtotal', oi.subtotal
          ) ORDER BY oi.created_at
        ) as items
      FROM orders o
      LEFT JOIN order_items oi ON o.id = oi.order_id
      WHERE o.order_number = $1
      GROUP BY o.id;
    `;

    const result = await this.db.query(query, [orderNumber]);
    
    if (result.rows.length === 0) {
      return null;
    }

    return this.mapRowToOrder(result.rows[0]);
  }

  /**
   * Update order
   */
  async update(orderId: string, input: UpdateOrderInput): Promise<Order> {
    const updates = [];
    const values = [];
    let paramCount = 1;

    const updateFields = {
      'status': 'status',
      'paymentStatus': 'payment_status',
      'trackingNumber': 'tracking_number',
      'confirmedAt': 'confirmed_at',
      'packedAt': 'packed_at',
      'shippedAt': 'shipped_at',
      'deliveredAt': 'delivered_at',
      'cancelledAt': 'cancelled_at'
    };

    for (const [key, dbColumn] of Object.entries(updateFields)) {
      if (input[key] !== undefined) {
        updates.push(`${dbColumn} = $${paramCount++}`);
        values.push(input[key]);
      }
    }

    updates.push(`updated_at = $${paramCount++}`);
    values.push(new Date());

    values.push(orderId);

    const query = `
      UPDATE orders
      SET ${updates.join(', ')}
      WHERE id = $${paramCount}
      RETURNING *;
    `;

    const result = await this.db.query(query, values);

    if (result.rows.length === 0) {
      throw new Error('Failed to update order');
    }

    // Fetch full order with items
    return this.findById(orderId);
  }

  /**
   * Find all orders with filters and pagination
   */
  async findAll(
    filters: OrderFilters,
    pagination: PaginationParams
  ): Promise<PaginatedResult<Order>> {
    let whereConditions = [];
    let params = [];
    let paramCount = 1;

    // Build WHERE clause
    if (filters.customerId) {
      whereConditions.push(`o.customer_id = $${paramCount++}`);
      params.push(filters.customerId);
    }

    if (filters.status) {
      whereConditions.push(`o.status = $${paramCount++}`);
      params.push(filters.status);
    }

    if (filters.paymentStatus) {
      whereConditions.push(`o.payment_status = $${paramCount++}`);
      params.push(filters.paymentStatus);
    }

    if (filters.startDate) {
      whereConditions.push(`o.created_at >= $${paramCount++}`);
      params.push(filters.startDate);
    }

    if (filters.endDate) {
      whereConditions.push(`o.created_at <= $${paramCount++}`);
      params.push(filters.endDate);
    }

    const whereClause = whereConditions.length > 0 
      ? `WHERE ${whereConditions.join(' AND ')}`
      : '';

    // Count total
    const countQuery = `SELECT COUNT(*) as total FROM orders o ${whereClause}`;
    const countResult = await this.db.query(countQuery, params);
    const total = parseInt(countResult.rows[0].total);

    // Get paginated results
    params.push(pagination.limit);
    params.push(pagination.offset);

    const dataQuery = `
      SELECT o.*, 
        array_agg(
          json_build_object(
            'id', oi.id,
            'productId', oi.product_id,
            'quantity', oi.quantity,
            'unitPrice', oi.unit_price,
            'subtotal', oi.subtotal
          ) ORDER BY oi.created_at
        ) as items
      FROM orders o
      LEFT JOIN order_items oi ON o.id = oi.order_id
      ${whereClause}
      GROUP BY o.id
      ORDER BY o.created_at DESC
      LIMIT $${paramCount++} OFFSET $${paramCount}
    `;

    const result = await this.db.query(dataQuery, params);

    return {
      data: result.rows.map(row => this.mapRowToOrder(row)),
      pagination: {
        total,
        limit: pagination.limit,
        offset: pagination.offset,
        hasMore: pagination.offset + pagination.limit < total
      }
    };
  }

  /**
   * Get next sequence number for order numbering
   */
  async getNextSequence(dateStr: string): Promise<number> {
    const query = `
      SELECT COUNT(*) as seq 
      FROM orders 
      WHERE order_number LIKE $1
    `;

    const result = await this.db.query(query, [`ORD-${dateStr}-%`]);
    return parseInt(result.rows[0].seq) + 1;
  }

  // ===== Private Helper Methods =====

  private async insertOrderItems(orderId: string, items: OrderItemInput[]): Promise<void> {
    const query = `
      INSERT INTO order_items (order_id, product_id, quantity, unit_price, subtotal)
      VALUES ${items.map((_, i) => {
        const offset = i * 5;
        return `($1, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5})`;
      }).join(', ')}
    `;

    const values = [orderId];
    for (const item of items) {
      values.push(item.productId, item.quantity, item.unitPrice, item.subtotal);
    }

    await this.db.query(query, values);
  }

  private mapRowToOrder(row: any): Order {
    return {
      id: row.id,
      orderNumber: row.order_number,
      customerId: row.customer_id,
      status: row.status,
      paymentStatus: row.payment_status,
      totalAmount: row.total_amount,
      currency: row.currency,
      shippingAddress: row.shipping_address,
      billingAddress: row.billing_address,
      shippingMethod: row.shipping_method,
      trackingNumber: row.tracking_number,
      paymentMethod: row.payment_method,
      notes: row.notes,
      items: row.items || [],
      createdAt: row.created_at,
      confirmedAt: row.confirmed_at,
      packedAt: row.packed_at,
      shippedAt: row.shipped_at,
      deliveredAt: row.delivered_at,
      cancelledAt: row.cancelled_at,
      updatedAt: row.updated_at
    };
  }
}
```

---

## Event Handling

### Event Consumer Pattern

```typescript
// src/core/events/event-consumer.ts

import { EventEmitter } from 'events';

export interface EventHandler<T> {
  handle(event: T): Promise<void>;
}

/**
 * Order Service Event Listeners
 */
export class OrderServiceEventConsumer {
  constructor(
    private eventBus: EventEmitter,
    private orderService: OrderService,
    private logger: Logger
  ) {}

  /**
   * Register all event handlers
   */
  registerHandlers(): void {
    // Listen for payment success
    this.eventBus.on('payment.success', (event) => 
      this.handlePaymentSuccess(event)
    );

    // Listen for payment failure
    this.eventBus.on('payment.failed', (event) => 
      this.handlePaymentFailed(event)
    );

    // Listen for order packed (from warehouse)
    this.eventBus.on('warehouse.order_packed', (event) => 
      this.handleOrderPacked(event)
    );

    // Listen for shipment dispatched
    this.eventBus.on('shipping.shipment_dispatched', (event) => 
      this.handleShipmentDispatched(event)
    );

    // Listen for delivery confirmation
    this.eventBus.on('shipping.delivery_confirmed', (event) => 
      this.handleDeliveryConfirmed(event)
    );
  }

  /**
   * Handle payment success event
   * 
   * Event from: Payment Service
   * Action: Confirm order (PENDING → CONFIRMED)
   */
  private async handlePaymentSuccess(event: any): Promise<void> {
    try {
      this.logger.info('PaymentSuccess event received', { 
        event: event.eventId,
        orderId: event.orderId 
      });

      await this.orderService.confirmOrder(event.orderId);

      this.logger.info('Order confirmed successfully', { 
        orderId: event.orderId 
      });

    } catch (error) {
      this.logger.error('Error confirming order', { 
        orderId: event.orderId, 
        error 
      });
      throw error;
    }
  }

  /**
   * Handle payment failed event
   */
  private async handlePaymentFailed(event: any): Promise<void> {
    try {
      this.logger.info('PaymentFailed event received', { 
        event: event.eventId,
        orderId: event.orderId 
      });

      // Update order status
      await this.orderService.updateOrderStatus(event.orderId, {
        status: 'FAILED',
        notes: `Payment failed: ${event.reason}`
      });

    } catch (error) {
      this.logger.error('Error handling payment failure', { 
        orderId: event.orderId, 
        error 
      });
    }
  }

  /**
   * Handle order packed event (from warehouse)
   */
  private async handleOrderPacked(event: any): Promise<void> {
    try {
      this.logger.info('OrderPacked event received', { 
        event: event.eventId,
        orderId: event.orderId 
      });

      await this.orderService.updateOrderStatus(event.orderId, {
        status: 'PACKED'
      });

    } catch (error) {
      this.logger.error('Error updating order to packed', { 
        orderId: event.orderId, 
        error 
      });
    }
  }

  /**
   * Handle shipment dispatched event
   */
  private async handleShipmentDispatched(event: any): Promise<void> {
    try {
      this.logger.info('ShipmentDispatched event received', { 
        event: event.eventId,
        orderId: event.orderId 
      });

      await this.orderService.updateOrderStatus(event.orderId, {
        status: 'SHIPPED',
        trackingNumber: event.trackingNumber
      });

    } catch (error) {
      this.logger.error('Error updating order to shipped', { 
        orderId: event.orderId, 
        error 
      });
    }
  }

  /**
   * Handle delivery confirmed event
   */
  private async handleDeliveryConfirmed(event: any): Promise<void> {
    try {
      this.logger.info('DeliveryConfirmed event received', { 
        event: event.eventId,
        orderId: event.orderId 
      });

      await this.orderService.updateOrderStatus(event.orderId, {
        status: 'DELIVERED'
      });

    } catch (error) {
      this.logger.error('Error updating order to delivered', { 
        orderId: event.orderId, 
        error 
      });
    }
  }
}
```

---

## Validation

### Zod Schemas

```typescript
// src/modules/order/schemas/order.schema.ts

import { z } from 'zod';

const AddressSchema = z.object({
  street: z.string().min(5).max(255),
  district: z.string().max(100).optional(),
  city: z.string().min(2).max(100),
  state: z.string().max(100).optional(),
  zipCode: z.string().regex(/^\d{4,10}$/, 'Invalid zip code'),
  country: z.string().length(2, 'Use ISO 3166-1 alpha-2')
});

const OrderItemSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  quantity: z.number().int().positive('Quantity must be positive'),
  price: z.number().nonnegative('Price cannot be negative')
});

export const CreateOrderSchema = z.object({
  customerId: z.string().min(5),
  items: z.array(OrderItemSchema).min(1, 'At least 1 item required'),
  shippingAddress: AddressSchema,
  billingAddress: AddressSchema.optional(),
  paymentMethod: z.enum(['CARD', 'BANK_TRANSFER', 'E_WALLET', 'COD']),
  notes: z.string().max(500).optional()
});

export const UpdateOrderStatusSchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED']),
  trackingNumber: z.string().optional(),
  notes: z.string().max(500).optional()
});

export const CancelOrderSchema = z.object({
  reason: z.string().min(1).max(500),
  initiatedBy: z.enum(['CUSTOMER', 'ADMIN', 'SYSTEM']).default('CUSTOMER')
});

export type CreateOrderRequest = z.infer<typeof CreateOrderSchema>;
export type UpdateOrderStatusRequest = z.infer<typeof UpdateOrderStatusSchema>;
export type CancelOrderRequest = z.infer<typeof CancelOrderSchema>;
```

---

## Error Handling

### Custom Exceptions

```typescript
// src/modules/order/errors/index.ts

export class OrderError extends Error {
  constructor(
    public code: string,
    public statusCode: number,
    message: string,
    public details?: any
  ) {
    super(message);
    this.name = 'OrderError';
  }
}

export class OrderNotFoundError extends OrderError {
  constructor(orderId: string) {
    super(
      'ORDER_NOT_FOUND',
      404,
      `Order dengan ID ${orderId} tidak ditemukan`,
      { orderId }
    );
  }
}

export class InsufficientInventoryError extends OrderError {
  constructor(outOfStockItems: any[]) {
    super(
      'INSUFFICIENT_INVENTORY',
      422,
      'Satu atau lebih item tidak memiliki stok cukup',
      { outOfStockItems }
    );
  }
}

export class InvalidStatusTransitionError extends OrderError {
  constructor(currentStatus: string, requestedStatus: string) {
    super(
      'INVALID_STATUS_TRANSITION',
      409,
      `Tidak bisa mengubah status dari ${currentStatus} ke ${requestedStatus}`,
      { currentStatus, requestedStatus }
    );
  }
}

export class CannotCancelOrderError extends OrderError {
  constructor(status: string) {
    super(
      'CANNOT_CANCEL_ORDER',
      400,
      `Order dengan status ${status} tidak bisa dibatalkan`,
      { status }
    );
  }
}
```

---

## Testing Strategy

### Unit Tests

```typescript
// src/modules/order/services/__tests__/order.service.test.ts

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { OrderService } from '../order.service';
import { OrderRepository } from '../../repository/order.repository';
import { EventPublisher } from '@/core/events/event-publisher';

describe('OrderService', () => {
  let orderService: OrderService;
  let orderRepository: Mock;
  let eventPublisher: Mock;

  beforeEach(() => {
    orderRepository = {
      create: vi.fn(),
      findById: vi.fn(),
      update: vi.fn()
    };

    eventPublisher = {
      publish: vi.fn()
    };

    orderService = new OrderService(orderRepository, eventPublisher, logger);
  });

  describe('createOrder', () => {
    it('should create order with valid input', async () => {
      const request = {
        customerId: 'CUST-123',
        items: [{ productId: 'PROD-001', quantity: 1, price: 100000 }],
        shippingAddress: { /* ... */ },
        paymentMethod: 'CARD'
      };

      const mockOrder = { id: 'ORD-001', ...request };
      orderRepository.create.mockResolvedValue(mockOrder);

      const result = await orderService.createOrder(request);

      expect(result).toEqual(mockOrder);
      expect(orderRepository.create).toHaveBeenCalled();
      expect(eventPublisher.publish).toHaveBeenCalledWith('order.created', expect.any(Object));
    });

    it('should throw InsufficientInventoryError when stock unavailable', async () => {
      const request = { /* invalid */ };

      await expect(orderService.createOrder(request)).rejects.toThrow(
        InsufficientInventoryError
      );
    });
  });

  describe('confirmOrder', () => {
    it('should transition order from PENDING to CONFIRMED', async () => {
      const orderId = 'ORD-001';
      const pendingOrder = { id: orderId, status: 'PENDING' };
      const confirmedOrder = { id: orderId, status: 'CONFIRMED' };

      orderRepository.findById.mockResolvedValue(pendingOrder);
      orderRepository.update.mockResolvedValue(confirmedOrder);

      const result = await orderService.confirmOrder(orderId);

      expect(result.status).toBe('CONFIRMED');
      expect(eventPublisher.publish).toHaveBeenCalledWith('order.confirmed', expect.any(Object));
    });

    it('should throw InvalidStatusTransitionError for invalid transition', async () => {
      const orderId = 'ORD-001';
      const shippedOrder = { id: orderId, status: 'SHIPPED' };

      orderRepository.findById.mockResolvedValue(shippedOrder);

      await expect(orderService.confirmOrder(orderId)).rejects.toThrow(
        InvalidStatusTransitionError
      );
    });
  });

  describe('cancelOrder', () => {
    it('should cancel PENDING order without refund', async () => {
      const orderId = 'ORD-001';
      const order = { id: orderId, status: 'PENDING', paymentStatus: 'PENDING' };
      const cancelledOrder = { id: orderId, status: 'CANCELLED' };

      orderRepository.findById.mockResolvedValue(order);
      orderRepository.update.mockResolvedValue(cancelledOrder);

      const result = await orderService.cancelOrder(orderId, 'Changed my mind', 'CUSTOMER');

      expect(result.status).toBe('CANCELLED');
      expect(eventPublisher.publish).toHaveBeenCalledWith('order.cancelled', expect.any(Object));
    });

    it('should request refund when cancelling paid order', async () => {
      const orderId = 'ORD-001';
      const order = { id: orderId, status: 'CONFIRMED', paymentStatus: 'SUCCESS', totalAmount: 100000 };
      const cancelledOrder = { id: orderId, status: 'CANCELLED' };

      orderRepository.findById.mockResolvedValue(order);
      orderRepository.update.mockResolvedValue(cancelledOrder);

      await orderService.cancelOrder(orderId, 'Changed my mind', 'CUSTOMER');

      expect(eventPublisher.publish).toHaveBeenCalledWith(
        'payment.refund_requested',
        expect.objectContaining({ orderId, amount: 100000 })
      );
    });
  });
});
```

### Integration Tests

```typescript
// src/modules/order/__tests__/order.integration.test.ts

describe('Order Service Integration', () => {
  let app: FastifyInstance;
  let database: Database;

  beforeAll(async () => {
    app = await createTestApp();
    database = app.diContainer.get(Database);
    await database.migrate();
  });

  afterEach(async () => {
    await database.clearTables();
  });

  describe('POST /orders', () => {
    it('should create order end-to-end', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/orders',
        payload: {
          customerId: 'CUST-123',
          items: [
            { productId: 'PROD-001', quantity: 2, price: 50000 }
          ],
          shippingAddress: { /* ... */ },
          paymentMethod: 'CARD'
        }
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toMatchObject({
        id: expect.any(String),
        orderNumber: expect.stringMatching(/^ORD-/),
        status: 'PENDING'
      });
    });
  });

  describe('Order Status Transitions', () => {
    it('should follow valid status transitions', async () => {
      // Create order
      let response = await app.inject({
        method: 'POST',
        url: '/orders',
        payload: { /* ... */ }
      });
      const orderId = response.json().id;

      // Confirm order
      response = await app.inject({
        method: 'PATCH',
        url: `/orders/${orderId}/status`,
        payload: { status: 'CONFIRMED' }
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().status).toBe('CONFIRMED');

      // Pack order
      response = await app.inject({
        method: 'PATCH',
        url: `/orders/${orderId}/status`,
        payload: { status: 'PACKED' }
      });
      expect(response.statusCode).toBe(200);
    });
  });
});
```

---

## Deployment

### Environment Variables

```bash
# .env.example

# Service
SERVICE_NAME=order-service
SERVICE_PORT=3001
NODE_ENV=production

# Database
DB_HOST=postgres
DB_PORT=5432
DB_NAME=order_service
DB_USER=postgres
DB_PASSWORD=secure_password
DB_POOL_MIN=2
DB_POOL_MAX=20

# Message Broker (RabbitMQ/Kafka)
RABBITMQ_URL=amqp://rabbitmq:5672
KAFKA_BROKERS=kafka:9092

# Logging
LOG_LEVEL=info

# Service Registry
CONSUL_HOST=consul
CONSUL_PORT=8500
```

### Docker Deployment

```dockerfile
# Dockerfile

FROM node:20-alpine AS builder

WORKDIR /app

# Install dependencies
COPY package*.json pnpm-lock.yaml ./
RUN npm install -g pnpm && pnpm install --frozen-lockfile

# Copy source
COPY . .

# Build
RUN pnpm run build

# Runtime stage
FROM node:20-alpine

WORKDIR /app

RUN npm install -g pnpm

# Copy built application
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY package.json pnpm-lock.yaml ./

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3001/health', (r) => {if (r.statusCode !== 200) throw new Error(r.statusCode)})"

EXPOSE 3001

CMD ["node", "dist/main.js"]
```

---

**Document Version**: 1.0
**Last Updated**: March 2024
