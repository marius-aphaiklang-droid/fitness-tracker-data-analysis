# Hand a decision to a second reviewer

Use Node 24 and the installation step in the [README](README.md). The following commands run locally. Use a fresh output name for each review and extraction.

## One numeric record

Use [finish.json](examples/finish.json) for a correction, or [hold.json](examples/hold.json) for a missing observation. The example below has a duplicate chip read two seconds after the first crossing. The chip filter discards that echo. The overlapping stoppages require a separate interval calculation.

```sh
node scripts/handoff.mjs create examples/finish.json finish.review.json
node scripts/handoff.mjs verify finish.review.json c1e28af9b18292a204ed99186179acbc749e66bfae10511f020ae52516529170
node scripts/handoff.mjs extract finish.review.json proof
npx --no-install knolo receipt verify proof/receipt.json --pack proof/input.v5
npx --no-install knolo receipt cite proof/receipt.json --pack proof/input.v5
```

The expected input hash above applies to that specific example. A new query can have a different timestamp and bundle digest. For a different race, obtain the input hash independently. Omit the final hash argument to check internal consistency only. The browser and CLI accept each other's review files.

### Agent contract

Read JSON on stdout only on exit 0. `comparison.verdict` is one of the following.

| Verdict | Interpretation |
| --- | --- |
| `match` | The proposed time matches the calculation. |
| `correct` | Add the signed `delta` to the proposal to get `net`. A positive delta means the proposal was too fast. |
| `hold` | Escalate the reason in `code` to a human. No net time is issued. |

An invalid proof, different expected hash, modified decision or malformed file exits nonzero with no decision on stdout. The `pinned` flag refers to the optional input hash. The rule image always has a separate pin.

In version 1.3, `ruleIds` and `rules` list the applicable rule IDs and their verified evidence in the same order. The first entry gives the main reason. The handoff CLI keeps `rule` as a shorthand for `rules[0]`. The example CLI keeps `evidence` for the source of the original example. A hold only reports decisions reached before scoring stopped. The receiver derives this list locally, so existing version 1.2 review files still work.

For example, in the offline viewer enter chip reads `100, 103`, marshal read `200`, pauses `110-150, 140-180`, start 0, finish 300 and penalty 15. The 103 s echo is ignored. The marshal supplies the missing crossing. All three legs last 100 s. The two pauses remove 70 seconds in total. The clock gives **245 s**. Each of the five rules has a separate receipt in the evidence panel.

The create command accepts exactly `input` and `proposed`. Use integer seconds. Required timing fields are `start`, `turns` (array) and `finish`. Optional fields are `backups` (array), `neutral` (array of half-open pairs) and `penalty`. Each list has at most 32 items. A proposal ranges from 0 to 90000. The transport accepts readings from −86400 to 172800 so bad clocks can be explicitly held. The event clock itself runs from 0 through 86400. Extra fields are rejected. Review JSON is limited to 64 KiB. Numeric readings are visible to anyone with the file.

### How replay works

1. [Input proof](input-proof.mjs) puts the canonical readings, proposal and rule state root in one V5 chunk. Knolo Core queries `FROM chunk LIMIT 1` and evaluates the reader policy. The [review file](handoff.mjs) preserves the portable receipt as JSON text, so reordering outer keys leaves its original serialization intact.
2. The receiver checks the exact rule pin and six query receipts supplied by its local installation. It verifies the input query against the carried image, requires the complete chunk and independently reconstructs the allowed single-record format. The supplied decision never enters the calculation.
3. [Scoring](judge.mjs) and a separate [coverage sweep](intervals.mjs) must agree on the time deduction. The code implements the rules. The receipt alone cannot prove the arithmetic or truth of real-world observations. A replacement file can be internally consistent, which is why an independent input hash matters.

## Original pack examples

```sh
node scripts/review.mjs --claim neutral 1 235
node scripts/review.mjs --claim recovery 2 320
node scripts/review.mjs --json
npx --no-install knolo receipt verify pack/race.receipt.json --pack pack/race.v5
npx --no-install knolo receipt cite pack/race.receipt.json --pack pack/race.v5
```

The embedded examples are read directly from authorized chunk bytes, with half-open byte ranges. The source cases are only needed to rebuild the pack and cross-check the tests.

| Card | MCP query | Decision |
| --- | --- | --- |
| neutral | overlapping stoppages | Deduct the union of approved pauses. |
| recovery | missing crossing marshal | Fill one gap with one independent backup. |
| minimum | minimum leg boundary | Hold a 59-second leg even if there is a penalty. |
| echo | echo anchor | Compare a repeated read to the last retained crossing. |
| conflict | conflicting evidence | Hold extra or ambiguous crossings. |
| clock | clock rollover | Refuse backward time. |

Rebuild the offline HTML with `npm run viewer`. The original overlap receipt keeps its synthetic caller so the public citation is unchanged. All five other shipped rule receipts and newly created input proofs omit caller identity.
