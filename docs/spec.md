# T Nexus Server

## Backend API Server

- use Nodejs environment, framework nestjs
- export API to Swagger

## Frontend

- use Nodejs enviroment (of course), framework vuejs

## Database

- use Postgres

## Redis

## Enviroment config file

- use an .env file, copy from .env.example base file, use for docker-compose.yaml
- set env config variable example: backend API port, frontend port, db port, db username, db password, redis port, redis password,...
- volumes map for each folder: backend-nestjs, frontend-vuejs, postgres, redis

## docker

- use env variable from docker-compose.yaml
- build from a DockerFile (exp backend API server DockerFile will be in backend/ folder, redis DockerFile will be in redis folder)
