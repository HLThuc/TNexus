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
- hanele telemetry data in redis queue when crash server, power outage, ...
- handle telemetry data in queue when delete telemtry data
- verify email domain
- limit mail by using queue
- force change super admin password after init server
- rate limit API request per second
- rate limit API request by using token
- implement refresh token for RESTful API and ws
- replenish rpc oneway, twoway and persistant option in rpc API
- limit 'max limit' in pagination
- implement attributes cache: cache data on get, delete cached data on update
