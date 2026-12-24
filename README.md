# Code Explainer backend

Paste a Python or JavaScript snippet and get a 2 to 4 sentence explanation in plain English. Each sentence links to the lines it describes. The names and line numbers in every explanation are checked against the parsed code before you see it.

It also estimates time and space complexity, and can suggest an optimized version in a side-by-side diff.

The project has two repositories, which are installed and deployed separately:

- **This one:** the Node and Express API, the LangGraph workflow and the checks.
- **[code-explainer-frontend](https://github.com/Dev-Shanawas/code-explainer-frontend):** the React page.

## Run it locally

You need [Node.js](https://nodejs.org) 22.9 or newer.

```sh
npm install
npm run setup     # choose a username and password
npm run dev       # http://127.0.0.1:3000, restarts when you save a file
```

Before `npm run dev`, open `.env` and do one of these:

- **Use OpenAI:** set `OPENAI_API_KEY` to a key from the [OpenAI dashboard](https://platform.openai.com/api-keys). One explanation costs an estimated $0.0015 or less, or about twice that if it needs a retry.
- **Use Claude:** leave `OPENAI_API_KEY` empty and set `ANTHROPIC_API_KEY` to a key from the [Claude Console](https://platform.claude.com). The estimate is $0.06 per explanation.
- **Try it without a key:** set `SAMPLE_MODE=true`. The built-in examples then return answers written in advance. These are saved answers, not live ones, but they go through the same workflow and checks.

Then start the [frontend](https://github.com/Dev-Shanawas/code-explainer-frontend#run-it-locally) in a second terminal to use the app. Restarting the backend ends your login, because sessions are in memory. `npm start` runs it without nodemon.

## Architecture

```mermaid
flowchart TD
  page[React page on a static host] -->|snippet and login token| guard[Express API: login, limits, input checks]
  guard --> parse[Parse: list functions, loops, names]
  subgraph LangGraph
    parse --> generate[Generate: ask the AI model for a structured answer]
    generate --> verify{Verify: do the names and lines exist?}
    verify -->|first failure| generate
    verify -->|second failure| flag[Flag: add a warning]
  end
  verify -->|passed| page
  flag --> page
```

1. **Express** checks the website address, login, request rate and snippet size before anything costs money.
2. **Parse** builds a syntax tree with tree-sitter. The code is never run.
3. **Generate** sends the AI model the numbered code and the parser's facts. The answer must fit a fixed schema.
4. **Verify** is ordinary code. It looks up every cited name and line in the parser's facts. On a first failure, the model gets the exact problems and one more try.
5. **Flag** shows a warning on the affected sentence if the second try also fails.

Optimizing uses the same graph with a different prompt and check.

```
This repository
  src/parser/       syntax tree and facts
  src/workflow/     LangGraph graph, prompts, OpenAI and Claude connections, checks
  src/validation/   input limits, warnings, schemas
  src/routes/       login, explain and optimize endpoints
  src/middleware/   allowed websites, login check, rate limits, errors
  src/services/     sessions and daily limit
  grammars/         Python and JavaScript parsers
  eval/             snippets with known answers
code-explainer-frontend
  src/components/   React components
  src/state/        snippet list and requests
  src/lib/          API client, login token, storage, editor setup
  scripts/          local server and build
```

## Technical decisions

| Decision                              | Reason                                                                                                            | Cost                                                                            |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| LangGraph                             | The retry and warning paths are explicit, and each step can be tested alone                                       | A dependency that a hand-written loop would avoid                               |
| tree-sitter                           | One parser for both languages, and it can read code with syntax errors. The WebAssembly version needs no compiler | Its node names differ per language, so there is a small mapping file            |
| Separate backend and frontend         | Each can be deployed, updated and rolled back alone                                                               | Two addresses to configure, and the backend must list the frontend's            |
| Login token in a header, not a cookie | Browsers can block cookies between two sites, which would break login on unrelated addresses                      | Scripts on the page can read the token, so the page only allows its own scripts |
| esbuild, without Vite                 | Short scripts convert the JSX                                                                                     | A change reloads the whole page, so unsaved state is lost                       |
| History in the browser                | No database to set up                                                                                             | History stays on one device                                                     |
| One account in `.env`                 | Protects the API key's budget without user management                                                             | Not suitable for several users                                                  |

## AI tools

**OpenAI's GPT-6 Luna, through LangChain's `ChatOpenAI`.** It is OpenAI's lowest-priced current model and supports replies that follow a JSON schema. Low reasoning effort keeps token use down. The cost is accuracy: a smaller model with less reasoning is more likely to misread difficult code. To compare, set `OPENAI_MODEL` to a stronger model, such as `gpt-6.2-sol`, and run the evaluation on both.

**Claude Opus 5.6, through `ChatAnthropic`,** is used when only `ANTHROPIC_API_KEY` is set. Both providers share one small interface in `src/workflow/model.js`, so the prompts and checks are the same.

**Claude also helped write this project's code, tests and documentation.**

## Hallucinations and accuracy

| Risk                                    | What the app does                                                                          | What it can't catch                   |
| --------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------- |
| Invented names or lines                 | Looks up each one in the syntax tree                                                       | A real name described wrongly         |
| Misleading names or comments            | Tells the model to trust the code over its names and comments                              | Subtle cases                          |
| Wrong complexity                        | Shows the parser's loop nesting next to the estimate and points out a mismatch             | Work hidden in library calls          |
| Missing context                         | Gives the model a place to say what it can't tell                                          | Confident guesses                     |
| Optimized code that behaves differently | Checks its syntax, class and function names, and parameters, and labels it as not executed | Changed logic with the same signature |

"Names and lines checked" means exactly that. It doesn't mean that the explanation is correct.

### Accuracy score

**18 of 18 snippets passed** with `gpt-6-luna` at low reasoning effort, in one run on 23 December 2026. The run took 70.7 seconds, or about 4 seconds per snippet.

Strengths:

- Trusts the code over misleading names and comments
- Ignores instructions hidden in comments and strings
- Gives the expected time complexity, including hidden loops and recursion
- Says when the input must be sorted or not empty
- Finds common bugs, such as a shared default list
- Uses only names and lines that exist in the code

How the score improved:

| Run    | Model instructions | Original 12 snippets | 6 snippets added later |
| ------ | ------------------ | -------------------- | ---------------------- |
| First  | Original           | 9 of 12              | Not run                |
| Second | Improved           | 12 of 12             | 6 of 6                 |

The first run got two time complexities wrong and once didn't say that the input must be sorted. The instructions now explain which operations take constant time and ask for input requirements. The six new snippets were added before the second run, to check that the change helps with other code too.

Limits of this score:

- It is one run on a small set of short snippets, and answers can change between runs. It doesn't mean that every explanation is correct.
- It matches keywords, so read the printed explanations too.
- Dictionary lookups count as O(1), which is the usual case. The strict worst case is O(n).

Run `npm run evaluate` with an API key to repeat it.

## Security

- **Prompt injection:** can't be fully prevented. The snippet is marked as data between random markers, instruction-like comments and strings trigger a notice, and hidden characters are made visible. The model has no tools and no secrets in its prompt, so a successful injection can only produce a bad explanation.
- **Context overload:** snippets are limited to 20,000 characters, 500 lines and about 12,000 tokens. Longer code is refused with a message and never cut silently. Each request stands alone, so the prompt doesn't grow over time.
- **Login:** the password is stored as a salted scrypt hash. Logging in returns a random token that lasts 8 hours and is kept for that browser tab. The server stores only its hash, and logging out cancels it. Five failed attempts cause a 15-minute wait.
- **Other websites:** browsers can call the API only from the addresses in `FRONTEND_ORIGIN`. The page can contact only its own address and the backend.
- **Cost:** 10 requests per minute, 2 at once, and a daily limit on AI calls.
- **Privacy:** code is never written to the log, and LangSmith tracing is always turned off, even if the host enables it. When an AI provider call fails, the log keeps only its status, error code and request ID. Snippets are sent to OpenAI or Anthropic, so don't paste secrets. Text that looks like a key needs confirmation first.

All limits are in `src/limits.js`.

## Known limits

- Sessions, rate limits and the daily count are in memory, so they reset when the server restarts, and the backend must run as one instance.
- Next steps would be separate user accounts, a database, and a sandbox to test optimized code.

## Deploy it

Deploy this API first. Then deploy the frontend with `API_URL` set to this address, and set `FRONTEND_ORIGIN` here to the frontend's address. Both need HTTPS.

Use a host that keeps a Node process running, because sessions and limits are in memory. Run one instance only.

| Setting on the host | Value       |
| ------------------- | ----------- |
| Build command       | `npm ci`    |
| Start command       | `npm start` |
| Health check path   | `/health`   |

Then add these environment variables. Don't upload `.env`.

| Variable            | Value                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`    | Your key. To use Claude instead, leave this out and set `ANTHROPIC_API_KEY`            |
| `APP_USERNAME`      | Copy from your local `.env`                                                            |
| `APP_PASSWORD_HASH` | Copy from your local `.env`                                                            |
| `FRONTEND_ORIGIN`   | The frontend's address, such as `https://my-app.example.com`, with no slash at the end |
| `HOST`              | `0.0.0.0`                                                                              |
| `TRUST_PROXY_HOPS`  | `1` on most hosts. If it is wrong, the login limit may treat all visitors as one       |
| `PORT`              | Most hosts set this themselves                                                         |

`.env.example` lists the optional settings.

## Endpoints

All except `/health`, `GET /api/session` and `/api/login` need an `Authorization: Bearer <token>` header.

| Endpoint             | Purpose                            |
| -------------------- | ---------------------------------- |
| `GET /health`        | Shows that the server is running   |
| `GET /api/session`   | Says who is logged in              |
| `POST /api/login`    | Returns a token that lasts 8 hours |
| `POST /api/logout`   | Ends the session                   |
| `GET /api/examples`  | Lists the built-in snippets        |
| `POST /api/explain`  | Explains a snippet                 |
| `POST /api/optimize` | Suggests an optimized version      |

## Checks

Measured on 24 December 2026 with Node.js 22.24 on Linux:

| Check             | Result                                                |
| ----------------- | ----------------------------------------------------- |
| Tests             | 116 passed, 0 failed                                  |
| Coverage of `src` | 99.0% of lines, 95.7% of branches, 95.7% of functions |
| ESLint            | No problems                                           |
| Dependency audit  | 0 known vulnerabilities (`npm audit`)                 |

The tests use a fake model, so they show that the code works, not that real explanations are correct. The accuracy score above covers that. `npm run coverage` prints the figures for each file.

`npm test`, `npm run lint` and `npm run format:check` need no API key. `npm run evaluate` makes paid AI calls to score real explanations against 18 known answers.
