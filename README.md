# Our Fitness

A private fitness website for two people: a shared workout plan, a meal list, photo posts, streaks and challenges.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.9 or newer. There is no database to install.

1. Open a terminal in this folder and install the packages:

   ```
   npm install
   ```

2. Copy `.env.example` to a new file called `.env` (on Windows: `copy .env.example .env`). Open it and change `SIGNUP_CODE` to a secret of your own.

3. Start the website:

   ```
   npm start
   ```

4. Open <http://localhost:3000> and choose **Create an account**. Sign-up closes once two accounts exist.

Press `Ctrl+C` in the terminal to stop it. Your data stays in the `data/` folder.

To try it on a phone on the same Wi-Fi, set `HOST=0.0.0.0` in `.env`, restart, and open `http://<your computer's IP address>:3000`. Do this on your home Wi-Fi only, because the connection is not encrypted.

## Where things are

| Path             | Purpose                                                            |
| ---------------- | ------------------------------------------------------------------ |
| `public/`        | The pages: HTML, CSS and browser JavaScript.                       |
| `src/`           | The server: login, saving and loading.                             |
| `db/migrations/` | The database tables, and the original workout plan as first data.  |
| `test/`          | Automated tests. Run them with `npm test`.                         |
| `data/`          | Your database, photos included. Never committed.                   |

The original plan is loaded once, when the database is first created. After that, edit everything on the website.

To change the tables, add a new numbered file in `db/migrations/`. It runs once at the next start. Do not edit a file that has already run.

## Use a PostgreSQL server instead

Set `DATABASE_URL` in `.env` and restart. The tables are created automatically in an empty database. Data already in `data/` is not copied across.

## How streaks count

A day counts after one ticked exercise, or after pressing **Mark as done**. Rest days in the weekly schedule never break a streak. A missed workout day does.

## Keep private

`.env` and `data/` hold your passwords (hashed), photos and history. Both are ignored by Git, because this repository is public.
