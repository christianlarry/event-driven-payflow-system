import fastify from 'fastify';
import { envConfig } from './config/env-config';
import fastifyCors from '@fastify/cors';
import fastifyHelmet from '@fastify/helmet';
import fastifyCompress from '@fastify/compress';
import fastifyCookie from '@fastify/cookie'
import { globalErrorHandler } from './core/http/global-error.handler';
import healthRoute from './modules/health/health.route';
import { prismaService } from './core/infrastructure/persistence/prisma/prisma.service';
import { gracefulShutdownPlugin } from './core/plugins/graceful-shutdown.plugin';
import { orderRoute } from './modules/order/order.route';

async function bootstrap() {
  const app = fastify({
    logger: true
  });

  // Initialize Prisma and connect to the database
  await prismaService.init();

  // ----- Register Plugins -----
  // Register the graceful shutdown plugin to ensure proper cleanup on shutdown
  app.register(gracefulShutdownPlugin, { cb: gracefulShutdownCallback })
  // CORS configuration - adjust the origin as needed for production
  app.register(fastifyCors, {
    origin: envConfig.CORS_ORIGIN, // Adjust as needed for production
  })
  // Helmet for security headers - adjust the configuration as needed for production
  app.register(fastifyHelmet, {
    contentSecurityPolicy: false // Disable CSP for development; adjust for production as needed
  })
  // Compression for response payloads
  app.register(fastifyCompress, {
    global: true, // Enable compression for all routes
  })
  // Cookie handling with a secret for signed cookies
  app.register(fastifyCookie, {
    secret: envConfig.COOKIE_SECRET, // for cookies signature, required for cookies "signed" option
  })

  // ----- Register Module Routes -----
  // Health check module
  app.register(healthRoute, { prefix: '/api/v1' });
  app.register(orderRoute, { prefix: '/api/v1' });

  // ----- Error Handler -----
  app.setErrorHandler(globalErrorHandler);

  // Start the server
  const PORT = envConfig.APP_PORT;
  app.listen({
    port: PORT,
    host: '0.0.0.0'
  }, (err, address) => {
    if (err) {
      app.log.error(err);
      process.exit(1);
    }
    app.log.info(`Server is running at ${address}`);
  });
}

bootstrap();

const gracefulShutdownCallback = async () => {
  await prismaService.disconnect();
}