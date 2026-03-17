import { sendErrorReply } from "@/core/http/error-response-builder";
import { FastifyError, FastifyReply, FastifyRequest } from "fastify";

export const globalErrorHandler = (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {

  // Validation Error
  if (error.validation) {
    const formattedErrors = error.validation.map(err => {
      return {
        field: err.instancePath.replace('/', '') || err.params.missingProperty,
        message: err.message
      }
    });

    const formattedErrorMessage = formattedErrors.map(err => `${err.field}: ${err.message}`).join(', ');

    return sendErrorReply(reply, {
      message: formattedErrorMessage,
      code: 'VALIDATION_ERROR',
      status: 400,
      path: request.url
    })
  }

  if (error instanceof Error) {
    return sendErrorReply(reply, {
      status: 500,
      message: 'Something went wrong on the server.',
      code: 'INTERNAL_SERVER_ERROR',
      path: request.url
    });
  }

  sendErrorReply(reply, {
    status: 500,
    message: 'Something went wrong on the server.',
    code: 'INTERNAL_SERVER_ERROR',
    path: request.url
  });
};