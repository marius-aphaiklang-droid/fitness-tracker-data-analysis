"""Run a batch over one MCP session and replay it with the server disconnected."""

import argparse
import asyncio
import json
import re
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

HERE = Path(__file__).resolve().parent
PACKAGES = HERE / "node_modules" / "@knolo"
ROWS = json.loads((HERE / "rows.json").read_bytes())


def node(script, *args, payload=None):
    return subprocess.run(
        ["node", script, *args],
        input=payload.encode("utf-8") if payload else None,
        capture_output=True,
        check=True,
        timeout=30,
    ).stdout.decode("utf-8")


def prepare(directory):
    fixture = HERE / "prepare.mjs"
    return Path(node(fixture, directory).strip())


async def search(config, rows):
    """Keep the input position with the call, independent of label and arrival order."""
    server = StdioServerParameters(
        command="node",
        args=[str(PACKAGES / "mcp/bin/knolo-mcp.mjs"), "--config", str(Path(config).resolve())],
    )

    async def lookup(position, query):
        response = await session.call_tool(
            "knolo_search", {"imageIds": ["pickup"], "query": query, "limit": 2}
        )
        if response.isError or not response.structuredContent:
            raise ValueError(f"Search failed at position {position}")
        # The excerpt is only a preview. Read the text from the pinned image later.
        (receipt,) = response.structuredContent["receipts"]
        receipt_id = receipt["receiptId"]
        if not re.fullmatch(r"qr_[0-9a-f]{24}", receipt_id):
            raise ValueError("Expected a query receipt")
        return position, receipt_id

    async with asyncio.timeout(30), stdio_client(server) as (reader, writer):
        async with ClientSession(reader, writer) as session:
            await session.initialize()
            async with asyncio.TaskGroup() as group:
                tasks = [
                    group.create_task(lookup(i, query))
                    for i, (_, query) in enumerate(rows)
                ]
                return [await task for task in asyncio.as_completed(tasks)]


def export_receipts(config, replies):
    cli = PACKAGES / "cli/bin/knolo.mjs"
    for position, receipt_id in replies:
        raw = node(cli, "receipt", "export", receipt_id, "--config", config, "--redact")
        yield {"position": position, "receiptId": receipt_id, "receiptJson": raw}


def replay(mount, rows, evidence):
    """The receiver supplies the pin, local image path and original requests."""
    data = json.dumps({"rows": rows, "evidence": list(evidence)})
    pin = json.dumps({k: mount[k] for k in ("sha256", "stateRoot", "principal", "id")})
    return json.loads(node(HERE / "reader.mjs", mount["path"], pin, payload=data))


def read_batch(path):
    with path.open("rb") as source:
        data = source.read(65537)
    if len(data) > 65536:
        raise ValueError("Expected at most 64 KiB")
    packets = json.loads(data)
    keys = {"position", "receiptId", "receiptJson"}
    if not isinstance(packets, list) or any(
        not isinstance(p, dict) or set(p) != keys or not isinstance(p["receiptJson"], str)
        for p in packets
    ):
        raise ValueError("Expected a list of reply envelopes")
    return packets


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--save", type=Path, help="Save a fresh batch to a new file")
    action.add_argument("--replay", type=Path, help="Check a saved batch with no MCP session")
    args = parser.parse_args()
    if args.replay:
        # File senders cannot select the receiver's image, pin or questions.
        mount = json.loads((HERE / "proof/pin.json").read_bytes())
        mount["path"] = HERE / "proof/pickup.v5"
        result = replay(mount, ROWS, read_batch(args.replay))
    else:
        with TemporaryDirectory(prefix="knolo batch ") as directory:
            config = prepare(directory)
            (mount,) = json.loads(config.read_bytes())["mounts"]
            replies = asyncio.run(search(config, ROWS))
            proofs = list(export_receipts(config, replies))
            result = replay(mount, ROWS, proofs)
            if args.save:
                with args.save.open("x", encoding="utf-8") as output:
                    json.dump(proofs, output, indent=2)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        print("Batch rejected. Check the input, proof files and output path.", file=sys.stderr)
        sys.exit(1)
