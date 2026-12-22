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

## What it advised, and what was done

| Advice | Done |
|---|---|
| New app with no Amplify files: use Gen 3, not Gen 2 | Gen 3 is the plan |
| `invalid choice` for `aws amplifygen3` means the AWS CLI is too old, get the latest | It was (2.35.11). Version 2.44.7 was unpacked inside the project, leaving the system CLI alone |
| Check credentials with `aws amplifygen3 app list`, in a Region where Amplify is offered | Works in Sydney, `ap-southeast-2`: [evidence/amplify-cli.txt](evidence/amplify-cli.txt) |
| Call each Bedrock model once yourself before the app does | Done. Claude Haiku is not open to this account. Nova 2 Lite and Ergo 1.0 are |
| Use the inference profile id, and read it from `BEDROCK_MODEL_ID` and `BEDROCK_REGION` | `src/core/model.ts` reads both |
| Bedrock variables and calls stay on the server, with no key in the code | All model calls are in server code and use the AWS credential chain |
| Every deployment URL is public, so anyone can run up model calls | Not done yet: daily cap, per-visitor cap, fixed prompt. Token caps per call are in |
| Deploy to `preview` first, and to `production` only with the owner's yes | Nothing is deployed yet |

One departure: the skill suggests the Vercel AI SDK for Bedrock. This uses the AWS SDK alone, one dependency instead of three.

## Still to do

Create the app, connect Bedrock, deploy, and add that output here.
