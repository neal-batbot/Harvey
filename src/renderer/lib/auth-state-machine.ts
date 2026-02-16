export type AuthState =
  | "UNAUTH"
  | "AUTH_UI"
  | "AUTH_REDIRECT"
  | "TOKEN_EXCHANGE"
  | "IDENTIFIER_CHECK"
  | "LOGIN_CHALLENGE"
  | "SIGNUP_PROFILE"
  | "SIGNUP_CHALLENGE"
  | "ACCOUNT_CREATE"
  | "SESSION_ESTABLISH"
  | "AUTHENTICATED"
  | "AUTH_ERROR"

export type AuthProvider =
  | "google"
  | "github"
  | "desktop_oauth"
  | "email"
  | "phone"

export type AuthError = {
  code: string
  message: string
}

export type AuthContext = {
  returnTo?: string
  provider?: AuthProvider
  identifier?: string
  challengeId?: string
  requestId?: string
  error?: AuthError
}

export type AuthEvent =
  | { type: "OPEN_AUTH"; returnTo?: string }
  | { type: "CANCEL" }
  | { type: "CHOOSE_PROVIDER"; provider: AuthProvider }
  | { type: "PROVIDER_CALLBACK"; requestId?: string }
  | { type: "SUBMIT_IDENTIFIER"; identifier: string }
  | { type: "EXISTS" }
  | { type: "NOT_EXISTS" }
  | { type: "CHALLENGE_OK" }
  | { type: "CHALLENGE_FAIL"; error?: AuthError }
  | { type: "SESSION_OK"; requestId?: string }
  | { type: "SESSION_FAIL"; error?: AuthError; requestId?: string }
  | { type: "RETRY" }
  | { type: "LOGOUT" }
  | { type: "SESSION_EXPIRE" }

export type AuthSideEffect =
  | { type: "OPEN_BROWSER_OAUTH"; provider: AuthProvider; returnTo?: string }
  | { type: "CHECK_IDENTIFIER"; identifier: string }
  | { type: "START_SESSION" }
  | { type: "SHOW_ERROR"; error: AuthError }
  | { type: "NONE" }

export type AuthMachineState = {
  state: AuthState
  context: AuthContext
  effects: AuthSideEffect[]
}

export function createInitialAuthMachine(input: {
  isWebMode: boolean
  webLoginGateEnabled: boolean
}): AuthMachineState {
  if (!input.isWebMode || !input.webLoginGateEnabled) {
    return {
      state: "AUTHENTICATED",
      context: {},
      effects: [{ type: "NONE" }],
    }
  }

  return {
    state: "UNAUTH",
    context: {},
    effects: [{ type: "NONE" }],
  }
}

function withState(
  machine: AuthMachineState,
  state: AuthState,
  context: Partial<AuthContext> = {},
  effects: AuthSideEffect[] = [{ type: "NONE" }]
): AuthMachineState {
  return {
    state,
    context: {
      ...machine.context,
      ...context,
    },
    effects,
  }
}

export function authStateReducer(
  machine: AuthMachineState,
  event: AuthEvent
): AuthMachineState {
  switch (event.type) {
    case "OPEN_AUTH":
      return withState(machine, "AUTH_UI", { returnTo: event.returnTo })
    case "CANCEL":
      return withState(machine, "UNAUTH", { error: undefined, requestId: undefined })
    case "CHOOSE_PROVIDER":
      return withState(
        machine,
        "AUTH_REDIRECT",
        { provider: event.provider, error: undefined },
        [
          {
            type: "OPEN_BROWSER_OAUTH",
            provider: event.provider,
            returnTo: machine.context.returnTo,
          },
        ]
      )
    case "PROVIDER_CALLBACK":
      return withState(machine, "TOKEN_EXCHANGE", {
        requestId: event.requestId ?? machine.context.requestId,
      })
    case "SUBMIT_IDENTIFIER":
      return withState(
        machine,
        "IDENTIFIER_CHECK",
        { identifier: event.identifier, error: undefined },
        [{ type: "CHECK_IDENTIFIER", identifier: event.identifier }]
      )
    case "EXISTS":
      return withState(machine, "LOGIN_CHALLENGE")
    case "NOT_EXISTS":
      return withState(machine, "SIGNUP_PROFILE")
    case "CHALLENGE_OK":
      if (machine.state === "LOGIN_CHALLENGE") {
        return withState(
          machine,
          "SESSION_ESTABLISH",
          {},
          [{ type: "START_SESSION" }]
        )
      }
      if (machine.state === "SIGNUP_CHALLENGE") {
        return withState(machine, "ACCOUNT_CREATE")
      }
      if (machine.state === "TOKEN_EXCHANGE") {
        return withState(
          machine,
          "SESSION_ESTABLISH",
          {},
          [{ type: "START_SESSION" }]
        )
      }
      return machine
    case "CHALLENGE_FAIL":
      return withState(
        machine,
        "AUTH_ERROR",
        {
          error:
            event.error ?? {
              code: "challenge_failed",
              message: "Authentication challenge failed",
            },
        },
        [
          {
            type: "SHOW_ERROR",
            error:
              event.error ?? {
                code: "challenge_failed",
                message: "Authentication challenge failed",
              },
          },
        ]
      )
    case "SESSION_OK":
      return withState(machine, "AUTHENTICATED", {
        requestId: event.requestId ?? machine.context.requestId,
        error: undefined,
      })
    case "SESSION_FAIL":
      return withState(
        machine,
        "AUTH_ERROR",
        {
          requestId: event.requestId ?? machine.context.requestId,
          error:
            event.error ?? {
              code: "session_failed",
              message: "Failed to establish session",
            },
        },
        [
          {
            type: "SHOW_ERROR",
            error:
              event.error ?? {
                code: "session_failed",
                message: "Failed to establish session",
              },
          },
        ]
      )
    case "RETRY":
      return withState(machine, "AUTH_UI", { error: undefined })
    case "LOGOUT":
    case "SESSION_EXPIRE":
      return withState(machine, "UNAUTH", {
        error: undefined,
        requestId: undefined,
      })
    default:
      return machine
  }
}
