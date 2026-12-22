# Does the agent beat a search and one model call?

Partly. When both start from what a volunteer would type, the agent answers far more items, because it asks for the number that decides. When the rival is handed the whole label, the agent loses, and a reasoning model with the whole label got every case right.

So the useful part is **choosing the question**. The part that turns a notice into rules and compares in code is not more accurate than the model it was meant to police.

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

The agent asked for the field that decides in 5, 7, 11 and 12 of 12 cases, with 1.3, 1.8, 2.1 and 2.7 questions per case. Code picks the question: it tries every value the notices name for each field and takes the field that leaves the fewest versions standing.

## What went wrong

- **Set 4, harmful.** Seabreeze heater, code 0716. The notice says "ending in 5 or 6". The rules have no "ends with", so the agent said outside.
- **Set 4, wrong.** Tonka truck, code 19024. The right notice was correctly ruled out, then a 1999 notice for other Tonka trucks matched on the name alone.
- **Set 4, set aside.** Toysmith wand, code 12/18/373. The notice's own mix of month, year and factory number could not be read.
- **Set 3, right by luck.** The Thule stroller was called outside because the model list "11000001-5" was read as one code. The date was never asked. A recalled 11000003 would have been called outside too. Fixed after the run.
- **Set 3, four set aside.** Rows left out of a long table (Jeep), a web address taken as "only the maker can tell" (KitchenAid), an ambiguous day and month (Cadet), a second notice for the same brand that could not be settled (A. O. Smith).
- **Set 1.** Most misses came from the small model discarding the right notice, or misreading ranges.
- The model does not read a notice the same way twice, even at temperature 0. One notice gave three different sets of rules in three tries. Each set was run once, so a case or two either way is noise.

Set 3 was frozen without first reading every other notice for each brand. One was checked afterwards: notice 19029 also covers A. O. Smith, with serials 1115 to 1631, so 1810 is outside both and the answer stands. Some notices in sets 2 to 4 had been skimmed while choosing cases, before the code was finished.

## What this supports next

Not tested yet:

1. Keep the question picker and the "where to look" quote.
2. Let the reasoning model give the verdict once the answers are in, with the passage it rests on.
3. Give code a veto, not the vote. The recall number must exist and the passage must be word for word in the notice. If code can read the numbers and disagrees, the answer becomes "can't tell, set aside".

This needs a fresh frozen set before anyone claims it works. A match must also never rest on a product name alone when another notice fits the item better.

## Cost

About $2.55 of Bedrock use for everything here, from CloudWatch token counts (Nova 2 Lite 1.64M in and 0.18M out, Ergo 0.05M in, 0.15M cache writes and 0.43M out) and the Sydney price list. The cache-write price is assumed to be 1.25 times input. The counts cover the whole AWS account for that evening, so they may include other use of the same two models.

## Prior art, checked 23 December 2026

| Project | What it does | What it does not do |
|---|---|---|
| [Recall Relay](https://github.com/SarthakRH/recall-relay) | Matches a shop's stock list to CPSC notices and records the review. Can ask for missing details. | Start from an unlabelled item in someone's hands |
| [RecallZero](https://github.com/vivekyarra/RecallZero) | Starts from a receipt, matches exact model in code, follows the remedy through | Work without a receipt |
| [RecallBridge](https://github.com/gokul-debugger/recallbridge) | Search and watchlist, with rules that explain a match | Ask the next question |
| [RecallCheck](https://github.com/FionaMich/recallcheck) | **Same competition, already live, #social-good.** Medicine recalls, matching in code, alerts checked word by word | Household goods, or items with no known code |

"Matching in code" and "quotes checked word for word" are therefore not new, and RecallCheck already says both to the same judges. What none of the four READMEs describe is starting from a plain description of a donated item and working out the one thing to look for next.

GitHub searches for other entries to this competition found no thrift or donation recall checker. Entries that are private, or do not name the competition, would not show up.
