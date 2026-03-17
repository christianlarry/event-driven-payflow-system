import { badRequestResponseSchema } from "@/core/http/schemas/bad-request-response.schema";
import { FastifySchema } from "fastify";

export const createOrderSchema: FastifySchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: [
      "customerId",
      "items",
      "shippingAddress",
      "totalAmount",
      "currency",
      "paymentMethod"
    ],
    properties: {
      customerId: {
        type: "string",
        minLength: 1,
        maxLength: 100
      },
      items: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["productId", "quantity", "price"],
          properties: {
            productId: {
              type: "string",
              minLength: 1,
              maxLength: 100
            },
            quantity: {
              type: "integer",
              minimum: 1
            },
            price: {
              type: "number",
              minimum: 0
            }
          }
        }
      },
      shippingAddress: {
        type: "object",
        additionalProperties: false,
        required: ["street", "city", "state", "postalCode", "country"],
        properties: {
          street: {
            type: "string",
            minLength: 1
          },
          city: {
            type: "string",
            minLength: 1
          },
          state: {
            type: "string",
            minLength: 1
          },
          postalCode: {
            type: "string",
            minLength: 1,
            maxLength: 20
          },
          country: {
            type: "string",
            minLength: 2,
            maxLength: 3
          }
        }
      },
      totalAmount: {
        type: "number",
        exclusiveMinimum: 0
      },
      currency: {
        type: "string",
        pattern: "^[A-Z]{3}$"
      },
      paymentMethod: {
        type: "string",
        minLength: 1,
        maxLength: 50
      }
    }
  },
  response: {
    201: {
      type: "object",
      additionalProperties: false,
      required: ["orderId", "status", "paymentStatus", "shippingStatus", "createdAt"],
      properties: {
        orderId: { type: "string", format: "uuid" },
        status: { type: "string" },
        paymentStatus: { type: "string" },
        shippingStatus: { type: "string" },
        createdAt: { type: "string", format: "date-time" }
      }
    },
    400: badRequestResponseSchema
  }
};