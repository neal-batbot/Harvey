import { describe, expect, it } from "bun:test"
import { resolveAppView } from "./app-view"

describe("resolveAppView", () => {
  it("returns agents in web mode when login gate is enabled", () => {
    const view = resolveAppView({
      isWebMode: true,
      webLoginGateEnabled: true,
      webAuthenticated: false,
      billingMethod: null,
      anthropicOnboardingCompleted: false,
      apiKeyOnboardingCompleted: false,
      hasValidatedProject: false,
      isLoadingProjects: false,
    })

    expect(view).toBe("agents")
  })

  it("returns agents in web mode when login gate is disabled", () => {
    const view = resolveAppView({
      isWebMode: true,
      webLoginGateEnabled: false,
      webAuthenticated: false,
      billingMethod: null,
      anthropicOnboardingCompleted: false,
      apiKeyOnboardingCompleted: false,
      hasValidatedProject: false,
      isLoadingProjects: false,
    })

    expect(view).toBe("agents")
  })

  it("returns agents in web mode after login even when no project is selected", () => {
    const view = resolveAppView({
      isWebMode: true,
      webLoginGateEnabled: true,
      webAuthenticated: true,
      billingMethod: null,
      anthropicOnboardingCompleted: false,
      apiKeyOnboardingCompleted: false,
      hasValidatedProject: false,
      isLoadingProjects: false,
    })

    expect(view).toBe("agents")
  })

  it("returns billing for desktop when billing method is missing", () => {
    const view = resolveAppView({
      isWebMode: false,
      webLoginGateEnabled: true,
      webAuthenticated: false,
      billingMethod: null,
      anthropicOnboardingCompleted: false,
      apiKeyOnboardingCompleted: false,
      hasValidatedProject: true,
      isLoadingProjects: false,
    })

    expect(view).toBe("billing")
  })

  it("returns select-repo for desktop when onboarding is done but no project selected", () => {
    const view = resolveAppView({
      isWebMode: false,
      webLoginGateEnabled: true,
      webAuthenticated: false,
      billingMethod: "custom-model",
      anthropicOnboardingCompleted: true,
      apiKeyOnboardingCompleted: true,
      hasValidatedProject: false,
      isLoadingProjects: false,
    })

    expect(view).toBe("select-repo")
  })

  it("returns agents for desktop when onboarding and project are ready", () => {
    const view = resolveAppView({
      isWebMode: false,
      webLoginGateEnabled: true,
      webAuthenticated: false,
      billingMethod: "api-key",
      anthropicOnboardingCompleted: false,
      apiKeyOnboardingCompleted: true,
      hasValidatedProject: true,
      isLoadingProjects: false,
    })

    expect(view).toBe("agents")
  })
})
