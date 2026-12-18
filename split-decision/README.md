# Split Decision

Two stoppages last 40 seconds each but overlap by 10. Which time should a results desk post for a 300-second finish with a 15-second penalty? The race clock loses 70 seconds, so the answer is **245 seconds**. The portable receipt lets another reviewer check which version of that rule the search actually returned.

This is a fictional three-leg race for testing timing software and retrieval agents. It uses two intermediate crossings. All data is synthetic. No athlete files, model, service account or race federation rules are involved.

## Run from this folder

Use Node.js 24 and npm. The first command installs the locked packages. The rest run offline.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run verify
```

The verifier builds six rule cards from [cases.json](cases.json) using knolo-box, exports only the skills image, checks the pin, and mounts it in a fresh temporary directory. It starts @knolo/mcp over stdio, tests six top hits and a no-hit query, exports the overlap receipt, and independently verifies and cites both the new and shipped receipts. It checks that changing the query or flipping one byte in the image fails verification and produces no citation. Temporary files are removed on exit. A fresh receipt has its own timestamp and ID.

## Check just the shipped proof

```sh
npx --no-install knolo receipt verify pack/race.receipt.json --pack pack/race.v5
npx --no-install knolo receipt cite pack/race.receipt.json --pack pack/race.v5
```

- SHA-256 `75151fe3ce93432eac1bc1f25983bd22dddb278c072b59105e46f369a15ba373`
- stateRoot `sha256-1173d65bb22621606ca6776da659a1b820ccc18bcd6e8c7b313d23b503df6a76`
- [Query receipt](pack/race.receipt.json) · [Verification output](pack/verify.json) · [Citation output](pack/cite.json) · [Reader policy](pack/policy.json)

The receipt checks integrity, query replay and authorization. It cannot establish that a sensor was accurate, that a marshal signed a log or that a particular result is correct. The arithmetic is tested separately.

## Use in a timing review

| Search phrase | Decision to check |
| --- | --- |
| echo anchor | Whether a repeated read should be suppressed |
| missing crossing marshal | When a single independent backup can fill a gap |
| minimum leg boundary | Why 59 seconds triggers review and 60 passes |
| overlapping stoppages | How to deduct the union of intervals |
| conflicting evidence | When to withhold a time for human review |
| clock rollover | What to reject before any arithmetic |

```js
import { judge } from './judge.mjs';

const race = {start:0, turns:[100,200], finish:300, neutral:[[110,150],[140,180]], penalty:15};
console.log(judge(race).net); // 245
console.log(judge({...race, turns:[100]})); // {status:'hold', code:'missing_backup'}
```

Inputs are whole seconds on one race clock (0 through 86400). Send raw ordered reads as `turns`. Optional `backups` are independent observations, `neutral` holds approved half-open intervals, and `penalty` is a single 0–3600 second addition. A hold omits the net time. Keep the original evidence for review. To adapt this to a different event, edit the cards and scoring logic together, run the unit tests, then run `node scripts/verify.mjs --record` in a separate copy with an empty pack directory and update the published pin.

Based on the upstream [sharing guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) and [portable receipts](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md). Prepared and locally tested with OpenAI Codex for [Knolo challenge #294, lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294). The original code, cases, documentation and image in this folder are licensed under [Apache-2.0](LICENSE).
