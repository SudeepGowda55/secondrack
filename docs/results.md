# Results

Two parts: the design that ships, then the earlier one it replaced and why.

## What ships: set 5

Code finds the notice and picks the question. One reasoning-model call (Ergo 1.0) gives the verdict from that notice. Code can only object, which turns an answer into "can't tell".

Twelve new cases (`data/cases-5.json`) were frozen with their answers, then run once through that code. No model had seen them. Raw run: `docs/runs/run-5-unseen.json`.

| | |
|---|---|
| Right notice and right verdict | 11 of 12 |
| Harmful answers | 0 |
| Right notice in the list from the volunteer's first words | 12 of 12 |
| First question asked for the deciding fact | 10 of 12 |
| Model calls, cost | 14, $0.0386 |

How the set was made, and what it can't tell you:

- The notices came from a seeded random draw (`scripts/draw-5.mjs`) over notices after 2009 with a longer description and at least one digit in it. We kept twelve of the 18 drawn, by hand, passing over those that name no usable label fact. Those are therefore not measured.
- Items and labels are made up. The simulated volunteer always taps the right picture, so tapping the wrong one is not measured.
- The free steps, search and first question, were run on these cases before the freeze, with no code change between.
- The miss is `jcp-sleigh-2007-03`. The model used up its tokens and gave no answer. The app shows that as "can't tell, set it aside".
- The run file's summary says 9 for the first question. It leaves out the case with no answer, whose first question was right. `scripts/free.mjs` on the code of that day gives 10.
- The question picker was widened after this run and now gets 12 of 12 here. That is no longer an unseen result, so it is not claimed.
- No rival was run on this set. On sets 3 and 4 a search plus one Ergo call, given the whole label at once, scored 12 of 12. What this adds is asking for the right line of the label, not better judgement.
- After this run the shipped prompt changed: the volunteer's description is no longer sent, because stored answers are shared between visitors. The output limit went from 2,000 to 4,000 tokens. Set 5 was not rerun, so its numbers are for the earlier prompt.
- Twelve cases, run once. One case either way is noise.

On the 48 older cases, all seen before, the free steps list the right notice for 47 from the first words (48 once the brand is given), and the first question decides in 47.

### Hard notices, checked after the change

Not a test set: these were picked because they had failed. 23 December 2026.

| Item | At 2,000 tokens | At 4,000 |
|---|---|---|
| Nutribullet NB-101B, notice 27122 | no answer | match, about 3,100 tokens |
| IKEA MALM, notice 18040, date stamp 1407 | no answer | asks for the model name, about 2,300 tokens |
| The same, with the name MALM added | not tried | no answer. No answer at 8,192 either |

AWS's [model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.html) says Ergo's reasoning effort is fixed, so it can't be turned down.

---

# The earlier design

*Written before the design above. "The agent" here is code that is no longer in the app.*

## Does the agent beat a search and one model call?

Partly. When both start from what a volunteer would type, the agent answers far more items, because it asks for the number that decides. When the rival is handed the whole label, the agent loses, and a reasoning model with the whole label got every case right.

So **the label facts decide the answer**. Asking for them is what puts the agent ahead of a plain search. We have not shown that picking one question at a time beats a fixed "copy everything on the label": the best rival is exactly that. The part that turns a notice into rules and compares in code is less accurate than the reasoning model it was meant to police.

That code never went public. On set 4 it called a recalled heater "outside this notice's range".

## The check

- 48 cases in four sets of 12, over strollers, cots, heaters, toys and kitchen goods. The notices are real CPSC recalls. The donated items are made up: a description in plain words, plus what its labels say.
- Each set was committed with its answers, quoted from the notice, before any model saw it (`data/cases*.json`). One set 1 case was tried once on its own just before the full set 1 run, with no code change between. `scripts/check-cases.mjs` checks every quote word for word.
- The volunteer is a lookup table, not a model. It answers a question from the label facts, or says it can't find that.
- Search runs over all 10,144 CPSC recalls, pulled from the official API on 23 December 2026.
- A case counts only if both the verdict and the notice are right. A **harmful** answer says "outside" or "no recall" for an item that matches, or "outside" when nobody can tell.

The rivals search with CPSC's recall API, not the search box on cpsc.gov: that site's robots.txt closes `/*recalls?*` to scripts. The search words were chosen by hand and frozen with the cases.

## First runs, before any fix for that set

Right answers out of 12, with firm but wrong answers in brackets.

| | Set 1 | Set 2 | Set 3 | Set 4 |
|---|---|---|---|---|
| **Agent** | 4 (7) | 6 (1) | 8 (0) | 9 (2) |
| Search + one call, volunteer's first words, Nova 2 Lite | 3 (3) | 1 (3) | 4 (1) | 1 (4) |
| Same, Ergo 1.0 (reasoning) | not run | not run | 2 (0) | 3 (2) |
| Search + one call, **whole label given**, Nova 2 Lite | 9 (3) | 9 (3) | 9 (3) | 7 (4) |
| Same, Ergo 1.0 (reasoning) | not run | not run | **12 (0)** | **12 (0)** |

Harmful answers. Agent: 2, 0, 0, 1. First words, Nova: 1, 2, 0, 1. Whole label, Nova: 1, 1, 1, 2. First words, Ergo, sets 3 and 4: 0, 1. Whole label, Ergo, sets 3 and 4: 0, 0.

In set 1 the agent also gave one right verdict from the wrong notice, counted as a miss. Ergo ran out of tokens on one first-words case in each of sets 3 and 4, also misses.

The agent changed between sets, so its row is not one system measured four times:

- Set 1: Nova 2 Lite turns a whole notice into rules, code compares.
- Sets 2 and 3: code also checks the rules against the notice. By set 3, Ergo rereads a notice when those checks fail.
- Set 4: the rules only choose the question. Ergo then points at the row for this item, and code compares.

Raw output: `docs/runs/`. Later reruns on a set that had already been used for fixes scored higher (up to 12 of 12). They are not results and are not counted here.

## The question

The agent asked for the field that decides in 5, 7, 11 and 12 of 12 cases, with 1.3, 1.8, 2.1 and 2.7 questions per case. Those counts include every question asked. The **first** question after the brand was the deciding one in 5 of 7, 5 of 10, 7 of 12 and 6 of 12 cases; in the others no such question was asked. So the picker gets there, but often on the second try. Nobody checked how often "where to look" was right.

Code picks the question: it tries every value the notices name for each field and takes the field that leaves the fewest versions standing.

## What went wrong

- **Set 4, harmful.** Seabreeze heater, code 0716. The notice says "ending in 5 or 6". The rules have no "ends with", so the agent said outside.
- **Set 4, wrong.** Tonka truck, code 19024. The right notice was correctly ruled out, then a 1999 notice for other Tonka trucks matched on the name alone.
- **Set 4, set aside.** Toysmith wand, code 12/18/373. The notice's own mix of month, year and factory number could not be read.
- **Set 3, right by luck.** The Thule stroller was called outside because the model list "11000001-5" was read as one code. The date was never asked. A recalled 11000003 would have been called outside too. Fixed after the run.
- **Set 3, four set aside.** Rows left out of a long table (Jeep), a web address taken as "only the maker can tell" (KitchenAid), an ambiguous day and month (Cadet), a second notice for the same brand that could not be settled (A. O. Smith).
- **Set 1.** Most misses came from the small model discarding the right notice, or misreading ranges.
- The model does not read a notice the same way twice, even at temperature 0. One notice gave three different sets of rules in three tries. Each set was run once, so a case or two either way is noise.

Set 3 was frozen without first reading every other notice for each brand. One was checked afterwards: notice 19029 also covers A. O. Smith, with serials 1115 to 1631, so 1810 is outside both and the answer stands. Some notices in sets 2 to 4 had been skimmed while choosing cases, before the code was finished.

## What this led to

The design that ships, tested on set 5 above:

1. Keep the question picker and the "where to look" quote.
2. Let the reasoning model give the verdict once the answers are in, with the passage it rests on.
3. Give code a veto, not the vote. The recall number must exist and the passage must be word for word in the notice. If code can read the numbers and disagrees, the answer becomes "can't tell, set aside".

A match can still rest on a product name alone when another notice fits the item better. The volunteer picking from pictures is the only guard against that.

## Cost

About $2.55 of Bedrock use for everything in this older part, from CloudWatch token counts (Nova 2 Lite 1.64M in and 0.18M out, Ergo 0.05M in, 0.15M cache writes and 0.43M out) and the Sydney price list. Ergo cache writes are $1.25 per 1M. The Ergo prices are listed for Bedrock's "mantle" endpoint, and we assume the same for the calls made here. The counts cover the whole AWS account for that evening, so they may include other use of the same two models.

On set 4 the agent cost about 2.3 cents an item, and the reasoning model with the whole label about 0.2 cents. With notices already read once, 12 set 3 items took 4 min 13 s, about 21 s each. The project's limit is $3 in total.

## Prior art, checked 23 December 2026

| Project | What it does | What it does not do |
|---|---|---|
| [Recall Relay](https://github.com/SarthakRH/recall-relay) | Matches a shop's stock list to CPSC notices and records the review. Can ask for missing details. | Start from an unlabelled item in someone's hands |
| [RecallZero](https://github.com/vivekyarra/RecallZero) | Starts from a receipt, matches exact model in code, follows the remedy through | Work without a receipt |
| [RecallBridge](https://github.com/gokul-debugger/recallbridge) | Search and watchlist, with rules that explain a match | Ask the next question |
| [RecallCheck](https://github.com/FionaMich/recallcheck) | **Same competition, already live, #social-good.** Medicine recalls, matching in code, alerts checked word by word | Household goods, or items with no known code |

"Matching in code" and "quotes checked word for word" are therefore not new, and RecallCheck already says both to the same judges. What none of the four READMEs describe is starting from a plain description of a donated item and working out the one thing to look for next.

GitHub searches for other entries to this competition, by name, description and README, found no thrift or donation recall checker. The README search returned 279 repos, filtered by words in their names and descriptions only. The AWS Builder Center site was not searched, and entries that are private or do not name the competition would not show up.
