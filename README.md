# TNexus Project

## Init source

- init BE source: `nest new my-nest-app`
- init FE source: `npx create-vue@latest frontend-vuejs` then `cd frontend-vuejs` and `yarn install`

## Backend nestjs

- create migration file: `yarn migration:generate`
- run migration: `yarn migration:run`
- revert: `migration:revert`

## TODO

- verify email domain
- check redis search performance
- validate datatype runtime
- setup ssl for mqtt
- getex in cache logic
- limit access mqtt RestApis
