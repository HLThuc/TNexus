# Stage 1: build
FROM node:22-alpine AS builder
RUN apk add --no-cache yarn
WORKDIR /app
COPY package*.json ./
RUN yarn install --frozen-lockfile
COPY . .
RUN yarn build

# Stage 2: dev
FROM node:22-alpine AS dev
RUN apk add --no-cache yarn
WORKDIR /app
COPY package*.json ./
RUN yarn install
COPY . .
CMD ["yarn", "start:dev"]

# Stage 3: prod
FROM node:22-alpine AS prod
RUN apk add --no-cache yarn
WORKDIR /app
COPY package*.json ./
RUN yarn install --frozen-lockfile --production
COPY --from=builder /app/dist ./dist
CMD ["node", "dist/main"]
