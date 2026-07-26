FROM node:22-alpine

RUN apk add --no-cache yarn

WORKDIR /app

# Copy package files và cài dependencies
COPY package*.json ./
RUN yarn install

# Copy source code
COPY . .

EXPOSE 3000

# Chạy dev mode
CMD ["yarn", "start:dev"]