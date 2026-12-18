# Same Bib

**All five receipts verify. Two runners can still go to the wrong desk.**

Two fictional events both issue bib `041`. A host that pairs replies by arrival order or by bib alone can send a junior relay captain to the marathon desk a day late. Same Bib checks each reply against the original question before releasing the batch.

[Download the offline demo](demo/Review.html?raw=true) · [Five verification and citation reports](proof/reports.json) · [Image pin](proof/pin.json) · [Python client](batch.py)

Open the saved HTML file and select **Swap assignments**. The five receipts still verify individually. The batch fails and both quotes disappear. **Restore assignments** puts the requests back while the replies remain in reverse order.

## Expected results

| Bib | Search | Outcome |
| --- | --- | --- |
| 041 | junior relay | [West gate on Saturday](rules/relay.md) |
| 041 | city marathon | [East hall on Sunday](rules/marathon.md) |
| 042 | shuttle parking | No match. Check another source. |
| 043 | relay lockers | Partial match. A relay notice says nothing about lockers. |
| 044 | bib pickup | Ambiguous. Both notices match. |

Only a single complete, authorized match yields a quote. A partial, ambiguous or empty search yields a status. A broken proof or a wrong assignment stops the entire batch.

## Try the shipped evidence

Run from `same-bib/` with Node.js 24 and npm. Installation needs the registry or a populated cache. Everything below runs locally after setup.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run demo
npm test
npm run verify
npm run check-viewer
```

The [tests](replay.test.mjs) try every arrival order and every assignment of the five distinct queries. All 120 arrival orders must give identical results. Only one assignment of receipt to request is correct. All 119 others must fail.

[Verification](verify.mjs) rebuilds the two notices with Knolo Box in a temporary directory. It requires byte-for-byte equality with [pickup.v5](proof/pickup.v5), runs the official CLI on all five bundles and checks their exact citations against [reports.json](proof/reports.json). To inspect the first one by hand, run

```sh
npx --no-install knolo receipt verify proof/row-0.json --pack proof/pickup.v5
npx --no-install knolo receipt cite proof/row-0.json --pack proof/pickup.v5
```

| Image field | Expected value |
| --- | --- |
| SHA-256 | `25d516ddd7b83fe3132d66ef909da3459067805890f522cc827580c6bd4112f0` |
| stateRoot | `sha256-a8084fe9f045d1fa00bab4ef282c798e30392daabc90579560e742bdd45a31b7` |

## Try a new batch with the MCP Python SDK

Use a Python 3.11+ virtual environment and the Node installation above. Choose a new filename for each run. The first command installs the SDK. The demo needs no model, API key or network service.

```sh
python -m pip install -r requirements.txt
python batch.py --save race.batch.json
python batch.py --replay race.batch.json
python -m unittest -v
```

1. [batch.py](batch.py) sends five concurrent searches through one local MCP session. The client keeps the request position with each call. It disconnects before exporting caller-redacted query receipts. The JSON envelopes preserve the CLI receipt bytes.
2. The receiver supplies its own [requests](rows.json), image and pin. Only the envelopes travel. For a second-machine check, copy the batch to an independent installation of this revision and run the replay command there.
3. [replay.mjs](replay.mjs) checks the receipt, principal, image, query text, plan and returned chunk ranges. It takes quotes directly from the locally mounted image. [The tests](test_batch.py) delete the sender's files before the second reader checks the batch.

The browser uses this same reader with the five published replies. Regenerate the HTML with `node build-viewer.mjs`. New searches can have different timestamps, IDs and bundle hashes.

## Scope and reuse

The example handles small batches of simple lowercase terms with a two-hit limit. Adapt the receiver's plan check if you use a different search grammar. Keep request lists and pins independent of the sender. Identical queries about different people need a separate identity check. This example establishes neither a runner's identity nor the truth of a notice. Redaction leaves the search text visible. Use synthetic data when sharing test files.

Original fictional notices and code for [Knolo #294](https://github.com/HiveForensics-AI/knolo-core/issues/294), prepared and tested with OpenAI Codex. [Apache-2.0](LICENSE) applies to this folder. The offline viewer includes a minified copy of [Knolo Core](viewer/NOTICE). The workflow follows the upstream [pack sharing](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) and [portable receipt](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) guides.
