"""Calls DevPulse methods through the gateways' MCP endpoints, for the data-loading scripts."""
import json
import urllib.request

ENGINE = "http://localhost:80/mcp"
ORCHESTRATOR = "http://localhost:81/mcp"


def rpc(url, payload, session=None):
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
    if session:
        headers["Mcp-Session-Id"] = session
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers=headers)
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.headers.get("Mcp-Session-Id"), json.load(resp)


def connect(url):
    session, _ = rpc(url, {"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {
        "protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "devpulse-scripts", "version": "1"}}})

    def call(tool, **args):
        _, body = rpc(url, {"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                            "params": {"name": tool, "arguments": args}}, session)
        text = body.get("result", {}).get("content", [{}])[0].get("text", body)
        print(f"{tool}: {str(text).strip(chr(34))[:90]}")
    return call
