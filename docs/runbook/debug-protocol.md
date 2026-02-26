# Debug Protocol (Structured Logging)

For agent and human debugging. Use structured logs instead of copy-pasting console output.

## Start the server

```bash
bun packages/debug/src/server.ts &
```

## Instrument renderer code

No import needed; fails silently if server is down:

```js
fetch('http://localhost:7799/log',{
  method:'POST',
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({tag:'TAG',msg:'MESSAGE',data:{},ts:Date.now()})
}).catch(()=>{});
```

## Read logs

Read `.debug/logs.ndjson` — each line is a JSON object with `tag`, `msg`, `data`, `ts`.

## Clear logs

```bash
curl -X DELETE http://localhost:7799/logs
```

## Workflow

1. Hypothesize
2. Instrument
3. User reproduces
4. Read logs
5. Fix with evidence
6. Verify
7. Remove instrumentation
