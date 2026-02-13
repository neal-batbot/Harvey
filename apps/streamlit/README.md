# Harvey Streamlit Tester

Quick UI to test Harvey OpenAI-compatible API.

## 1) Install dependencies

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey/apps/streamlit
python3 -m pip install -r requirements.txt
```

## 2) Start Harvey API (another terminal)

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey
HARVEY_API_PORT=8787 HARVEY_API_ONLY=1 bun run dev
```

## 3) Run Streamlit

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey/apps/streamlit
python3 -m streamlit run app.py
```

## Notes

- Fill `x-tenant-id` in sidebar (required).
- Supports text + image upload.
- Supports both `/v1/chat/completions` and `/v1/responses`.
- Stream mode parses SSE and renders live output.
