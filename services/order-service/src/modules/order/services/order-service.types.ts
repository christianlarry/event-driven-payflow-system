export interface CreateOrderCommand {
  // Define the properties required to create an order
  productId: string;
  quantity: number;
  userId: string;
}