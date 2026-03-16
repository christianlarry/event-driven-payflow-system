# 🚀 PayFlow: Distributed Event-Driven Order & Payment System

![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=node.js&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-FF6600?style=for-the-badge&logo=rabbitmq&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2CA5E0?style=for-the-badge&logo=docker&logoColor=white)

**PayFlow** is a production-grade, distributed microservices architecture designed to handle high-throughput order processing and reliable payment execution. Built with **Event-Driven Architecture (EDA)** principles, it demonstrates how to solve complex distributed system challenges such as data consistency, service decoupling, and fault tolerance.

> **Note to Reviewers (HR/Engineering Managers):** This repository serves as a technical showcase of advanced backend engineering patterns. It focuses heavily on handling distributed data management (Database-per-service), asynchronous communication (Choreography via RabbitMQ), idempotency, and resiliency (Dead-Letter Queues, Retries).

---

## 🏗 High-Level Architecture

PayFlow moves away from traditional synchronous REST API calls between internal services. Instead, it utilizes an asynchronous **Event Choreography** pattern. Services react to domain events broadcasted over a Message Broker (RabbitMQ), ensuring high availability and loose coupling.

### The Flow at a Glance:
1. **API Gateway** receives a checkout request.
2. **Order Service** creates a `PENDING` order and emits an `OrderCreated` event.
3. **Inventory Service** listens, reserves stock, and emits `InventoryReserved`.
4. **Payment Service** listens, processes the transaction via a mock gateway, and emits `PaymentCompleted`.
5. **Order Service** listens to the completion, updating the order to `COMPLETED`.
6. **Notification Service** listens to all status changes to inform the user.

*For a deep dive into the architecture, messaging patterns, and resiliency strategies, read the [System Design Document](./docs/SYSTEM_DESIGN.md).*

---

## 📂 Documentation Directory

To understand the system thoroughly, please review the following technical documents:

1. 📐 **[System Design & Architecture](./docs/SYSTEM_DESIGN.md)** - Core architectural decisions, patterns used, and resiliency strategies.
2. 🔌 **[API Specification](./docs/API_SPECIFICATION.md)** - RESTful contracts for external clients.
3. 📨 **[Event Schema Registry](./docs/EVENT_SCHEMA.md)** - Definitions of the asynchronous contracts (JSON schemas) passing through RabbitMQ.
4. 🗄️ **[Database Schemas](./docs/DATABASE_SCHEMA.md)** - Independent database designs for each microservice.
5. ⚠️ **[Error Codes & Handling](./docs/ERROR_CODES.md)** - Standardized API error responses.
6. 🤝 **[Contributing Guidelines](./docs/CONTRIBUTING.md)** - Coding standards and PR processes.
7. 🔄 **[Order to Payment Flow](./docs/ORDER_TO_PAYMENT_FLOW.md)** - End-to-end user flow and async processing path from checkout to payment result.

---

## 🛠 Tech Stack & Patterns

- **Core Runtime**: Node.js with TypeScript for strict type safety.
- **Microservices Framework**: Express.js (or Fastify) tailored for minimal overhead.
- **Databases**: PostgreSQL (Relational consistency) using Prisma ORM.
- **Message Broker**: RabbitMQ (Topic Exchanges for flexible event routing).
- **Caching & Locking**: Redis (Used primarily for distributed locks and idempotency keys).
- **Containerization**: Docker & Docker Compose for seamless local orchestration.

**Key Distributed Systems Patterns Implemented:**
- **Database-per-Service**: Ensuring true loose coupling.
- **Event-Driven Choreography**: Decentralized workflow management.
- **Idempotency**: Preventing duplicate processing of the same event (e.g., double-charging).
- **Transactional Outbox Pattern (Planned)**: Ensuring reliable event publishing alongside local database commits.

---

## 🚀 Quick Start (Local Development)

### Prerequisites
- [Docker](https://docs.docker.com/get-docker/) and Docker Compose v2+
- Node.js v20+ (if running outside containers)

### Running the System
1. **Clone the repository:**
   ```bash
   git clone https://github.com/yourusername/payflow-system.git
   cd payflow-system
   ```

2. **Start the Infrastructure (Databases, Broker, Redis):**
   ```bash
   docker-compose up -d postgres rabbitmq redis
   ```

3. **Start the Microservices:**
   ```bash
   # In a real scenario, we'd have a build step or rely entirely on docker-compose for the services too.
   docker-compose up --build
   ```

4. **Verify Deployment:**
   - API Gateway: `http://localhost:3000`
   - RabbitMQ Management Interface: `http://localhost:15672` (guest/guest)

---

## 🛣 Roadmap & Future Enhancements
- [ ] **Saga Pattern Orchestrator**: Transitioning from Choreography to Orchestration for complex rollback scenarios.
- [ ] **Distributed Tracing**: Implementing OpenTelemetry to trace requests across the event bus.
- [ ] **Infrastructure as Code (IaC)**: Terraform scripts for AWS/GCP deployment.
- [ ] **Load Testing**: Artillery or K6 scripts to prove throughput capabilities.
