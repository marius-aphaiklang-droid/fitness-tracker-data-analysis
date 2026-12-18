# Split Decision

**A query can verify while the proposed answer is wrong.** A timing desk reports 235 seconds. Its two 40-second stoppages overlap by ten seconds. On a 300-second clock with a 15-second penalty, a second reviewer can reproduce **300 − 70 + 15 = 245 seconds** and show exactly where the extra deduction came from.

[Download the offline viewer](demo/Review.html?raw=true) · [Example review file](demo/finish.review.json?raw=true) · [Agent and CLI guide](GUIDE.md)

## Try it in one minute

1. Download **Review.html**, then open the saved file in a current browser. The viewer needs no server or account.
2. Choose **Edit times**. Change the pauses to `110-150, 150-190`. Select **Calculate time**. The clock now reads **03:55** because the overlap is gone.
3. Select **Save review file**. In a fresh copy of the viewer choose **Open review** and replay the JSON. To check it is the same input, supply the SHA-256 from the first reviewer separately.
4. Try deleting the second chip reading with no marshal backup. The result goes on **HOLD**. The proof still verifies.

![Timing desk showing overlapping pauses and a ten-second correction](viewer/preview.png)

## What travels

The review file carries a small Knolo V5 image for the numeric input, proposed time and rule version, a caller-redacted query receipt, and the proposed verdict. A second reader verifies the input and six rule receipts, then reruns the calculation. A changed verdict is rejected. No network request or identity field is needed.

The six published rule receipts come from the read-only MCP server. The additional input receipt uses a local Knolo Core query. Both can be verified and cited by the standard CLI. The rules are fictional. A receipt checks retrieval and authorization. The separate input hash can identify a particular record, but cannot authenticate the sensor or sender.

## Reproduce locally

Run from this folder with Node.js 24. Only installation needs registry access.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node scripts/handoff.mjs verify demo/finish.review.json
npm test
npm run verify
npm run check-demo
```

The suite includes 18 end-to-end records and an independent interval sweep checked against a second-by-second reference across 3,375 combinations. The integration check rebuilds the original pack, mounts it over MCP, verifies and cites fresh and shipped receipts and rejects changed evidence. The last command checks the bundled viewer against a fresh build.

## Rule image pin

- SHA-256 `75151fe3ce93432eac1bc1f25983bd22dddb278c072b59105e46f369a15ba373`
- stateRoot `sha256-1173d65bb22621606ca6776da659a1b820ccc18bcd6e8c7b313d23b503df6a76`
- [Image and receipts](pack/) · [Verification output](pack/verify.json) · [Citation output](pack/cite.json) · [Reader policy](pack/policy.json)

[Apache-2.0](LICENSE) covers this contribution. The viewer bundles [Knolo Core](viewer/NOTICE). Prepared and tested with OpenAI Codex for [Knolo #294, lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294) using the upstream [sharing](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) and [receipt](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) guides.
