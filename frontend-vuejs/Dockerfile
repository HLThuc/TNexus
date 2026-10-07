FROM node:22-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN yarn install

# Copy source code
COPY . .

# Build for production (this creates dist folder)
RUN yarn build

# Serve the built application using Vite's preview command
EXPOSE 8080
