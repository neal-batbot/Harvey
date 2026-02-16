import { describe, expect, it } from "bun:test"
import {
  authStateReducer,
  createInitialAuthMachine,
  type AuthMachineState,
} from "./auth-state-machine"

function initialMachine(): AuthMachineState {
  return createInitialAuthMachine({
    isWebMode: true,
    webLoginGateEnabled: true,
  })
}

describe("authStateReducer", () => {
  it("UNAUTH --OPEN_AUTH--> AUTH_UI", () => {
    const machine = authStateReducer(initialMachine(), {
      type: "OPEN_AUTH",
      returnTo: "http://localhost:5173",
    })
    expect(machine.state).toBe("AUTH_UI")
    expect(machine.context.returnTo).toBe("http://localhost:5173")
  })

  it("AUTH_UI --SUBMIT_IDENTIFIER(existing)--> LOGIN_CHALLENGE", () => {
    const authUi = authStateReducer(initialMachine(), { type: "OPEN_AUTH" })
    const checking = authStateReducer(authUi, {
      type: "SUBMIT_IDENTIFIER",
      identifier: "user@example.com",
    })
    const next = authStateReducer(checking, { type: "EXISTS" })
    expect(next.state).toBe("LOGIN_CHALLENGE")
  })

  it("AUTH_UI --SUBMIT_IDENTIFIER(new)--> SIGNUP_PROFILE", () => {
    const authUi = authStateReducer(initialMachine(), { type: "OPEN_AUTH" })
    const checking = authStateReducer(authUi, {
      type: "SUBMIT_IDENTIFIER",
      identifier: "new@example.com",
    })
    const next = authStateReducer(checking, { type: "NOT_EXISTS" })
    expect(next.state).toBe("SIGNUP_PROFILE")
  })

  it("AUTH_REDIRECT -> TOKEN_EXCHANGE -> SESSION_ESTABLISH -> AUTHENTICATED", () => {
    const authUi = authStateReducer(initialMachine(), {
      type: "OPEN_AUTH",
      returnTo: "http://localhost:5173",
    })
    const redirecting = authStateReducer(authUi, {
      type: "CHOOSE_PROVIDER",
      provider: "google",
    })
    expect(redirecting.state).toBe("AUTH_REDIRECT")

    const exchanging = authStateReducer(redirecting, {
      type: "PROVIDER_CALLBACK",
      requestId: "req-1",
    })
    expect(exchanging.state).toBe("TOKEN_EXCHANGE")

    const establishing = authStateReducer(exchanging, { type: "CHALLENGE_OK" })
    expect(establishing.state).toBe("SESSION_ESTABLISH")

    const done = authStateReducer(establishing, {
      type: "SESSION_OK",
      requestId: "req-1",
    })
    expect(done.state).toBe("AUTHENTICATED")
    expect(done.context.requestId).toBe("req-1")
  })

  it("failure enters AUTH_ERROR and RETRY returns AUTH_UI", () => {
    const authUi = authStateReducer(initialMachine(), { type: "OPEN_AUTH" })
    const failed = authStateReducer(authUi, {
      type: "SESSION_FAIL",
      error: { code: "session_failed", message: "Session failed" },
    })
    expect(failed.state).toBe("AUTH_ERROR")
    expect(failed.context.error?.code).toBe("session_failed")

    const retry = authStateReducer(failed, { type: "RETRY" })
    expect(retry.state).toBe("AUTH_UI")
  })

  it("AUTHENTICATED --LOGOUT/SESSION_EXPIRE--> UNAUTH", () => {
    const authed = authStateReducer(initialMachine(), { type: "SESSION_OK" })
    expect(authed.state).toBe("AUTHENTICATED")

    const loggedOut = authStateReducer(authed, { type: "LOGOUT" })
    expect(loggedOut.state).toBe("UNAUTH")

    const authedAgain = authStateReducer(loggedOut, { type: "SESSION_OK" })
    const expired = authStateReducer(authedAgain, { type: "SESSION_EXPIRE" })
    expect(expired.state).toBe("UNAUTH")
  })
})
