export type AppView =
  | "billing"
  | "anthropic-onboarding"
  | "api-key-onboarding"
  | "select-repo"
  | "agents"

export type AppViewInput = {
  isWebMode: boolean
  billingMethod: "claude-subscription" | "api-key" | "custom-model" | null
  anthropicOnboardingCompleted: boolean
  apiKeyOnboardingCompleted: boolean
  hasValidatedProject: boolean
  isLoadingProjects: boolean
}

export function resolveAppView(input: AppViewInput): AppView {
  if (input.isWebMode) return "agents"

  if (!input.billingMethod) {
    return "billing"
  }

  if (
    input.billingMethod === "claude-subscription" &&
    !input.anthropicOnboardingCompleted
  ) {
    return "anthropic-onboarding"
  }

  if (
    (input.billingMethod === "api-key" ||
      input.billingMethod === "custom-model") &&
    !input.apiKeyOnboardingCompleted
  ) {
    return "api-key-onboarding"
  }

  if (!input.hasValidatedProject && !input.isLoadingProjects) {
    return "select-repo"
  }

  return "agents"
}
