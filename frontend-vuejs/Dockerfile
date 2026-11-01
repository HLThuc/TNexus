FROM node:22-alpine AS base
WORKDIR /app
COPY package*.json ./
RUN yarn install
COPY . .

FROM base AS dev
EXPOSE 8080

# build dist
FROM base AS build
RUN yarn build

FROM nginx:alpine AS prod
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80