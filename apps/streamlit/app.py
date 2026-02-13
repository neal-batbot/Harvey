import base64
import json
import mimetypes
from typing import Dict, Generator, List, Optional, Tuple
from urllib.parse import urlparse

import requests
import streamlit as st


st.set_page_config(page_title="Harvey API Tester", layout="wide")
st.title("Harvey API Tester")


def file_to_data_url(uploaded_file) -> str:
    content = uploaded_file.getvalue()
    guessed, _ = mimetypes.guess_type(uploaded_file.name)
    media_type = guessed or uploaded_file.type or "application/octet-stream"
    b64 = base64.b64encode(content).decode("utf-8")
    return f"data:{media_type};base64,{b64}"


def build_headers(tenant_id: str, user_id: str, bearer_token: str) -> Dict[str, str]:
    headers = {
        "Content-Type": "application/json",
        "x-tenant-id": tenant_id,
    }
    if user_id.strip():
        headers["x-user-id"] = user_id.strip()
    if bearer_token.strip():
        headers["Authorization"] = f"Bearer {bearer_token.strip()}"
    return headers


def is_local_base_url(api_base: str) -> bool:
    try:
        parsed = urlparse(api_base)
        host = (parsed.hostname or "").lower()
        return host in {"localhost", "127.0.0.1", "::1"}
    except Exception:
        return False


def create_http_session(api_base: str) -> requests.Session:
    session = requests.Session()
    # Avoid corporate/system proxy intercept for local Harvey API.
    if is_local_base_url(api_base):
        session.trust_env = False
        session.proxies = {"http": "", "https": ""}
    return session


def iter_sse_lines(resp: requests.Response) -> Generator[str, None, None]:
    for raw in resp.iter_lines(decode_unicode=True):
        if not raw:
            continue
        line = raw.strip()
        if line.startswith("data: "):
            yield line[6:]


def extract_chat_delta(event: dict) -> Tuple[str, Optional[str]]:
    choices = event.get("choices") or []
    if not choices:
        return "", None
    first = choices[0] or {}
    delta = first.get("delta") or {}
    text = delta.get("content") or ""
    finish_reason = first.get("finish_reason")
    return text, finish_reason


def extract_response_delta(event: dict) -> Tuple[str, bool]:
    etype = event.get("type")
    if etype == "response.output_text.delta":
        return event.get("delta") or "", False
    if etype == "response.completed":
        return "", True
    return "", False


with st.sidebar:
    st.header("Connection")
    api_base = st.text_input("Harvey API Base", value="http://localhost:8787")
    tenant_id = st.text_input("x-tenant-id", value="demo")
    user_id = st.text_input("x-user-id", value="")
    bearer_token = st.text_input("Authorization Bearer (optional)", value="", type="password")

    st.header("Request")
    endpoint = st.radio("Endpoint", ["chat.completions", "responses"], horizontal=True)
    stream = st.checkbox("Stream (SSE)", value=True)
    model = st.text_input("Model", value="claude-code")
    mode = st.selectbox("Harvey mode (metadata.mode)", ["agent", "plan"], index=0)

    st.caption("Optional session continuation metadata")
    chat_id = st.text_input("metadata.chat_id", value="")
    sub_chat_id = st.text_input("metadata.sub_chat_id", value="")
    session_id = st.text_input("metadata.session_id", value="")

message = st.text_area("User message", height=160, placeholder="Ask something about files in tenant workspace...")
uploaded_images = st.file_uploader(
    "Images (optional)",
    type=["png", "jpg", "jpeg", "webp", "gif"],
    accept_multiple_files=True,
)

col1, col2 = st.columns([1, 3])
with col1:
    send = st.button("Send", type="primary", use_container_width=True)
with col2:
    st.caption("Tip: start Harvey first: HARVEY_API_PORT=8787 HARVEY_API_ONLY=1 bun run dev")

if send:
    if not tenant_id.strip():
        st.error("x-tenant-id is required")
        st.stop()

    if not message.strip() and not uploaded_images:
        st.error("Please provide a message or at least one image")
        st.stop()

    headers = build_headers(tenant_id, user_id, bearer_token)
    image_urls: List[str] = [file_to_data_url(f) for f in (uploaded_images or [])]

    metadata = {"mode": mode}
    if chat_id.strip():
        metadata["chat_id"] = chat_id.strip()
    if sub_chat_id.strip():
        metadata["sub_chat_id"] = sub_chat_id.strip()
    if session_id.strip():
        metadata["session_id"] = session_id.strip()

    if endpoint == "chat.completions":
        content_parts = []
        if message.strip():
            content_parts.append({"type": "text", "text": message})
        for url in image_urls:
            content_parts.append({"type": "image_url", "image_url": {"url": url}})

        payload = {
            "model": model,
            "stream": stream,
            "messages": [{"role": "user", "content": content_parts}],
            "metadata": metadata,
        }
        path = "/v1/chat/completions"
    else:
        content_parts = []
        if message.strip():
            content_parts.append({"type": "input_text", "text": message})
        for url in image_urls:
            content_parts.append({"type": "input_image", "image_url": url})

        payload = {
            "model": model,
            "stream": stream,
            "input": [{"role": "user", "content": content_parts}],
            "metadata": metadata,
        }
        path = "/v1/responses"

    req_url = f"{api_base.rstrip('/')}{path}"
    http_session = create_http_session(api_base)

    with st.expander("Request payload", expanded=False):
        st.code(json.dumps(payload, indent=2)[:15000], language="json")

    try:
        if stream:
            resp = http_session.post(req_url, headers=headers, json=payload, stream=True, timeout=300)
            if resp.status_code >= 400:
                st.error(f"HTTP {resp.status_code}")
                st.code(resp.text or "(empty response body)")
                st.stop()

            st.subheader("Streaming output")
            out_placeholder = st.empty()
            meta_placeholder = st.empty()
            raw_events = []
            full_text = ""

            for data in iter_sse_lines(resp):
                if data == "[DONE]":
                    break

                try:
                    event = json.loads(data)
                except json.JSONDecodeError:
                    raw_events.append({"raw": data})
                    continue

                raw_events.append(event)

                if endpoint == "chat.completions":
                    if "error" in event:
                        st.error(event["error"].get("message", "Unknown error"))
                        break
                    delta, _ = extract_chat_delta(event)
                    if delta:
                        full_text += delta
                        out_placeholder.markdown(full_text)
                    if event.get("harvey_metadata"):
                        meta_placeholder.json(event["harvey_metadata"])
                else:
                    if "error" in event:
                        st.error(event["error"].get("message", "Unknown error"))
                        break
                    delta, completed = extract_response_delta(event)
                    if delta:
                        full_text += delta
                        out_placeholder.markdown(full_text)
                    if completed and event.get("harvey_metadata"):
                        meta_placeholder.json(event["harvey_metadata"])

            with st.expander("Raw SSE events", expanded=False):
                st.code(json.dumps(raw_events, indent=2)[:20000], language="json")
        else:
            resp = http_session.post(req_url, headers=headers, json=payload, timeout=300)
            try:
                body = resp.json()
            except ValueError:
                body = {"raw_body": resp.text or ""}
            if resp.status_code >= 400:
                st.error(f"HTTP {resp.status_code}")
                st.code(json.dumps(body, indent=2), language="json")
                st.stop()

            st.subheader("Response")
            if endpoint == "chat.completions":
                text = (
                    (((body.get("choices") or [{}])[0].get("message") or {}).get("content"))
                    or ""
                )
                st.markdown(text)
            else:
                st.markdown(body.get("output_text") or "")

            if body.get("harvey_metadata"):
                st.json(body["harvey_metadata"])

            with st.expander("Raw JSON", expanded=False):
                st.code(json.dumps(body, indent=2), language="json")

    except requests.RequestException as exc:
        st.error(f"Request failed: {exc}")
