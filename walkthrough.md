# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 19

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Hardcoded Session Signing Secret | `server.ts` | 115 | If `JWT_SECRET` was missing, the server signed login tokens with a predictable hardcoded string, allowing anyone to forge admin sessions. | High | Needs Follow-Up | Replaced the hardcoded string with a random in-memory secret at startup (`crypto.randomBytes(32)`); you should still set a persistent `JWT_SECRET` in Railway environment variables. |
| Hardcoded Admin Seed Password | `server.ts` | 1535 | First-time database initialization created the primary admin account with the literal password `'admin'`. | High | Needs Follow-Up | Replaced `'admin'` with `process.env.INITIAL_ADMIN_PASSWORD` or a random generated password on new installs; existing accounts must rotate their password immediately. |
| Hardcoded Settings Passcode in Browser | `components/Settings.tsx` | 78 | The admin Settings lock checked a hardcoded passcode directly inside client-side React code, exposing it to anyone inspecting the bundle. | High | Fixed | Removed the client-side literal and moved verification to `POST /api/admin/settings/unlock` (`server.ts:10129`) with rate limiting and timing-safe server comparison (`SETTINGS_PASSCODE` or admin password). |
| Session Token Stored in `localStorage` | `src/App.tsx` | 140 | Login tokens were saved in `localStorage` and returned in JSON, exposing sessions to any browser script or extension. | High | Fixed | Login now issues an `HttpOnly`, `SameSite`, `Secure` cookie (`server.ts:2508`), adds `POST /api/auth/logout` to clear it, and verifies sessions on startup via `GET /api/user/profile` (`src/index.tsx:9`). |
| Suspended/Deleted Account Session Reuse | `server.ts` | 1912 | Protected routes trusted decoded JWT claims without checking whether the user was still active or existed in the database. | High | Fixed | `authenticateToken` now queries `users` on every request, blocks missing (`401`) or non-active (`403`) accounts, and loads authoritative role/society values from the database. |
| Missing Rate Limiting & Account Enumeration | `server.ts` | 2456 | Login, signup, and email verification endpoints allowed unlimited brute-force attempts and revealed whether an email was registered or suspended before checking the password. | High | Fixed | Added sliding-window IP rate limiters (`authLoginLimiter`, `authRegisterLimiter`, `authResendLimiter`), generic `Credenziali non valide` responses on bad credentials, and password verification before status checks. |
| Weak Signup Password Fallback | `server.ts` | 2289 | Self-registration fell back to using the shooter's FITAV code as their password if the password field was omitted. | High | Fixed | Strictly requires an explicit password of at least 8 characters on both server (`server.ts:2289`) and signup form (`components/Auth.tsx:159`). |
| Unverified Email Self-Confirmation | `server.ts` | 2595 | `PUT /api/user/profile` trusted a client-supplied `email_verified` flag and allowed reassigning another shooter's `shooter_code`. | Medium | Fixed | Removed client control of `email_verified` (automatically resets to unverified when email changes) and enforced `shooter_code` uniqueness. |
| Permissive CORS & Missing Cross-Site Guard | `server.ts` | 625 | `cors()` accepted requests from any origin worldwide, and cookie-backed mutations had no cross-site origin/header guard. | High | Fixed | Restricted CORS to same-origin, localhost, `APP_URL`, and platform deployment domains without leaking error stack traces, and added a cross-site guard requiring `X-Requested-With: fetch` and valid origin on cookie-authenticated mutations. |
| Role Escalation & Cross-Society User Edits | `server.ts` | 3214 | `society` managers could assign privileged roles or societies when creating/importing/updating shooters and bulk-updating categories across other societies. | High | Fixed | Forced `role = 'user'` and caller's own society on `society`-initiated creates/imports/updates, blocked cross-society and admin edits, and replaced fixed default passwords with random values. |
| Missing Authorization on PDF Parser & Result Deletion | `server.ts` | 9950 | `POST /api/admin/parse-pdf` allowed any regular shooter to upload PDFs; `DELETE /api/events/:id/results` missed `society` ownership enforcement. | Medium | Fixed | Restricted `POST /api/admin/parse-pdf` to `admin`/`society` (`requireAdminOrSociety`) and enforced `admin` or owning `society` checks on `DELETE /api/events/:id/results` (`server.ts:6380`). |
| Cross-Society Team & Squad Manipulation | `server.ts` | 5522 | Any authenticated user or rival society could register/withdraw teams, enter team scores, edit squads, or toggle public visibility for another society's event. | High | Fixed | Added `admin` or owning-society checks across team scoring/sending/withdrawing (`5522`, `5640`, `6071`, `6185`), squad generation/edits (`7130`, `7410`, `7589`), and event visibility toggles (`7775`, `7813`). |
| Arbitrary Row Overwrites on Upsert Endpoints | `server.ts` | 8425 | Event, competition, cartridge, and bulk-import upserts (`ON CONFLICT (id) DO UPDATE`) could overwrite another user's or society's record when given an existing ID. | High | Fixed | Added explicit ownership/authorization verification before updating existing events (`7652`) and competitions (`8425`), and added `WHERE` ownership clauses to cartridge (`9867`) and bulk import (`10044`) upserts. |
| Unrestricted Competition Deletion & Result Tampering | `server.ts` | 8690 | `PUT /api/competitions/:id` let regular users tamper with official event rankings/shoot-offs; `DELETE /api/competitions/:id` hid any user's competition by ID without checking `user_id`. | High | Fixed | Restricted `from_event_management` edits and official ranking fields on `event_id` competitions to `admin`/owning `society`, and enforced `user_id` ownership on `hidden_from_user` updates (`8947`). |
| Private PII Exposed in Lists, Results & Public Squads | `server.ts` | 4927 | Shooter lists, event results/registrations, and public squad endpoints returned other users' emails, phone numbers, notes, and FITAV shooter codes to unprivileged callers or unauthenticated visitors. | Medium | Fixed | Masked emails and other users' `shooter_code` in `/api/shooters-list` (`4927`), redacted non-self `phone`/`email`/`notes`/`shooter_code` for regular users on `/api/events/:id/results` (`6312`) and `/registrations` (`6755`), and gated `/api/public/events/:id/squads` (`8293`) on `is_public AND is_odt_public` without `shooter_code`. |
| HTML Injection in Verification Email & Error Stack Disclosure | `server.ts` | 2289 | Verification email templates interpolated raw user names and untrusted `Host` headers; rejected CORS callbacks returned HTML stack traces. | Medium | Fixed | Added `escapeHtml` and `getSafeAppUrl` (`server.ts:120`, `145`) for verification emails, returned `callback(null, false)` for disallowed CORS origins, and added a safe fallback error handler (`server.ts:10234`). |
| Third-Party `xlsx` Package Advisory | `package.json` | — | Dependency audit flagged `xlsx@0.18.5` (no upstream npm patch available) along with build-time transitive advisories. | Medium | Needs Follow-Up | Spreadsheet parsing is restricted to authenticated flows; monitor SheetJS or migrate Excel import/export to a maintained parser if untrusted external spreadsheets are processed. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| SQL Injection Prevention | `server.ts` | All PostgreSQL (`pg`) queries use parameterized `$1, $2, ...` placeholders rather than string concatenation. |
| Password Storage | `server.ts` | User passwords are hashed with `bcrypt` (`genSaltSync(10)` / `hashSync`) before storage and never returned in API payloads. |
| DOM XSS Protections | `components/BibPrintModal.tsx`, `components/FitavScoreSheet.tsx`, `components/ShootingOrderPreview.tsx` | All `dangerouslySetInnerHTML` usages contain static print CSS strings only; user content is rendered through React's default escaping. |
| Sensitive Environment Config | `.env.example` | Server secrets (`DATABASE_URL`, `GEMINI_API_KEY`, `SETTINGS_PASSCODE`, `SMTP_*`) are documented only in server environment templates and never bundled into Vite client code. |

---

## PoC Verification

### Unauthenticated Access & Missing Route Authorization
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authentication / Missing Role Check |
| Impact | High |
| Affected File | `server.ts:1912`, `server.ts:9950`, `server.ts:10129` |
| Test Scenario | Send unauthenticated requests to `GET /api/competitions`, `POST /api/admin/settings/unlock`, and `POST /api/admin/parse-pdf`. |

#### How It Was Fixed
Protected endpoints enforce `authenticateToken` (which rejects missing/invalid sessions and verifies active user status in PostgreSQL) plus role guards (`requireAdmin`, `requireAdminOrSociety`) before executing any handler logic.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Requests arrive at `/api/competitions`, `/api/admin/settings/unlock`, and `/api/admin/parse-pdf` without a valid session cookie or Bearer token | Request enters `authenticateToken` (`server.ts:1912`) |
| 2 | Both `authHeader` and `req.cookies?.auth_token` are empty (`!token`) | Middleware immediately returns HTTP `401 Unauthorized` |
| 3 | Even if authenticated as a regular `user`, `requireAdmin` / `requireAdminOrSociety` runs before handler execution | Non-privileged roles are rejected with HTTP `403` |
| 4 | Verified live via `curl` against `http://localhost:3000` | **Handled Safely (`401 Unauthorized`)** |

#### Conclusion
**Fix Verified** - Unauthenticated or under-privileged callers can no longer reach private competition records, admin settings unlock, or server PDF parsing.

---

### Login Enumeration & Weak Password Registration
#### Summary
| Field | Value |
|---|---|
| Issue Type | Brute Force / Account Enumeration / Weak Credential Fallback |
| Impact | High |
| Affected File | `server.ts:2289`, `server.ts:2456` |
| Test Scenario | Submit invalid login credentials to `POST /api/auth/login` and register with a 3-character password `"123"` at `POST /api/auth/register`. |

#### How It Was Fixed
Rate limiters cap login/registration/verification attempts per IP, login always verifies `bcrypt` hashes before returning a generic error message (`Credenziali non valide`), and registration strictly requires an explicit password of at least 8 characters.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/auth/login` passes `authLoginLimiter` and looks up the email | Unknown user or invalid password reaches `server.ts:2469-2476` |
| 2 | Server returns uniform HTTP `401` `{"error":"Credenziali non valide"}` without disclosing account existence or status | Enumeration blocked |
| 3 | `POST /api/auth/register` receives `"password": "123"` and reaches validation at `server.ts:2301` | Returns HTTP `400` `{"error":"La password deve contenere almeno 8 caratteri."}` |
| 4 | Verified live via `curl` against `http://localhost:3000` | **Handled Safely (`401` / `400`)** |

#### Conclusion
**Fix Verified** - Attackers cannot enumerate user/suspension status during login or create accounts with missing or short fallback passwords.

---

### Cross-Site Request Forgery & Unauthorized CORS Origin
#### Summary
| Field | Value |
|---|---|
| Issue Type | Permissive CORS & Cross-Site Cookie Mutation |
| Impact | High |
| Affected File | `server.ts:625`, `server.ts:636` |
| Test Scenario | Send `Origin: https://evil-attacker.example.com` on `GET /api/health`, and send `POST /api/competitions` with `Cookie: auth_token=fake` from both an untrusted origin and an external origin omitting `X-Requested-With: fetch`. |

#### How It Was Fixed
CORS uses an explicit origin allowlist returning `callback(null, false)` (without throwing error stack traces), and state-changing `/api` requests using cookie sessions reject disallowed origins or missing `X-Requested-With: fetch` headers with HTTP `403`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /api/health` arrives with `Origin: https://evil-attacker.example.com` | `isAllowedOrigin` returns `false`; `cors` omits `Access-Control-Allow-Origin` cleanly with HTTP `200` and no stack trace |
| 2 | `POST /api/competitions` arrives with `Cookie: auth_token=fake` and cross-origin `Origin` / missing `X-Requested-With` | Enters guard at `server.ts:636` |
| 3 | Condition at `server.ts:654` evaluates true and blocks the request before any route handler runs | Returns HTTP `403` `{"error":"Richiesta cross-site non autorizzata."}` |
| 4 | Verified live via `curl` against `http://localhost:3000` | **Handled Safely (`403` / no ACAO header)** |

#### Conclusion
**Fix Verified** - Third-party websites cannot read authenticated API responses or forge cross-site cookie mutations, and rejected origins no longer expose server stack traces.
