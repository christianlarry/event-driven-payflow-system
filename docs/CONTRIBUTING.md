# 🤝 Contributing Guidelines

Thank you for your interest in contributing to PayFlow. This document outlines the standards we follow to maintain a high-quality codebase.

## 1. Branch Naming Convention

We use a prefix-based branching model. Ensure your branch name clearly describes the intent.

- `feat/add-stripe-integration` (New features)
- `fix/checkout-race-condition` (Bug fixes)
- `chore/update-dependencies` (Maintenance tasks)
- `docs/update-api-spec` (Documentation only)
- `refactor/payment-gateway-interface` (Code restructuring)

## 2. Commit Message Standard (Conventional Commits)

This repository follows the [Conventional Commits](https://www.conventionalcommits.org/) specification. This allows for automated changelog generation and semantic versioning.

**Format:**
```text
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

**Examples:**
- `feat(payment): integrate stripe mock gateway`
- `fix(inventory): prevent negative stock on concurrent checkouts`
- `docs(readme): add docker startup instructions`

## 3. Pull Request Process

1. **Branch off from `main`**.
2. Write clean, modular, and typed (TypeScript) code.
3. **Write Unit/Integration Tests**: If you are adding a feature, it must be covered by tests (Jest). If fixing a bug, add a test that reproduces the bug before applying the fix.
4. **Pass CI/CD**: Ensure all GitHub Actions (linting, testing) pass before requesting a review.
5. Create a descriptive PR outlining the "Why" and "What" of your changes.

## 4. Local Testing Standards

Before committing, run the following locally in the affected microservice directory:

```bash
# Run the linter
npm run lint

# Run unit tests
npm run test:unit

# If modifying database schemas, generate and test migrations locally
npm run prisma:generate
npm run prisma:migrate dev
```

## 5. Architectural Principles to Uphold
- **Never Break the Contract**: Do not alter the structure of an existing Event Payload in `EVENT_SCHEMA.md`. If a change is needed, version the event (e.g., `v2`).
- **Idempotency is Mandatory**: Any new consumer of an event MUST implement idempotency checks using Redis.
- **Fail Gracefully**: Catch errors and throw standard API exceptions. Never allow a microservice to crash due to an unhandled promise rejection.
