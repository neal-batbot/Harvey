import { describe, expect, it } from "bun:test"
import { resolveAppView } from "./app-view"

describe("resolveAppView", () => {
  it("returns agents directly in web mode", () => {
    const view = resolveAppView({
      isWebMode: true,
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
      billingMethod: "api-key",
      anthropicOnboardingCompleted: false,
      apiKeyOnboardingCompleted: true,
      hasValidatedProject: true,
      isLoadingProjects: false,
    })

    expect(view).toBe("agents")
  })
})
