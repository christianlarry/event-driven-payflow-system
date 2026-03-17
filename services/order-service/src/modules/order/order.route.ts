import { FastifyInstance } from "fastify/types/instance";
import { createOrderHandler } from "./handlers/create-order.handler";
import { createOrderSchema } from "./schemas/create-order.schema";

export const orderRoute = (app: FastifyInstance) => {
  app.route({
    method: "POST",
    url: "/orders",
    schema: createOrderSchema,
    handler: createOrderHandler,
  })
}