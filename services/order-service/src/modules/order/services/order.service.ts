import { OrderRepository, orderRepository } from "../repository/order.repository";
import { CreateOrderCommand, CreateOrderResult } from "./order-service.types";

export class OrderService {
  constructor(
    private readonly orderRepository: OrderRepository
  ) { }

  async createOrder(createOrderCommand: CreateOrderCommand): Promise<CreateOrderResult> {
    // Create a new order using the repository
    const newOrder = await this.orderRepository.create({
      items: createOrderCommand.items.map(item => ({
        productId: item.productId,
        quantity: item.quantity,
        price: item.price,
      })),
      currency: createOrderCommand.currency,
      customerId: createOrderCommand.customerId,
      totalAmount: createOrderCommand.totalAmount,
      paymentMethod: createOrderCommand.paymentMethod,
      shippingAddress: createOrderCommand.shippingAddress,
    });

    return {
      orderId: newOrder.id,
      status: newOrder.status,
      paymentStatus: newOrder.paymentStatus,
      shippingStatus: newOrder.shippingStatus,
      createdAt: newOrder.createdAt,
    };
  }
}

export const orderService = new OrderService(orderRepository);