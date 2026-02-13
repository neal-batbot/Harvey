## 1. Implementation
- [x] 1.1 Add `packages/protocol` with `HostCapabilities`, `ToCore/FromCore`, and `StreamEvent` contracts
- [x] 1.2 Add `packages/host-adapter` with desktop/web adapter contracts and unsupported capability error
- [x] 1.3 Add `packages/core-service` with reusable chat/history/session orchestration wrappers
- [x] 1.4 Add `packages/transport` with SSE/Claude chunk event normalization
- [x] 1.5 Add renderer runtime tRPC link factory and migrate provider/client to runtime selection
- [x] 1.6 Add `/api/trpc` entry in Harvey API server behind `USE_CORE_SERVICE=true`
- [x] 1.7 Add capability guards in key renderer surfaces (`App`, `AgentsLayout`, `active-chat`)
- [ ] 1.8 Add web integration tests for core-service HTTP path
- [ ] 1.9 Add protocol consistency tests for IPC/SSE stream event ordering
