# Shebaloy backend

REST API for Shebaloy, a hospital management system. Express 5, TypeScript, MongoDB (Mongoose), Zod.

## Run

```bash
npm install
npm run dev:demo   # in-memory database with sample data, nothing is kept
npm run dev        # your own database, needs .env (copy .env.example)
npm test
```

The demo prints its sample logins when it starts. They live in `src/scripts/demoData.ts` and only exist in the demo database.

First time on a real database:

```bash
npm run db:indexes
npm run admin:create -- "Full Name" 017XXXXXXXX
```

`db:indexes` is not optional: the indexes are what stop double booking, double billing and two patients in one bed.

## Layout

```
src/
  app.ts, server.ts
  config/        env, db, permissions (every permission, and the standard access of each role), hospital (the hospital ID)
  middlewares/   auth, csrf, error, rateLimit
  utils/         apiResponse, appError, query (validation, paging), time, counter, crypto
  modules/<name> model, validator, service, controller, route
  scripts/       demo data, first admin, indexes
```

## Rules

- Money is stored in paisa, as whole numbers. Prices always come from the database, never from the request.
- Dates and times are Bangladesh time (`utils/time.ts`): dates as `YYYY-MM-DD`, times as `HH:mm`.
- Routes ask for a permission (`authorize("billing.create")`), never for a role. The list is in `config/permissions.ts`. The super admin changes what a role may do on the Roles page, and it is stored in the `roles` collection.
- Every record has a `hospitalId`. One installation serves one hospital today, so queries do not filter on it yet.
- Diagnoses can carry ICD-10 codes. `modules/consultation/icd10.ts` is a short list of common ones, and doctors may enter any other valid code.
- Patients use `/me` routes only. Doctors only reach patients who have had an appointment with them.
- Medical records are archived, never deleted. Every change, and every time staff open a medical history, a visit or a prescription, goes to the audit log.
- Every write needs the header `x-shebaloy-client: web`.
- A payment is never edited. Money goes back as a refund with a reason, and a bill that was refunded in full can be voided.
- Patients can pay a bill online with SSLCommerz or Stripe, on the gateway's own page. `modules/payment` never believes the browser: it asks the gateway, compares amount and currency, and adds the money to the bill in one step that can't happen twice. Money that arrives for a bill that is already settled is shown to the desk, to give back.
- Payments run in test mode only. Before going live: the live SSLCommerz address in `sslcommerz.ts`, live keys, and a Stripe webhook, so a payment also arrives when someone closes the page (today it is picked up when the patient opens the bill again).
- Patients ask for an account. An administrator approves it (`account.approve`), a code goes out by email, and the person then chooses a username and password. A forgotten password uses the same kind of code.
- Codes are stored as hashes, work once, allow 5 tries, and go out at most once a minute and 6 times a day for each person. Without keys in `.env`, `utils/notify.ts` prints them in the terminal, but never in production.
- Someone without an email on their account can't use "Forgot password". Staff give a new temporary password.
- Passwords are only stored as hashes. Nobody can read one back; staff give a new temporary password instead. `/accounts` (`account.manage`) lists every login for that, and only a super admin can do it for an administrator.
- An administrator can also make an account at `POST /accounts`: `direct` emails a first password that must be changed at the first sign-in, `verify` emails a setup code. If the email fails, the account stays and the answer says so.
- Removing a person only closes their account. A super admin can delete one for good at `DELETE /accounts/:id`, which frees the number and email. The profile goes too, unless appointments, records or bills need it.
- `/public` needs no sign-in: hospital details, active doctors, lab prices, and the contact form, which is rate limited.

## Planned

- Codes by SMS. The sms.net.bd connection is written but not tested against the real service. It costs money per message, so it is off: put `SMS_API_KEY` in `.env` and SMS becomes a choice by itself.
