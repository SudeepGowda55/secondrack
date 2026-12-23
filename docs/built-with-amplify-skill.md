# Built with the AWS Agent Toolkit Amplify skill

The coding agent was Claude Code, using the `aws-amplify` skill from the official [Agent Toolkit for AWS](https://github.com/aws/agent-toolkit-for-aws).

## Installed

| | |
|---|---|
| Skill | `aws-amplify`, version 3 |
| Source | `aws/agent-toolkit-for-aws`, commit `a3d724ceaeef745546240d3df0542f1c459874f2` (22 December 2026) |
| Installed | 23 December 2026, in this project only |
| Files | `.claude/skills/aws-amplify/`, pinned in `skills-lock.json` |

```
npx skills@1.12.2 add aws/agent-toolkit-for-aws/skills -s aws-amplify -a claude-code --copy -p -y
```

Output: [evidence/skill-install.txt](evidence/skill-install.txt). The installed files were compared with that commit and are identical. `aws configure agent-toolkit` was not used, because it installs for the whole user account rather than one project. The skill is Apache 2.0, see `.claude/skills/LICENSE-aws-agent-toolkit.txt`.

## What the app uses, and why

| Amplify piece | Where | Why it earns its place |
|---|---|---|
| Hosting: static files plus one Node server | `amplify.jsonc`, `@aws-amplifygen3/adapter-nodejs` | The screens come from the CDN. Only `/api` runs code |
| Managed Postgres | `migrations/` | The shared shelf, stored answers, and a spending ledger that takes a lock before each model call |
| Row level security | same file | On for every table with no policies, so the browser's public key opens nothing |
| Server access by role | `server/store.ts` | Each database request is signed with the app's own IAM role. There is no database key |
| Bedrock integration | `secondrack-ergo`, read in `src/core/model.ts` | Pinned to one model, `global.amazon.ergo-1.0`. No key in the app |
| Variables and secrets | `var set`, `var set --secret` | Spending caps can change without code. The salt that hashes visitor addresses is a secret |
| Auth, switched off | `backend.auth` in `amplify.jsonc` | Nobody signs in, so the sign-up endpoint is closed |
| Preview environment | `deploy -e preview` | Every deployment so far |

## What it advised, and what was done

| Advice | Done |
|---|---|
| New app with no Amplify files: use Gen 3, not Gen 2 | Gen 3. The plan had said Gen 2 |
| `invalid choice` for `aws amplifygen3` means the AWS CLI is too old, get the latest | It was (2.35.11). Version 2.44.7 was unpacked inside the project, leaving the system CLI alone |
| Check credentials with `aws amplifygen3 app list`, in a Region where Amplify is offered | Works in Sydney, `ap-southeast-2`: [evidence/amplify-cli.txt](evidence/amplify-cli.txt) |
| Call each Bedrock model once yourself before the app does | Done. Claude Haiku is not open to this account. Nova 2 Lite and Ergo 1.0 are |
| Use the inference profile id, and read it from `BEDROCK_MODEL_ID` and `BEDROCK_REGION` | `src/core/model.ts` reads both |
| Bedrock variables and calls stay on the server, with no key in the code | Yes |
| Every deployment URL is public, so anyone can run up model calls | Caps: 25 calls a day, 8 per visitor a day, $0.30 in total, 4,000 output tokens a call, fixed prompt on the server. If the ledger can't be read, no call is made |
| Deploy to `preview` first, and to `production` only with the owner's yes | Preview only. Production waits for that yes |

Departures:

- The skill suggests the Vercel AI SDK for Bedrock. This uses the AWS SDK alone, one dependency instead of three.
- For a single-page app's deep links the skill says to set `spa_fallback`. On this build, with a Node server beside the static files, `/shelf` still returned 404. The per-route rewrites from the same page of the skill work.

## Found by testing the live app

- **The per-visitor cap wasn't holding.** The server read the wrong address header, so every request looked like a new visitor. The adapter's README gives the rule: the caller is fourth from the end of `X-Forwarded-For`. After the fix, three requests with different made-up headers counted as one visitor. The daily and total caps held throughout. Two deployments made before the fix, `aodzrntg6r` and `pjq31p2i6u`, kept answering at their own addresses with the old count. A deployment can't be deleted, and `access-control` needs an identity provider. So a migration renamed the database function that every call must reserve through. Those two and the three deployments after them were each tried once afterwards: all gave "compare it by eye", and the ledger did not move.
- With the browser's public key, reading `shelf_items`, `model_calls` and `checks` is refused, and so is calling `reserve_check`, the function that reserves a model call. Sign-up answers `EMAIL_PASSWORD_SIGN_UP_DISABLED`.
- **The running server does not get the wide role.** The roles Amplify made for the app's two environments carry the AWS managed `PowerUserAccess` policy, and the skill says the build runs with it. The environment is in the default `Scoped` mode, so each deployment's server is held to its own session policy: logs, this app's cache, its own database, and one model. The Bedrock part that can run a model, as deployed:

  ```json
  "Action": ["bedrock:GetInferenceProfile", "bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
  "Resource": [
    "arn:aws:bedrock:::foundation-model/amazon.ergo-1.0",
    "arn:aws:bedrock:ap-southeast-2:*:inference-profile/global.amazon.ergo-1.0",
    "arn:aws:bedrock:ap-southeast-2::foundation-model/amazon.ergo-1.0"
  ]
  ```

  The other Bedrock statement only reads model listings. The whole policy: [evidence/session-policy.json](evidence/session-policy.json).

Deployments, with output: [evidence/deploy.txt](evidence/deploy.txt).
