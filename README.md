# Code Explainer

![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-1C3C3C?style=for-the-badge&logo=langgraph&logoColor=white)
![OpenAI](https://img.shields.io/badge/OpenAI-412991?style=for-the-badge&logo=openai&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)

Paste Python or JavaScript and get a 2 to 4 sentence explanation in plain English. **Every sentence links to the lines it describes, and every name and line number the AI cites is checked against the parsed code.**

![An explained snippet with the selected sentence's lines highlighted, and an optimized version in a diff below](docs/screenshot.jpg)

| Accuracy                                                 | Tests                             | Coverage                 | Known vulnerabilities |
| -------------------------------------------------------- | --------------------------------- | ------------------------ | --------------------- |
| **18 of 18** snippets, in one run of the real evaluation | **146** passing across both repos | **99%** of backend lines | **0** (`npm audit`)   |

This repository holds the API and the AI workflow. The React page is in [code-explainer-frontend](https://github.com/Dev-Shanawas/code-explainer-frontend).

## What it does

| Requirement                          | How it's met                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| Python or JavaScript input           | A code editor with a language picker                                              |
| Plain-English explanation            | 2 to 4 sentences, each linked to its lines                                        |
| Highlighted key parts                | Functions, loops and branches are marked. Clicking a sentence lights up its lines |
| Several snippets                     | A snippet list that keeps each explanation in the browser                         |
| **Bonus:** syntax parsing            | A tree-sitter syntax tree is built first, and its facts go to the model           |
| **Bonus:** optimized version         | A side-by-side diff, checked before it's shown                                    |
| **Bonus:** time and space complexity | An estimate, compared with the loop nesting the parser found                      |

## Run it locally

You need [Node.js](https://nodejs.org) 22.9 or newer.

```sh
npm install
npm run setup     # choose a username and password, saved in .env
npm run dev       # http://127.0.0.1:3000
```

Before `npm run dev`, choose one in `.env`:

- **No API key:** set `SAMPLE_MODE=true`. The built-in examples return saved answers through the same workflow and checks.
- **Live answers:** set `OPENAI_API_KEY`. One explanation costs an estimated $0.0015, or about twice that with a retry.

Then start the [frontend](https://github.com/Dev-Shanawas/code-explainer-frontend#run-it-locally) in a second terminal.

## Architecture

```mermaid
flowchart TD
  page[React page] -->|snippet and login token| guard[Express API: login, limits, input checks]
  guard --> parse[Parse: functions, loops, names]
  subgraph LangGraph
    parse --> generate[Generate: structured answer from the AI model]
    generate --> verify{Verify: do the names and lines exist?}
    verify -->|first failure, with the exact problems| generate
    verify -->|second failure| flag[Flag: mark the affected sentence]
  end
  verify -->|passed| page
  flag --> page
```

1. **Guard:** Express checks the login, request rate and snippet size before anything costs money.
2. **Parse:** tree-sitter builds a syntax tree. Submitted code is never run.
3. **Generate:** the model gets the numbered code and the parser's facts, and must answer in a fixed schema.
4. **Verify:** ordinary code, not another AI, looks up every cited name and line.
5. **Retry or flag:** the model gets one chance to fix the exact problems. If any remain, the user sees a warning on that sentence.

Optimizing uses the same graph with its own prompt and checks.

| Folder            | Contents                                       |
| ----------------- | ---------------------------------------------- |
| `src/workflow/`   | LangGraph graph, prompts, AI providers, checks |
| `src/parser/`     | Syntax tree and facts                          |
| `src/validation/` | Input limits and schemas                       |
| `src/middleware/` | Allowed websites, login check, rate limits     |
| `src/routes/`     | API endpoints                                  |
| `eval/`           | Snippets with known answers                    |

## Technical decisions

| Decision                      | Why                                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| LangGraph                     | Retry and warning paths are explicit, and each step can be tested alone                 |
| tree-sitter (WebAssembly)     | One parser for both languages. It handles code with syntax errors and needs no compiler |
| Checks in code, not by an AI  | They give the same result every time and cost no tokens                                 |
| Separate frontend and backend | Each can be deployed and rolled back alone                                              |
| Login token in a header       | Works when the two apps are on unrelated addresses, where browsers can block cookies    |
| No database                   | History stays in the browser, so there is nothing extra to set up                       |

## AI tools

- **OpenAI GPT-6 Luna**, through LangChain, writes the explanations. I chose it for its low price and its support for schema-based answers. Low reasoning effort keeps token use down, and the evaluation checks that quality holds.
- **Claude Opus 5.6** is a drop-in alternative. Set `ANTHROPIC_API_KEY` instead of `OPENAI_API_KEY`, and the prompts and checks stay the same.
- **Claude** also helped write the code, tests and documentation.

## Accuracy and hallucinations

| Risk                                 | Safeguard                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------ |
| Invented names or lines              | Each one is looked up in the syntax tree                                                   |
| Misleading names or comments         | The model is told to trust the code and point out the mismatch                             |
| Wrong complexity                     | The estimate is compared with the parser's loop nesting, and a mismatch is shown           |
| Missing context                      | The answer has a separate field for what the snippet alone can't show                      |
| Optimized code that changes behavior | Syntax, class and function names, and parameters are checked. It's labeled as not executed |

**Measured, then improved.** `npm run evaluate` scores real answers against snippets with known answers. The first run passed 9 of 12. After I improved the instructions, all 12 passed, and so did 6 new snippets added to test the change. That run used `gpt-6-luna` on 23 December 2026 and took about 4 seconds per snippet.

The snippets cover misleading names, instructions hidden in comments, hidden loops, recursion, input requirements and common bugs.

## Security

- **Prompt injection:** snippets are sent as data between random markers. Instruction-like text triggers a notice, and hidden characters are made visible. The model has no tools and no secrets in its prompt.
- **Context overload:** snippets are limited to 500 lines, 20,000 characters and about 12,000 tokens. Longer code is refused with a clear message, never cut silently.
- **Login:** passwords are stored as salted scrypt hashes, and tokens expire after 8 hours. Five failed attempts cause a 15-minute wait.
- **Cost:** 10 requests per minute, 2 at once, and a daily limit on AI calls.
- **Privacy:** submitted code is never logged, and text that looks like a key needs confirmation before it's sent to the AI provider.
- **Browser access:** only the addresses in `FRONTEND_ORIGIN` can call the API from a browser.

## Tests

| Check    | Backend                                               | Frontend                                              |
| -------- | ----------------------------------------------------- | ----------------------------------------------------- |
| Tests    | 116 passed                                            | 30 passed                                             |
| Coverage | 99.0% of lines, 95.7% of branches, 95.7% of functions | 87.3% of lines, 91.0% of branches, 92.8% of functions |
| ESLint   | No problems                                           | No problems                                           |

Measured on 24 December 2026. `npm test`, `npm run coverage` and `npm run lint` need no API key, because the tests use a fake model.

## Deploy it

Use a host that keeps one Node process running. Build with `npm ci`, start with `npm start`, and use `/health` for health checks. Both apps need HTTPS.

| Variable                            | Value                                                    |
| ----------------------------------- | -------------------------------------------------------- |
| `OPENAI_API_KEY`                    | Your key                                                 |
| `APP_USERNAME`, `APP_PASSWORD_HASH` | Copy from your local `.env`                              |
| `FRONTEND_ORIGIN`                   | The frontend's address, with no slash at the end         |
| `HOST`                              | `0.0.0.0`                                                |
| `TRUST_PROXY_HOPS`                  | How many proxies are in front of the server, usually `1` |

`.env.example` lists the other settings.
