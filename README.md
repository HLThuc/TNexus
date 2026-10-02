# IoT Web

## Init source

- init BE source: `nest new my-nest-app`
- init FE source: `npx create-vue@latest frontend-vuejs` then `cd frontend-vuejs` and `yarn install`

## Backend nestjs

- create migration file: `yarn migration:generate`
- run migration: `yarn migration:run`
- revert: `migration:revert`

## TODO

- handle retry when telemetry flush failed
- verify email domain
- force change super admin password after init server
- rate limit API request per second
- rate limit API request by using token
- implement refresh token for RESTful API and ws
- limit devices number of a normal user role
- soft delelte for users, devices, attributes. prevent race update
- delete all cached data when flush/save telemetry failed
