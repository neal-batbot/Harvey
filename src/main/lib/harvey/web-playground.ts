export function getWebAppHtml(useCoreService: boolean, defaultModel: string) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Harvey Web Chat</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0b0f1a;
      --bg-2: #111827;
      --panel: #121a2b;
      --panel-soft: #0f172a;
      --line: #23324d;
      --text: #e5e7eb;
      --muted: #93a3bf;
      --accent: #22c55e;
      --accent-soft: #14532d;
      --danger: #f87171;
      --warn: #f59e0b;
      --bubble-user: #17315a;
      --bubble-ai: #18243d;
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      min-height: 100vh;
      overflow: auto;
      color: var(--text);
      font-family: "SF Pro Text", "Segoe UI", Helvetica, Arial, sans-serif;
      background:
        radial-gradient(1200px 600px at -10% -20%, #1f2b48 0%, transparent 60%),
        radial-gradient(1000px 500px at 120% 120%, #113233 0%, transparent 60%),
        linear-gradient(180deg, #080b13 0%, var(--bg) 60%);
    }

    #root {
      min-height: 100vh;
      padding: 16px;
    }

    .app-shell {
      width: min(1380px, 100%);
      min-height: calc(100vh - 32px);
      height: auto;
      margin: 0 auto;
      border: 1px solid var(--line);
      border-radius: 16px;
      overflow: hidden;
      background: rgba(11, 15, 26, 0.88);
      backdrop-filter: blur(12px);
      display: grid;
      grid-template-columns: 280px 1fr;
      box-shadow: 0 30px 80px rgba(0, 0, 0, 0.45);
    }

    .sidebar {
      border-right: 1px solid var(--line);
      background: linear-gradient(180deg, #0d1423 0%, #0a111f 100%);
      display: flex;
      flex-direction: column;
      min-width: 0;
      overflow: auto;
    }

    .sidebar-header {
      padding: 14px 14px 10px;
      border-bottom: 1px solid var(--line);
    }

    .brand {
      font-size: 15px;
      font-weight: 700;
      letter-spacing: 0.01em;
      margin: 0;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }

    .chip {
      font-size: 11px;
      color: #b7f7cb;
      background: rgba(34, 197, 94, 0.16);
      border: 1px solid rgba(34, 197, 94, 0.35);
      border-radius: 999px;
      padding: 3px 7px;
      white-space: nowrap;
    }

    .sidebar-tools {
      padding: 10px 14px;
      display: flex;
      gap: 8px;
      border-bottom: 1px solid var(--line);
    }

    .btn {
      border: 1px solid var(--line);
      background: #182236;
      color: var(--text);
      border-radius: 10px;
      padding: 8px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: all 120ms ease;
    }

    .btn:hover { border-color: #355489; }
    .btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn.primary {
      background: linear-gradient(180deg, #1f8f4e 0%, #166534 100%);
      border-color: #22c55e;
      color: #eafff1;
    }
    .btn.warn {
      background: #3a2515;
      border-color: #854d0e;
      color: #fbbf24;
    }

    .sessions {
      padding: 10px;
      overflow: auto;
      display: grid;
      gap: 8px;
      align-content: start;
      border-bottom: 1px solid var(--line);
      max-height: 220px;
    }

    .session-item {
      border: 1px solid var(--line);
      border-radius: 10px;
      padding: 10px;
      background: #10192c;
    }

    .session-title {
      margin: 0;
      font-size: 12px;
      font-weight: 700;
      color: #dbeafe;
    }

    .session-meta {
      margin-top: 6px;
      font-size: 11px;
      color: var(--muted);
      line-height: 1.35;
      word-break: break-all;
    }

    .side-block {
      padding: 12px;
      border-bottom: 1px solid var(--line);
      display: grid;
      gap: 8px;
    }

    .org-card {
      border: 1px solid var(--line);
      border-radius: 10px;
      background: #0f192e;
      padding: 10px;
      display: grid;
      gap: 8px;
    }

    .side-title {
      margin: 0;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      font-weight: 700;
    }

    .kv {
      font-size: 12px;
      color: #d9e7ff;
      line-height: 1.5;
    }

    .org-heading {
      font-size: 12px;
      color: #dbeafe;
      font-weight: 700;
      margin: 0;
    }

    .kv small {
      color: var(--muted);
      font-size: 11px;
    }

    .history-list {
      max-height: 180px;
      overflow: auto;
      display: grid;
      gap: 6px;
    }

    .history-item {
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 7px 8px;
      font-size: 11px;
      color: #cddcf8;
      background: #0f192e;
      line-height: 1.4;
    }

    .main {
      min-width: 0;
      min-height: 0;
      display: grid;
      grid-template-rows: auto 1fr auto;
    }

    .main-header {
      border-bottom: 1px solid var(--line);
      padding: 10px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background: #0d1527;
    }

    .header-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      flex-wrap: wrap;
    }

    .header-item {
      font-size: 12px;
      color: var(--muted);
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 5px 8px;
      background: #111b31;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .header-item strong { color: #d1e4ff; }

    .header-actions {
      display: flex;
      gap: 8px;
      align-items: center;
    }

    .conversation {
      min-height: 0;
      overflow: auto;
      padding: 16px 16px 22px;
      display: grid;
      align-content: start;
      gap: 12px;
      background:
        linear-gradient(180deg, rgba(17, 24, 39, 0.85) 0%, rgba(11, 15, 26, 0.92) 45%),
        repeating-linear-gradient(
          0deg,
          rgba(147, 163, 191, 0.03),
          rgba(147, 163, 191, 0.03) 1px,
          transparent 1px,
          transparent 22px
        );
    }

    .message {
      max-width: min(900px, 95%);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 11px 13px;
      white-space: pre-wrap;
      word-break: break-word;
      line-height: 1.55;
      font-size: 14px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
    }

    .message.user {
      margin-left: auto;
      background: var(--bubble-user);
      border-color: #325b94;
    }

    .message.assistant {
      background: var(--bubble-ai);
      border-color: #2a3f6a;
    }

    .message.system {
      max-width: 100%;
      background: #151f33;
      border-color: #2c426d;
      color: var(--muted);
      font-size: 12px;
    }

    .composer {
      border-top: 1px solid var(--line);
      padding: 12px;
      background: #0d1424;
      display: grid;
      gap: 10px;
    }

    .config-grid {
      display: grid;
      grid-template-columns: 1.4fr 0.7fr 0.9fr;
      gap: 8px;
    }

    .field {
      display: grid;
      gap: 5px;
      min-width: 0;
    }

    .field label {
      font-size: 11px;
      color: var(--muted);
      font-weight: 600;
    }

    input, select, textarea {
      width: 100%;
      border-radius: 10px;
      border: 1px solid var(--line);
      background: #111a2e;
      color: var(--text);
      font: inherit;
      padding: 9px 10px;
      outline: none;
    }

    input:focus, select:focus, textarea:focus {
      border-color: #3b82f6;
      box-shadow: 0 0 0 1px rgba(59, 130, 246, 0.35);
    }

    textarea {
      min-height: 82px;
      resize: vertical;
      line-height: 1.45;
    }

    .composer-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .error {
      color: var(--danger);
      font-size: 12px;
      font-weight: 600;
      margin: 0;
    }

    .events-panel {
      max-height: 170px;
      overflow: auto;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: #0b1324;
      padding: 8px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      white-space: pre-wrap;
      color: #b8c7e4;
    }

    .empty {
      color: var(--muted);
      font-style: italic;
    }

    @media (max-width: 1080px) {
      .app-shell {
        grid-template-columns: 1fr;
        height: auto;
        min-height: calc(100vh - 32px);
      }

      .sidebar {
        border-right: none;
        border-bottom: 1px solid var(--line);
      }

      .sessions {
        grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      }

      .config-grid {
        grid-template-columns: 1fr;
      }
    }
  </style>
</head>
<body>
  <div id="root"></div>
  <script>
    window.__HARVEY_WEB_BOOT__ = ${JSON.stringify({ useCoreService, defaultModel })};
  </script>
  <script type="module" src="/web/app.js"></script>
</body>
</html>`
}

export function getWebAppJs() {
  return `import React, { useEffect, useMemo, useRef, useState } from "https://esm.sh/react@19.2.1";
import { createRoot } from "https://esm.sh/react-dom@19.2.1/client";

const FIRST_EVENT_TIMEOUT_MS = 20000;
const boot = window.__HARVEY_WEB_BOOT__ || { useCoreService: false, defaultModel: "glm-5" };

function req(path, options) {
  return fetch(path, {
    ...options,
    credentials: "include",
    headers: {
      "content-type": "application/json",
      ...(options && options.headers ? options.headers : {}),
    },
  });
}

function classifyErrorText(input) {
  const text = String(input || "");
  const lower = text.toLowerCase();
  if (lower.includes("insufficient balance") || lower.includes("upstream_402")) {
    return "UPSTREAM_402";
  }
  if (lower.includes("compinit") || lower.includes("insecure directories") || lower.includes("env_blocked")) {
    return "ENV_BLOCKED";
  }
  if (lower.includes("timeout") || lower.includes("first_event_timeout")) {
    return "FIRST_EVENT_TIMEOUT";
  }
  return "UNKNOWN";
}

function isAbortLikeError(input) {
  const text = String(input || "");
  const lower = text.toLowerCase();
  return (
    lower.includes("abort") ||
    lower.includes("aborted") ||
    lower.includes("bodystreambuffer was aborted") ||
    lower.includes("the operation was aborted")
  );
}

function formatStage(stage) {
  if (!stage) return "idle";
  return String(stage).replace(/-/g, " ");
}

function formatTime(input) {
  if (!input) return "-";
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString();
}

function formatCreditDelta(value) {
  const n = Number(value || 0);
  return n > 0 ? "+" + n.toLocaleString() : n.toLocaleString();
}

function App() {
  const [workspacePath, setWorkspacePath] = useState("${process.cwd()}");
  const [mode, setMode] = useState("agent");
  const [model, setModel] = useState(boot.defaultModel || "glm-5");
  const [prompt, setPrompt] = useState("请简要介绍当前项目，并说明下一步建议。");
  const [assistantOutput, setAssistantOutput] = useState("");
  const [events, setEvents] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [diag, setDiag] = useState({ requestId: null, phase: "idle", elapsedMs: 0 });
  const [overview, setOverview] = useState(null);
  const [creditHistory, setCreditHistory] = useState([]);
  const [orgBusy, setOrgBusy] = useState(false);
  const [orgErr, setOrgErr] = useState("");

  const activeSubChatIdRef = useRef(null);
  const runTokenRef = useRef(0);
  const abortRef = useRef(null);

  const statusText = useMemo(
    () => (boot.useCoreService ? "Core Service ENABLED" : "Core Service DISABLED"),
    [],
  );

  const messageList = useMemo(() => {
    const list = [];
    if (prompt) {
      list.push({ id: "user-1", role: "user", text: prompt });
    }
    if (assistantOutput) {
      list.push({ id: "assistant-1", role: "assistant", text: assistantOutput });
    }
    if (!assistantOutput && !busy && !err) {
      list.push({ id: "empty-1", role: "system", text: "发送消息后，这里会展示实时流式回复。" });
    }
    if (busy) {
      list.push({ id: "sys-running", role: "system", text: "Running... 正在等待或接收模型流事件。" });
    }
    if (err) {
      list.push({ id: "sys-error", role: "system", text: "Error: " + err });
    }
    return list;
  }, [prompt, assistantOutput, busy, err]);

  const appendEvent = (entry) => {
    setEvents((prev) => [...prev, entry]);
    if (entry && typeof entry === "object") {
      if (entry.requestId) {
        setDiag((prev) => ({ ...prev, requestId: entry.requestId }));
      }
      if (entry.elapsedMs != null) {
        setDiag((prev) => ({ ...prev, elapsedMs: entry.elapsedMs }));
      }
      if (entry.type === "status" && entry.stage) {
        setDiag((prev) => ({ ...prev, phase: entry.stage }));
      }
      if (entry.type === "done") {
        setDiag((prev) => ({ ...prev, phase: "done" }));
      }
      if (entry.type === "error") {
        setDiag((prev) => ({ ...prev, phase: "error" }));
      }
    }
  };

  async function loadOverview() {
    const res = await req("/core/org/overview");
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      throw new Error(data?.error?.message || "Failed to load organization overview");
    }
    setOverview(data.data || null);
  }

  async function loadHistory() {
    const res = await req("/core/org/history?page=1&limit=20");
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      throw new Error(data?.error?.message || "Failed to load credit history");
    }
    const records = data?.data?.records || [];
    setCreditHistory(records);
  }

  async function loadOrgPanel() {
    if (!boot.useCoreService) return;
    setOrgErr("");
    try {
      await Promise.all([loadOverview(), loadHistory()]);
    } catch (e) {
      setOrgErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function switchOrganization(orgId) {
    if (!orgId) return;
    setOrgBusy(true);
    setOrgErr("");
    try {
      const res = await req("/core/org/switch", {
        method: "POST",
        body: JSON.stringify({ organizationId: orgId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error?.message || "Failed to switch organization");
      }
      await Promise.all([loadOverview(), loadHistory()]);
      appendEvent({ type: "status", stage: "organization-switched", organizationId: orgId });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setOrgErr(msg);
      appendEvent({ type: "error", code: "ORG_SWITCH_FAILED", message: msg });
    } finally {
      setOrgBusy(false);
    }
  }

  useEffect(() => {
    void loadOrgPanel();
  }, []);

  function stopRunning() {
    setBusy(false);
    if (abortRef.current) {
      try { abortRef.current.abort(); } catch {}
      abortRef.current = null;
    }
  }

  async function loadCapabilities() {
    setErr("");
    const res = await req("/core/capabilities");
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || "Failed to load capabilities");
    appendEvent({ type: "capabilities", data });
  }

  async function createSession() {
    const res = await req("/core/session", {
      method: "POST",
      body: JSON.stringify({ workspacePath, mode }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || "Failed to create session");
    return data;
  }

  async function cancelRun() {
    const subChatId = activeSubChatIdRef.current;
    runTokenRef.current += 1;
    stopRunning();
    appendEvent({ type: "status", stage: "cancel-requested" });

    if (subChatId) {
      try {
        await req("/core/chat/cancel", {
          method: "POST",
          body: JSON.stringify({ subChatId }),
        });
        appendEvent({ type: "status", stage: "cancelled" });
      } catch (e) {
        appendEvent({ type: "error", code: "STREAM_ABORTED", message: String(e) });
      }
    }

    setErr("Request cancelled");
  }

  async function runStream() {
    const currentRunToken = runTokenRef.current + 1;
    runTokenRef.current = currentRunToken;

    setErr("");
    setBusy(true);
    setAssistantOutput("");
    setEvents([]);
    setDiag({ requestId: null, phase: "starting", elapsedMs: 0 });

    let firstMeaningfulEventReceived = false;
    const controller = new AbortController();
    abortRef.current = controller;

    const firstEventTimer = setTimeout(() => {
      if (firstMeaningfulEventReceived) return;
      if (runTokenRef.current !== currentRunToken) return;
      appendEvent({
        type: "status",
        stage: "first-token-timeout",
        elapsedMs: FIRST_EVENT_TIMEOUT_MS,
      });
      appendEvent({
        type: "error",
        code: "FIRST_EVENT_TIMEOUT",
        message: "20s 内未收到 content/error/done 事件，请重试或检查后端环境/额度。",
      });
      setErr("FIRST_EVENT_TIMEOUT: no content/error/done event in 20s");
      stopRunning();
    }, FIRST_EVENT_TIMEOUT_MS);

    try {
      const session = await createSession();
      activeSubChatIdRef.current = session.subChatId;
      appendEvent({ type: "session", data: session });
      setSessions((prev) => {
        const nextItem = {
          chatId: session.chatId,
          subChatId: session.subChatId,
          cwd: session.cwd,
          createdAt: new Date().toISOString(),
        };
        return [nextItem, ...prev].slice(0, 12);
      });

      const res = await req("/core/chat/stream", {
        method: "POST",
        body: JSON.stringify({
          chatId: session.chatId,
          subChatId: session.subChatId,
          cwd: session.cwd,
          mode,
          prompt,
          model,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error?.message || "Failed to start stream");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        if (runTokenRef.current !== currentRunToken) break;

        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6).trim();
          if (!raw) continue;

          const evt = JSON.parse(raw);
          const isMeaningful =
            evt.type === "content" || evt.type === "error" || evt.type === "done";
          if (isMeaningful && !firstMeaningfulEventReceived) {
            firstMeaningfulEventReceived = true;
            clearTimeout(firstEventTimer);
          }

          appendEvent(evt);

          if (evt.type === "content") {
            setAssistantOutput((prev) => prev + (evt.chunk || ""));
          }

          if (evt.type === "error") {
            const code = evt.code || classifyErrorText(evt.message);
            setErr(code + ": " + (evt.message || "stream error"));
            stopRunning();
            break;
          }

          if (evt.type === "done") {
            stopRunning();
            void loadOrgPanel();
            break;
          }
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (isAbortLikeError(msg)) {
        return;
      }
      const code = classifyErrorText(msg);
      setErr(code + ": " + msg);
      appendEvent({ type: "error", code, message: msg });
      stopRunning();
    } finally {
      clearTimeout(firstEventTimer);
      if (runTokenRef.current === currentRunToken) {
        setBusy(false);
      }
    }
  }

  return React.createElement(
    "div",
    { className: "app-shell" },
    React.createElement(
      "aside",
      { className: "sidebar" },
      React.createElement(
        "div",
        { className: "sidebar-header" },
        React.createElement(
          "p",
          { className: "brand" },
          React.createElement("span", null, "Harvey Web"),
          React.createElement("span", { className: "chip" }, statusText),
        ),
      ),
      React.createElement(
        "div",
        { className: "sidebar-tools" },
        React.createElement(
          "button",
          { className: "btn", onClick: loadCapabilities, disabled: busy || !boot.useCoreService },
          "Capabilities",
        ),
      ),
      React.createElement(
        "div",
        { className: "sessions" },
        sessions.length === 0
          ? React.createElement("div", { className: "session-item empty" }, "No sessions yet")
          : sessions.map((item, idx) =>
              React.createElement(
                "div",
                { key: item.subChatId + String(idx), className: "session-item" },
                React.createElement("p", { className: "session-title" }, "Session #", String(sessions.length - idx)),
                React.createElement(
                  "div",
                  { className: "session-meta" },
                  "chatId: ", item.chatId,
                  "\\nsubChatId: ", item.subChatId,
                ),
              ),
            ),
      ),
      React.createElement(
        "div",
        { className: "side-block" },
        React.createElement("p", { className: "side-title" }, "Organization & Credits"),
        React.createElement(
          "div",
          { className: "org-card" },
          React.createElement("p", { className: "org-heading" }, "Current Organization"),
          !overview
            ? React.createElement("div", { className: "kv" }, "No organization context")
            : React.createElement(
                React.Fragment,
                null,
                React.createElement(
                  "div",
                  { className: "kv" },
                  overview.currentOrganization?.name || "-",
                  React.createElement("br"),
                  React.createElement(
                    "small",
                    null,
                    "slug: ", overview.currentOrganization?.slug || "-",
                    " · role: ", overview.currentOrganization?.role || "-",
                  ),
                ),
                React.createElement(
                  "select",
                  {
                    disabled: orgBusy || !overview.organizations || overview.organizations.length === 0,
                    value: overview.currentOrganization?.id || "",
                    onChange: (e) => switchOrganization(e.target.value),
                  },
                  (overview.organizations || []).map((org) =>
                    React.createElement(
                      "option",
                      { key: org.id, value: org.id },
                      org.name + " (" + org.role + ")",
                    ),
                  ),
                ),
              ),
        ),
      ),
      React.createElement(
        "div",
        { className: "side-block" },
        React.createElement("p", { className: "side-title" }, "Subscription"),
        React.createElement(
          "div",
          { className: "org-card" },
          React.createElement("p", { className: "org-heading" }, "Plan & Balance"),
          React.createElement(
            "div",
            { className: "kv" },
            "Plan: ", (overview && overview.plan) || "-",
            React.createElement("br"),
            "Status: ", (overview && overview.status) || "-",
            React.createElement("br"),
            "Credits: ", Number((overview && overview.remainingCredits) || 0).toLocaleString(),
          ),
        ),
      ),
      React.createElement(
        "div",
        { className: "side-block" },
        React.createElement("p", { className: "side-title" }, "Credits History"),
        React.createElement(
          "div",
          { className: "org-card" },
          React.createElement(
            "div",
            { className: "history-list" },
            creditHistory.length === 0
              ? React.createElement("div", { className: "history-item" }, "No records")
              : creditHistory.map((item, idx) =>
                  React.createElement(
                    "div",
                    { key: String(item.id || idx), className: "history-item" },
                    formatCreditDelta(item.credits), " · ", item.transactionType || item.type || "-",
                    React.createElement("br"),
                    item.transactionScene || item.scene || "-",
                    React.createElement("br"),
                    formatTime(item.createdAt || item.created_at),
                  ),
                ),
          ),
        ),
        React.createElement(
          "button",
          { className: "btn", onClick: loadOrgPanel, disabled: orgBusy || busy },
          orgBusy ? "Refreshing..." : "Refresh",
        ),
        orgErr ? React.createElement("p", { className: "error" }, orgErr) : null,
      ),
    ),
    React.createElement(
      "main",
      { className: "main" },
      React.createElement(
        "div",
        { className: "main-header" },
        React.createElement(
          "div",
          { className: "header-left" },
          React.createElement(
            "span",
            { className: "header-item" },
            React.createElement("strong", null, "phase"),
            " ", formatStage(diag.phase),
          ),
          React.createElement(
            "span",
            { className: "header-item" },
            React.createElement("strong", null, "requestId"),
            " ", diag.requestId || "-",
          ),
          React.createElement(
            "span",
            { className: "header-item" },
            React.createElement("strong", null, "elapsed"),
            " ", String(diag.elapsedMs), "ms",
          ),
        ),
        React.createElement(
          "div",
          { className: "header-actions" },
          React.createElement(
            "button",
            { className: "btn warn", disabled: !busy, onClick: cancelRun },
            "Cancel",
          ),
        ),
      ),
      React.createElement(
        "section",
        { className: "conversation" },
        !boot.useCoreService
          ? React.createElement(
              "div",
              { className: "message system" },
              "Current server is running without USE_CORE_SERVICE=true. Start with: bun run harvey:api:core:dev",
            )
          : null,
        messageList.map((m) =>
          React.createElement(
            "div",
            { key: m.id, className: "message " + m.role },
            m.text,
          ),
        ),
      ),
      React.createElement(
        "section",
        { className: "composer" },
        React.createElement(
          "div",
          { className: "config-grid" },
          React.createElement(
            "div",
            { className: "field" },
            React.createElement("label", null, "Workspace Path"),
            React.createElement("input", {
              value: workspacePath,
              onChange: (e) => setWorkspacePath(e.target.value),
            }),
          ),
          React.createElement(
            "div",
            { className: "field" },
            React.createElement("label", null, "Mode"),
            React.createElement(
              "select",
              { value: mode, onChange: (e) => setMode(e.target.value) },
              React.createElement("option", { value: "agent" }, "agent"),
              React.createElement("option", { value: "plan" }, "plan"),
            ),
          ),
          React.createElement(
            "div",
            { className: "field" },
            React.createElement("label", null, "Model"),
            React.createElement("input", {
              value: model,
              onChange: (e) => setModel(e.target.value),
              placeholder: "glm-5",
            }),
          ),
        ),
        React.createElement(
          "div",
          { className: "field" },
          React.createElement("label", null, "Prompt"),
          React.createElement("textarea", {
            value: prompt,
            onChange: (e) => setPrompt(e.target.value),
          }),
        ),
        React.createElement(
          "div",
          { className: "composer-actions" },
          React.createElement(
            "button",
            { className: "btn primary", disabled: busy || !boot.useCoreService, onClick: runStream },
            busy ? "Running..." : "Send",
          ),
        ),
        err ? React.createElement("p", { className: "error" }, err) : null,
        React.createElement(
          "div",
          { className: "events-panel" },
          events.length ? events.map((x) => JSON.stringify(x)).join("\\n") : "(no events yet)",
        ),
      ),
    ),
  );
}

createRoot(document.getElementById("root")).render(React.createElement(App));
`
}
