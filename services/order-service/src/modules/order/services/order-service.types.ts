export interface CreateOrderCommand {
  // Define the properties required to create an order
  customerId: string;
  items: Array<{
    productId: string;
    quantity: number;
    price: number;
  }>;
  shippingAddress: {
    street: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  totalAmount: number;
  currency: string;
  paymentMethod: string;
}

export interface CreateOrderResult {
  orderId: string;
  status: string;
  paymentStatus: string;
  shippingStatus: string;
  createdAt: Date;
}