# codewit.us

Website for learning how to code from unique perspectives

## Getting Started

Use the Node.js version in [`.node-version`](.node-version). From `codewit/`,
run `npm ci` and use the workspace-pinned Nx CLI (for example, `npx nx show projects`).

### Environment Variables

Navigate to `codewit.us/codewit/` and create a .env file with the following content (replace with your real values):

```env
# Frontend
YT_KEY='YOUR YOUTUBE API KEY'
YT_CHANNEL_ID='YOUR CHANNEL ID'

# Backend
GOOGLE_REDIRECT_URL="GOOGLE AUTH REDIRECT URL"
GOOGLE_CLIENT_ID="YOUR CLIENT ID"
GOOGLE_CLIENT_SECRET="YOUR SECRET"
COOKIE_KEY="ANY ALPHANUMERICAL STRING"

# Database
DB_HOST=DB_HOST
DB_USER=DB_USER
DB_PASSWORD=DB_PASS
DB_NAME=DB_NAME
DB_PORT=PORT_NUM
```

### Running The Application

Run these commands from the [`codewit` directory](codewit/):

- Running front end: `npm run frontend-dev`

- Running back end: `npm run backend-dev`

- Running client unit tests: `npm run test:client:unit`. This disables Node's
  Web Storage only for the client tests so jsdom provides `localStorage`.

- Running both frontend and backend using **docker-compose** with watching for file changes enabled: `docker-compose up -d && docker compose watch`.

  - This will start the frontend, backend and the db in separate containers and watch for file changes in the `codewit` directory.

  - To stop the containers, run `docker-compose down`, as doing `Ctrl+C` will not stop the containers. it will stop the watcher but the containers will still be running.

  - To view logs from each container use `docker logs -f <container-name>`.

## Admin Seeding

### Teacher role migration

Run `npm run migrate` from `codewit/` before deploying the Teacher-role
application. The migration grants Teacher to existing course instructors.
Backing up the database before deployment is recommended: rolling back the
migration removes all explicit Teacher grants, and reapplying it restores only
users who are then assigned as instructors. Removing a Teacher role also
removes that user's instructor assignments; restoring those assignments
requires a backup or manual reassignment.

The `codewit.us/codewit/api/src/scripts/seed-admins.ts` file is used to seed the database with admin users. This can be done in two ways: manually using the `npm` command or with the provided `seed.sh` script, which not only handles environment variables but also provides options for both admin and data seeding.

### Method 1: Manual Seeding with `npm` Command

To manually seed admin users, ensure the required environment variables are set in a `.env` file or exported in your terminal. Here are the necessary variables:

```env
DB_HOST=localhost
DB_USER=codewitus_user
DB_PASSWORD=12345
DB_NAME=codewitus_db
DB_PORT=5432
```

Once the environment variables are set, you can run the `npm` command directly. For example, to seed admin users with the emails `abc@example.com` and `def@example.com`, run:

```sh
npm run seed-admins -- --admin abc@example.com def@example.com
```

### Method 2: Using `seed.sh` Script with Automatic Environment Setup

The `seed.sh` script automates environment variable setup, as well as admin and data seeding, making it easier to initialize the database. The script checks for required environment variables, setting any missing ones to default values, and provides options for various seeding needs.

To seed emails as admins using `seed.sh` execute the following:

```sh
./seed.sh -e abc@example.com def@example.com
```

To seed the database with general data, using a single emial for roster setup, run:

```sh
./seed.sh -d abc@example.com
```

To seed the database with both admin emails and general data (using the first email for data seeding), run:

```sh
./seed.sh -b abc@example.com def@example.com
```

#### Optional: Use a Custom Postgres Port

If your machine already has a local Postgres instance running on the default port (`5432`), you can specify a different port when running the seed script using the `-p` flag:

```sh
./seed.sh -p 5440 -e abc@example.com
```

For more details on all available options, you can use the -h flag to display the help information, which lists each command and provides usage examples.

## Contributing

See the [contributing guide](CONTRIBUTING.md).

### Teacher-role tests

These tests require a **disposable** PostgreSQL database named
`codewit_issue181`. Set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`,
`DB_NAME=codewit_issue181`, `NODE_ENV=dev`, and `TEACHER_ROLE_TEST_DB=yes`
in your shell, then run `npm run migrate` from `codewit/`. Never point the
test harness at a shared database.

Run the API integration tests with:

```sh
npx jest --config api-e2e/jest.config.ts --runInBand api-e2e/src/api/teacher-roles.spec.ts
```

For browser tests, set a disposable `TEST_SESSION_SECRET` in the API terminal,
then start the isolated test API and a frontend in separate terminals from
`codewit/`:

```sh
TEST_API_PORT=46181 CODEEVAL_URL=http://127.0.0.1:46181 TS_NODE_PROJECT=tsconfig.base.json TS_NODE_COMPILER_OPTIONS='{"module":"commonjs","esModuleInterop":true}' node -r ts-node/register/transpile-only -r tsconfig-paths/register client-e2e/src/support/teacher-role-server.ts
```

```sh
API_HOST=127.0.0.1 API_PORT=46181 CODEEVAL_HOST=127.0.0.1 CODEEVAL_PORT=46181 npx vite --config client/vite.config.ts --host 127.0.0.1 --port 43181 --strictPort
```

Then run:

```sh
cd client-e2e
npx cypress run --config-file cypress.config.ts --config baseUrl=http://127.0.0.1:43181 --spec src/e2e/teacher-roles.cy.ts --browser electron
```

The test API binds only to localhost, uses test-only sessions and a stub
evaluator, and cleans up its own fixtures when stopped. Stop both servers and
dispose of the test database after testing.

## Software Overview

An overview of the features of the software is available in our [roadmap](ROADMAP.md)
