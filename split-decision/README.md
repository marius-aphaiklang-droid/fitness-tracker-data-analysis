# Split Decision

**The receipt verifies. Is 235 seconds the right finish time?** Two 40-second stoppages overlap from 140 to 150. The timing desk must deduct 70 seconds from 300 and add a 15-second penalty. The proposed time is 10 seconds too fast. The correct result is **245 seconds (04:05)**.

This offline example lets an agent or a second reviewer challenge a proposed answer against the exact bytes a Knolo search returned. Six rule cards cover 18 fictional race records. All data is synthetic.

![The viewer explains why 235 seconds is 10 seconds too fast](viewer/preview.png)

## Try it

Run from this folder on Node.js 24. Only the first command needs a network connection.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node scripts/review.mjs --claim neutral 1 235
node scripts/review.mjs --claim recovery 2 320
npm run viewer
```

The first comparison returns `{"verdict":"correct","net":245,"delta":10}` (add 10 seconds). The second returns `{"verdict":"hold","code":"missing_backup"}` and withholds a time. Open **Split-Decision.html** locally to try all 18 records, inspect overlaps and flip one byte in a temporary copy. The single file runs the verifier and scorer in the browser with no remote requests.

For agent use, run `node scripts/review.mjs --json` or `--claim CARD EXAMPLE SECONDS`. Each card has examples 1–3. Times are whole seconds. The output includes the receipt ID, object ID, source path and exact half-open input byte range within the returned chunk. A proof error stops the reader before it emits decisions. A valid record can still require human review.

| Card | Search phrase | What can go wrong |
| --- | --- | --- |
| neutral | overlapping stoppages | Two clocks deduct the same second twice |
| recovery | missing crossing marshal | An estimated split replaces missing evidence |
| minimum | minimum leg boundary | A penalty masks a 59-second leg |
| echo | echo anchor | A discarded echo starts a new suppression window |
| conflict | conflicting evidence | A spare marshal reading is silently discarded |
| clock | clock rollover | Backward time is treated as a new day |

## What the reader checks

1. [Review code](review.mjs) replays authorization against the pinned image, requires the intended query and one full returned card, then extracts the JSON inputs from the authorized chunk. It runs without the editable [source cases](cases.json).
2. [Scoring](judge.mjs) calculates the result before looking at the example answer. An independent [endpoint sweep](intervals.mjs) counts coverage and checks the deduction. Tests compare that sweep with a second-by-second reference over 3,375 combinations.
3. A receipt checks retrieval integrity. A trusted pin, scoring code and reliable observations are separate assumptions. The viewer cannot authenticate a marshal, a physical sensor or the file's publisher.

## Reproduce the proof

```sh
npm test
npm run verify
npx --no-install knolo receipt verify pack/race.receipt.json --pack pack/race.v5
npx --no-install knolo receipt cite pack/race.receipt.json --pack pack/race.v5
```

The verifier rebuilds the skills image with knolo-box, mounts it via @knolo/mcp over stdio, checks six queries and a miss, and exports six fresh caller-redacted receipts. It verifies and cites both the fresh and shipped sets and compares their decisions. It also rejects an altered query and image. The original overlap receipt retains its synthetic caller so its published citation stays stable.

- SHA-256 `75151fe3ce93432eac1bc1f25983bd22dddb278c072b59105e46f369a15ba373`
- stateRoot `sha256-1173d65bb22621606ca6776da659a1b820ccc18bcd6e8c7b313d23b503df6a76`
- [Image and receipts](pack/) · [Verify](pack/verify.json) · [Cite](pack/cite.json) · [Reader policy](pack/policy.json)

[Apache-2.0](LICENSE) covers the contribution in this folder. The offline viewer includes [Knolo Core](viewer/NOTICE). Prepared and tested with OpenAI Codex for [Knolo #294, lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294) using the upstream [sharing](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) and [receipt](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) guides.
