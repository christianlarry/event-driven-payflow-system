import { Order, OrderItem } from "@/core/infrastructure/persistence/prisma/generated/client";
import { OrderWhereInput } from "@/core/infrastructure/persistence/prisma/generated/models";
import { prismaService, PrismaService } from "@/core/infrastructure/persistence/prisma/prisma.service";
import { ShippingAddress } from "./interfaces/order.types";

// ===== Type Definitions =====

export interface CreateOrderInput {
  customerId: string;
  items: Array<{
    productId: string;
    quantity: number;
    price: number;
  }>;
  totalAmount: number;
  currency: string;
  shippingAddress: Record<string, any>;
  paymentMethod: string;
}

export interface UpdateOrderInput {
  status?: string;
  shippingStatus?: string;
  paymentStatus?: string;
  shippingAddress?: Record<string, any>;
}

export interface OrderFilters {
  customerId?: string;
  status?: string;
  paymentStatus?: string;
  startDate?: Date;
  endDate?: Date;
}

export interface PaginationParams {
  limit: number;
  offset: number;
}

export interface PaginatedResult<T> {
  data: T[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
}

// ===== Repository Class =====

export class OrderRepository {
  constructor(private readonly prismaService: PrismaService) { }

  // ===== QUERIES (Read Operations) =====

  /**
   * Find order by ID with all related items
   */
  async findById(id: string): Promise<(Order & { orderItems: OrderItem[] }) | null> {
    return this.prismaService.order.findUnique({
      where: { id },
      include: {
        orderItems: true,
      },
    });
  }

  /**
   * Find order by customer ID with pagination and filtering
   */
  async findByCustomerId(
    customerId: string,
    filters?: Partial<OrderFilters>,
    pagination?: PaginationParams
  ): Promise<PaginatedResult<Order & { orderItems: OrderItem[] }>> {
    const limit = pagination?.limit ?? 20;
    const offset = pagination?.offset ?? 0;

    // Build where conditions
    const where: OrderWhereInput = {
      customerId,
    };

    if (filters?.status) {
      where.status = filters.status;
    }
    if (filters?.paymentStatus) {
      where.paymentStatus = filters.paymentStatus;
    }
    if (filters?.startDate) {
      where.createdAt = { gte: filters.startDate };
    }
    if (filters?.endDate) {
      where.createdAt = { lte: filters.endDate };
    }

    // Get total count
    const total = await this.prismaService.order.count({ where });

    // Get paginated data
    const data = await this.prismaService.order.findMany({
      where,
      include: {
        orderItems: true,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: limit,
      skip: offset,
    });

    return {
      data,
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + limit < total,
      },
    };
  }

  /**
   * Find all orders with filters and pagination
   */
  async findAll(
    filters?: OrderFilters,
    pagination?: PaginationParams
  ): Promise<PaginatedResult<Order & { orderItems: OrderItem[] }>> {
    const limit = pagination?.limit ?? 20;
    const offset = pagination?.offset ?? 0;

    // Build where conditions
    const where: OrderWhereInput = {};

    if (filters?.customerId) {
      where.customerId = filters.customerId;
    }
    if (filters?.status) {
      where.status = filters.status;
    }
    if (filters?.paymentStatus) {
      where.paymentStatus = filters.paymentStatus;
    }
    if (filters?.startDate) {
      where.createdAt = { gte: filters.startDate };
    }
    if (filters?.endDate) {
      where.createdAt = { lte: filters.endDate };
    }

    // Get total count
    const total = await this.prismaService.order.count({ where });

    // Get paginated data
    const data = await this.prismaService.order.findMany({
      where,
      include: {
        orderItems: true,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: limit,
      skip: offset,
    });

    return {
      data,
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + limit < total,
      },
    };
  }

  /**
   * Find orders by status
   */
  async findByStatus(
    status: string,
    pagination?: PaginationParams
  ): Promise<PaginatedResult<Order & { orderItems: OrderItem[] }>> {
    return this.findAll({ status }, pagination);
  }

  /**
   * Check if order exists
   */
  async exists(id: string): Promise<boolean> {
    const order = await this.prismaService.order.findUnique({
      where: { id },
      select: { id: true },
    });
    return !!order;
  }

  /**
   * Get order count by status
   */
  async countByStatus(status: string): Promise<number> {
    return this.prismaService.order.count({
      where: { status },
    });
  }

  /**
   * Get customer order statistics
   */
  async getCustomerStats(customerId: string): Promise<{
    total: number;
    pending: number;
    confirmed: number;
    shipped: number;
    delivered: number;
    cancelled: number;
  }> {
    const [total, pending, confirmed, shipped, delivered, cancelled] =
      await Promise.all([
        this.prismaService.order.count({ where: { customerId } }),
        this.prismaService.order.count({
          where: { customerId, status: "PENDING" },
        }),
        this.prismaService.order.count({
          where: { customerId, status: "CONFIRMED" },
        }),
        this.prismaService.order.count({
          where: { customerId, status: "SHIPPED" },
        }),
        this.prismaService.order.count({
          where: { customerId, status: "DELIVERED" },
        }),
        this.prismaService.order.count({
          where: { customerId, status: "CANCELLED" },
        }),
      ]);

    return { total, pending, confirmed, shipped, delivered, cancelled };
  }

  // ===== COMMANDS (Write Operations) =====

  /**
   * Create new order with items
   */
  async create(input: CreateOrderInput): Promise<Order & { orderItems: OrderItem[] }> {
    return this.prismaService.order.create({
      data: {
        customerId: input.customerId,
        totalAmount: input.totalAmount,
        currency: input.currency,
        shippingAddress: input.shippingAddress,
        paymentMethod: input.paymentMethod,
        status: "PENDING",
        paymentStatus: "PENDING",
        shippingStatus: "PENDING",
        orderItems: {
          create: input.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            price: item.price,
            currency: input.currency,
          })),
        },
      },
      include: {
        orderItems: true,
      },
    });
  }

  /**
   * Update order status
   */
  async updateStatus(id: string, status: string): Promise<Order & { orderItems: OrderItem[] }> {
    return this.prismaService.order.update({
      where: { id },
      data: {
        status,
        updatedAt: new Date(),
      },
      include: {
        orderItems: true,
      },
    });
  }

  /**
   * Update payment status
   */
  async updatePaymentStatus(
    id: string,
    paymentStatus: string
  ): Promise<Order & { orderItems: OrderItem[] }> {
    return this.prismaService.order.update({
      where: { id },
      data: {
        paymentStatus,
        updatedAt: new Date(),
      },
      include: {
        orderItems: true,
      },
    });
  }

  /**
   * Update shipping status
   */
  async updateShippingStatus(
    id: string,
    shippingStatus: string
  ): Promise<Order & { orderItems: OrderItem[] }> {
    return this.prismaService.order.update({
      where: { id },
      data: {
        shippingStatus,
        updatedAt: new Date(),
      },
      include: {
        orderItems: true,
      },
    });
  }

  /**
   * Update order (multiple fields)
   */
  async update(id: string, input: UpdateOrderInput): Promise<Order & { orderItems: OrderItem[] }> {
    return this.prismaService.order.update({
      where: { id },
      data: {
        ...(input.status && { status: input.status }),
        ...(input.paymentStatus && { paymentStatus: input.paymentStatus }),
        ...(input.shippingStatus && { shippingStatus: input.shippingStatus }),
        ...(input.shippingAddress && { shippingAddress: input.shippingAddress }),
        updatedAt: new Date(),
      },
      include: {
        orderItems: true,
      },
    });
  }

  /**
   * Cancel order
   */
  async cancel(id: string): Promise<Order & { orderItems: OrderItem[] }> {
    return this.prismaService.order.update({
      where: { id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        updatedAt: new Date(),
      },
      include: {
        orderItems: true,
      },
    });
  }

  /**
   * Delete order (hard delete - use with caution)
   */
  async delete(id: string): Promise<void> {
    await this.prismaService.order.delete({
      where: { id },
    });
  }

  /**
   * Bulk update order status
   */
  async bulkUpdateStatus(
    orderIds: string[],
    status: string
  ): Promise<{ count: number }> {
    const result = await this.prismaService.order.updateMany({
      where: {
        id: { in: orderIds },
      },
      data: {
        status,
        updatedAt: new Date(),
      },
    });

    return { count: result.count };
  }

  /**
   * Bulk update payment status
   */
  async bulkUpdatePaymentStatus(
    orderIds: string[],
    paymentStatus: string
  ): Promise<{ count: number }> {
    const result = await this.prismaService.order.updateMany({
      where: {
        id: { in: orderIds },
      },
      data: {
        paymentStatus,
        updatedAt: new Date(),
      },
    });

    return { count: result.count };
  }

  // ===== Transaction Operations =====

  /**
   * Create order and emit event in transaction
   */
  async createWithTransaction(
    input: CreateOrderInput,
    onSuccess?: (order: Order & { orderItems: OrderItem[] }) => Promise<void>
  ): Promise<Order & { orderItems: OrderItem[] }> {
    return this.prismaService.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          customerId: input.customerId,
          totalAmount: input.totalAmount,
          currency: input.currency,
          shippingAddress: input.shippingAddress,
          paymentMethod: input.paymentMethod,
          status: "PENDING",
          paymentStatus: "PENDING",
          shippingStatus: "PENDING",
          orderItems: {
            create: input.items.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
              price: item.price,
              currency: input.currency,
            })),
          },
        },
        include: {
          orderItems: true,
        },
      });

      // Execute callback if provided
      if (onSuccess) {
        await onSuccess(order);
      }

      return order;
    });
  }

  /**
   * Update order status in transaction
   */
  async updateStatusWithTransaction(
    id: string,
    status: string,
    onSuccess?: (order: Order & { orderItems: OrderItem[] }) => Promise<void>
  ): Promise<Order & { orderItems: OrderItem[] }> {
    return this.prismaService.$transaction(async (tx) => {
      const order = await tx.order.update({
        where: { id },
        data: {
          status,
          updatedAt: new Date(),
        },
        include: {
          orderItems: true,
        },
      });

      // Execute callback if provided
      if (onSuccess) {
        await onSuccess(order);
      }

      return order;
    });
  }
}

export const orderRepository = new OrderRepository(prismaService);