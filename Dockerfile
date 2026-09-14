# Multi-stage Dockerfile for ShopSphere Microservices Monorepo

# Stage 1: Build stage
FROM node:20-alpine AS builder

WORKDIR /usr/src/app

# Install build dependencies
RUN apk add --no-cache python3 make g++

# Copy package configurations
COPY package*.json ./
COPY packages/contracts/package*.json ./packages/contracts/
COPY packages/telemetry/package*.json ./packages/telemetry/
COPY apps/api-gateway/package*.json ./apps/api-gateway/
COPY apps/catalog-service/package*.json ./apps/catalog-service/
COPY apps/inventory-service/package*.json ./apps/inventory-service/
COPY apps/core-api/package*.json ./apps/core-api/

# Install dependencies cleanly
RUN npm ci

# Copy application source files
COPY . .

# Build contracts & telemetry shared packages
RUN npm run build --workspace @shopsphere/contracts
RUN npm run build --workspace @shopsphere/telemetry

# Ensure proto files are preserved in dist
RUN mkdir -p packages/contracts/dist/protos && cp -r packages/contracts/src/protos/* packages/contracts/dist/protos/

# Build all applications
RUN npm run build:gateway
RUN npm run build:catalog
RUN npm run build:inventory
RUN npm run build:core

# Stage 2: Runtime stage
FROM node:20-alpine AS runner

WORKDIR /usr/src/app

ARG SERVICE=api-gateway
ENV SERVICE_NAME=${SERVICE}
ENV NODE_ENV=production

# Copy node_modules, shared packages, and compiled dist
COPY --from=builder /usr/src/app/package*.json ./
COPY --from=builder /usr/src/app/node_modules ./node_modules
COPY --from=builder /usr/src/app/packages ./packages
COPY --from=builder /usr/src/app/apps/${SERVICE}/dist ./apps/${SERVICE}/dist
COPY --from=builder /usr/src/app/apps/${SERVICE}/package*.json ./apps/${SERVICE}/

# Ports:
# API Gateway: 4000
# Core API: 3000
# Catalog Service: 3001 (HTTP/Metrics), 50051 (gRPC)
# Inventory Service: 3002 (HTTP/Metrics), 50052 (gRPC)
EXPOSE 3000 3001 3002 4000 50051 50052

CMD ["sh", "-c", "node apps/${SERVICE_NAME}/dist/main.js"]
