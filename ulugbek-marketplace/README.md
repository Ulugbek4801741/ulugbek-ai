# ULUGBEK ONLAYN MAGAZIN

Standalone marketplace web app for the ULUGBEK AI ecosystem.

## Run

The parent repository provides the `pg` dependency. From repository root:

```sh
npm install
DATABASE_URL='postgresql://...' node ulugbek-marketplace/server.js
```

## Render

Create a separate Node web service from this repository and branch, with build command `npm install`, start command `node ulugbek-marketplace/server.js`, region Frankfurt, and a PostgreSQL `DATABASE_URL` secret. The app creates its own `market_users`, `market_products`, `market_orders`, and `market_sessions` tables on startup.

## Security / scope

Passwords use scrypt; session tokens are random and stored hashed; cookies are HttpOnly, Secure, SameSite=Lax. Roles are seller and buyer. Do not enable live payments until a payment provider and verified merchant account are configured.