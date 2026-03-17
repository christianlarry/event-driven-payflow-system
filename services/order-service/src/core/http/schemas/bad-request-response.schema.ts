export const badRequestResponseSchema = {
  type: "object",
  required: ["statusCode", "error", "message", "path", "timestamp"],
  properties: {
    statusCode: { type: "number" },
    error: { type: "string" },
    message: { type: "string" },
    path: { type: "string" },
    timestamp: { type: "string", format: "date-time" }
  }
}