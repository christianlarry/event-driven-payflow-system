import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/client";
import { envConfig } from "@/config/env-config";
import { logger } from "@/config/logger";

export class PrismaService extends PrismaClient {
  constructor() {

    const connectionString = `postgresql://${envConfig.DB_USERNAME}:${envConfig.DB_PASSWORD}@${envConfig.DB_HOST}:${envConfig.DB_PORT}/${envConfig.DB_NAME}`;

    const adapter = new PrismaPg({ connectionString })

    super({ adapter });
  }

  async init() {
    try {
      await this.$connect();
      logger.info('[Prisma] Successfully connected to the database');
    } catch (err) {
      logger.error('[Prisma] Failed to connect to the database:', err);
    }
  }

  async disconnect() {
    try {
      await this.$disconnect();
      logger.info('[Prisma] Successfully disconnected from the database');
    } catch (err) {
      logger.error('[Prisma] Failed to disconnect from the database:', err);
    }
  }
}

export const prismaService = new PrismaService();