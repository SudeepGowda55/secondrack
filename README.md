# Secondrack

**Check a donation before it goes on the rack.** Say what someone just left at your thrift shop. Secondrack finds the recall notice, tells you where to look on the item, asks for one number, and answers with the notice quoted and linked.

**[Open the app](https://preview-3xuc--secondrack.amplify.app)**. No sign-in. Tap "Check this stroller" to try a real recall without typing.

Then one that catches people out: search `steamer for clothes black+decker`, tap the November 2022 notice, and enter `230ZJ`. That code is outside the 2022 recall, and the app points to the 2024 notice that recalls them all. Enter `HGS011` there.

![Five steps on a phone: the start, where to look, the answer, the tag and the shelf, then a search](docs/screens-phone.jpg)

## Who it is for

The volunteer at the donation table of a thrift or charity shop. They have a phone, a queue of bags, and an item with no box, no receipt and often no name they know.

Today they can search cpsc.gov, if they know the brand and the exact model, then read a long notice to find which lot numbers count. Two strollers can look the same and only one be recalled.

## Why it matters

- US law bars selling a product under a recall the public was told about ([15 U.S.C. 2068(a)(2)(B)](https://www.law.cornell.edu/uscode/text/15/2068)).
- CPSC says its rules cover "[thrift stores, consignment stores, charities](https://www.cpsc.gov/Business--Manufacturing/Business-Education/ResaleThrift-Stores-Information-Center), and individuals holding yard sales and flea markets".
- Big shops with stock systems still get it wrong. CPSC charged that TJX sold "at least 1,205 units of 21 different recalled consumer products", and that 960 of them "posed a risk of infant fatalities". TJX paid $13 million to settle, without admitting a knowing violation ([Federal Register, 2022](https://www.govinfo.gov/content/pkg/FR-2022-08-05/html/2022-16816.htm)).
- In 1999 CPSC's chair said its study found recalled, banned or substandard items in "[almost 70 percent of thrift stores](https://www.cbsnews.com/news/danger-lurking-in-thrift-shop)". That is old, and not only about recalls. We found no newer US figure.

## How it works

1. **Find.** Code searches 10,144 CPSC notices, plus any published since, and shows pictures. You tap the closest.
2. **Look.** Code reads that notice for the label fact that limits the recall, and shows the notice's own sentence about where it is printed.
3. **Answer.** One Amazon Bedrock call reads that one notice against the label facts you typed. Your description of the item is not sent. It has to point at a passage and at the number it used.
4. **Object.** Code checks the passage is in the notice word for word, and that any range it can read agrees. If not, the answer becomes "can't tell, set it aside". Code can lower an answer. It can never raise one.
5. **Look again.** Recalls get widened. If the item is outside one notice, and another on your list is for the same product or prints the number you read, the app puts that notice first. No model is used.
6. **Tag.** Print it or copy the recall number. The item goes on your shop's shelf with the reason, and the next shift opens it by link or QR code.

The model never writes to the screen. Every verdict is a fixed sentence in [`src/ui/words.ts`](src/ui/words.ts), next to a quote from the notice.

There are three verdicts: it matches, can't tell, and outside this notice's range. **None of them says an item is safe.**

## Results

A set of twelve cases, frozen with its answers before any model saw it, and run once:

| | |
|---|---|
| Right notice and right answer | 11 of 12 |
| Recalled items called outside or not found | 0 |
| First question asked for the fact that decides | 10 of 12 |
| Model calls, cost | 14 calls, $0.039, about 0.3 cents an item |

The miss: the model ran out of room and gave no answer. The app shows that as "can't tell".

Twelve is a small set. The notices are real, but the items and labels were made up, and the test always tapped the right picture. Since that run, two things changed: the model no longer sees the description, and it has room for 4,000 tokens instead of 2,000. The twelve were not run again. An earlier design, where a model turned notices into rules for code to apply, once called a recalled heater "outside". It was dropped. All runs, misses and limits: [docs/results.md](docs/results.md).

## Real life

- **On a phone, at a table.** Built at 390 px first. It is a web page, so there is nothing to install.
- **Bad signal.** After one visit it opens with none. The practice item works, and anything you set aside waits on the phone and joins the shelf when signal returns. A new check needs signal.
- **The label is gone.** Say so. It tries one more place on the item, then says set it aside. That costs nothing.
- **Nobody else in the shop uses it.** The tag works alone: print it, or copy the recall number onto a sticky note. The shelf starts with the first item one person sets aside.
- **CPSC is down.** You are told, with the date of the saved notices.
- **The model is down, or the day's allowance is spent.** You get the notice's own words and compare by eye.

**What a chatbot doesn't do here:** it shows the exact words of the notice it relied on, checked by code, and leaves a tag and a list for the next shift.

## Limits

- US consumer products only. Not cars, car seats, food, medicine or medical devices.
- It can't see the item. Tap the wrong picture and the answer is about the wrong notice.
- For about one notice in four (2,701 of 10,144) the app finds no sentence about where to look. It says so and suggests the usual places.
- Some notices are too hard for the model. An IKEA MALM chest, with its date stamp and name both given, still got no answer with four times the original room. The app shows that as "can't tell, set it aside", and keeps it for a day so a retry is free.
- No shop has used it yet.
- Anyone with a shelf's link can read it and add to it. Links have 16 random characters. Don't put private things in an item's name.
- The visitor cap counts by network address, so everyone on one shop's wifi shares it.
- `npm audit` flags `better-auth`, a sign-in library that comes with Amplify's client. This app has no sign-in and its sign-up endpoint is off.

## Who would pay

Not a single small shop. The likely buyer is an organisation that runs many: a charity's retail arm, or a thrift franchise, that has to show its shops screen donations. They would pay per shop per month for the shared shelf, a record of what was checked, and their own wording on the tag. This is a guess until one says yes.

## Roadmap

1. Sit with volunteers at one shop for a week, and fix what slows them down.
2. Read the label from a photo, with the volunteer confirming the number.
3. Vehicle parts and car seats (NHTSA), then Canada and the EU.
4. One view across all of an organisation's shelves.

## Cost to run

The app runs on Amplify's free Basic plan, so the model is the only paid part: about 0.3 cents an item, and up to 1.3 cents when it runs out of room. A label already checked against a notice is free for everyone after that. Going over a free allowance pauses the app rather than billing it. A first morning of building and testing used about 21 seconds of the plan's 5 hours of server time, and 9 MB of its 1 GB of storage. After two hours of building and testing, the database had used 0.43 of its 100 monthly hours. Over the next 6.4 quiet hours it used 0.40 more, a pace of about 45 hours a month. If the database does pause, the practice item, search and "compare it by eye" still work. The shelf and live answers don't. The public demo stops itself at 25 model calls a day, 8 per visitor a day, and $0.30 in total, counted in the database before each call. When the count can't be read, no call is made.

## Run it

Needs Node 22.18 or later.

```
npm install
npm run dev
```

Search, questions and the practice item work with no account. For live answers and the shelf, set `AMPLIFY_BACKEND_URL`, `BEDROCK_REGION` and `BEDROCK_MODEL_ID`, and use AWS credentials that can reach them. `npm run check` runs the checks on the deciding code.

| | |
|---|---|
| `src/core/` | Search, question, prompt, and the code that can object |
| `server/` | The API: caps, stored answers, shelves, fresh notices |
| `src/ui/` | The screens. The clothes rail is `rack.ts`, plain WebGL2 |
| `migrations/` | Tables and the function that holds the spending caps |
| `data/`, `docs/runs/` | Frozen cases and raw runs |

How Amplify is used, and proof of the Agent Toolkit skill: [docs/built-with-amplify-skill.md](docs/built-with-amplify-skill.md).

## Licence and sources

Code: [MIT](LICENSE). Recall notices and the stroller photo: US Consumer Product Safety Commission, through its [public recall API](https://www.cpsc.gov/Recalls/CPSC-Recalls-Application-Program-Interface-API-Information). Fonts: Sofia Sans, SIL Open Font License. The Amplify skill in `.claude/skills/` is Apache 2.0.

Secondrack is not run or endorsed by CPSC.
