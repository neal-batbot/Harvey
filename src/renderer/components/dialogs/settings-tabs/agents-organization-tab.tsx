import { useState, useEffect, useCallback, useRef } from "react"
import { Badge } from "../../ui/badge"
import { Progress } from "../../ui/progress"
import { Skeleton } from "../../ui/skeleton"
import { IconSpinner } from "../../../icons"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../ui/select"
import { toast } from "sonner"
import { trpc } from "../../../lib/trpc"
import { cn } from "../../../lib/utils"

// Hook to detect narrow screen
function useIsNarrowScreen(): boolean {
  const [isNarrow, setIsNarrow] = useState(false)
  useEffect(() => {
    const checkWidth = () => setIsNarrow(window.innerWidth <= 768)
    checkWidth()
    window.addEventListener("resize", checkWidth)
    return () => window.removeEventListener("resize", checkWidth)
  }, [])
  return isNarrow
}

// Format date for display
function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "-"
  const d = new Date(dateStr)
  return d.toLocaleDateString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
}

// Format credits with sign
function formatCredits(credits: number): string {
  if (credits > 0) return `+${credits.toLocaleString()}`
  return credits.toLocaleString()
}

// Translate transaction scene to display label
function getSceneLabel(scene: string | null | undefined): string {
  const sceneMap: Record<string, string> = {
    payment: "Payment",
    subscription: "Subscription",
    renewal: "Renewal",
    gift: "Gift",
    reward: "Reward",
    ai_agent_session: "AI Session",
    ai_agent_token: "AI Token",
  }
  return sceneMap[scene ?? ""] || scene || "-"
}

// Translate transaction type
function getTypeLabel(type: string): string {
  return type === "grant" ? "Grant" : type === "consume" ? "Consume" : type
}

// Role badge color
function getRoleBadgeVariant(
  role: string
): "default" | "secondary" | "outline" {
  if (role === "super_admin" || role === "admin") return "default"
  return "secondary"
}

export function AgentsOrganizationTab() {
  const isNarrowScreen = useIsNarrowScreen()
  const [historyPage, setHistoryPage] = useState(1)
  const [allRecords, setAllRecords] = useState<any[]>([])
  const prevPageRef = useRef(0)

  const utils = trpc.useUtils()

  // Fetch overview (plan + credits + orgs)
  const {
    data: overview,
    isLoading: overviewLoading,
  } = trpc.harvey.getOverview.useQuery()

  // Fetch credit history
  const {
    data: history,
    isLoading: historyLoading,
  } = trpc.harvey.getCreditHistory.useQuery({ page: historyPage, limit: 20 })
  const {
    data: workspaceSummary,
    isLoading: workspaceSummaryLoading,
  } = trpc.harvey.getWorkspaceSummary.useQuery()

  // Accumulate records as pages load
  useEffect(() => {
    if (history?.records && history.records.length > 0 && historyPage !== prevPageRef.current) {
      prevPageRef.current = historyPage
      if (historyPage === 1) {
        setAllRecords(history.records)
      } else {
        setAllRecords((prev) => [...prev, ...history.records])
      }
    }
  }, [history, historyPage])

  // Switch organization mutation
  const switchOrg = trpc.harvey.switchOrganization.useMutation({
    onSuccess: () => {
      utils.harvey.getOverview.invalidate()
      utils.harvey.getCreditHistory.invalidate()
      toast.success("Organization switched successfully")
    },
    onError: (err) => {
      toast.error(err.message || "Failed to switch organization")
    },
  })

  const handleOrgSwitch = useCallback(
    (orgId: string) => {
      if (switchOrg.isPending) return
      switchOrg.mutate({ organizationId: orgId })
    },
    [switchOrg]
  )

  const handleLoadMore = useCallback(() => {
    setHistoryPage((p) => p + 1)
  }, [])

  // Not authenticated
  if (!overviewLoading && !overview) {
    return (
      <div className="p-6">
        <div className="bg-background rounded-lg border border-border p-8 text-center">
          <p className="text-muted-foreground text-sm">
            Please sign in to view organization and credits information.
          </p>
        </div>
      </div>
    )
  }

  const hasMultipleOrgs = (overview?.organizations?.length ?? 0) > 1
  const currentOrg = overview?.currentOrganization
  const maxCredits = currentOrg?.maxCredits || 0
  const remaining = overview?.remainingCredits ?? 0
  const usagePercent =
    maxCredits > 0 ? Math.min(100, (remaining / maxCredits) * 100) : 0

  const totalRecords = history?.total ?? 0
  const records = allRecords.length > 0 ? allRecords : (history?.records ?? [])
  const hasMore = historyPage * 20 < totalRecords

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      {!isNarrowScreen && (
        <div className="flex items-center justify-between pb-3 mb-4">
          <h3 className="text-sm font-medium text-foreground">
            Organization & Credits
          </h3>
        </div>
      )}

      {/* === Section 1: Current Organization === */}
      <div className="bg-background rounded-lg border border-border overflow-hidden">
        <div className="p-4">
          <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-3">
            Current Organization
          </h4>

          {overviewLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-32" />
            </div>
          ) : currentOrg ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                {/* Org avatar */}
                {currentOrg.logoUrl ? (
                  <img
                    src={currentOrg.logoUrl}
                    alt={currentOrg.name}
                    className="w-8 h-8 rounded-md object-cover"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-md bg-primary/10 flex items-center justify-center text-primary text-sm font-semibold">
                    {currentOrg.name?.charAt(0)?.toUpperCase() || "O"}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground truncate">
                      {currentOrg.name}
                    </span>
                    <Badge
                      variant={getRoleBadgeVariant(currentOrg.role)}
                      className="text-[10px] px-1.5 py-0"
                    >
                      {currentOrg.role}
                    </Badge>
                    {currentOrg.plan && (
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                        {currentOrg.plan}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {currentOrg.slug}
                  </p>
                </div>
              </div>

              {/* Organization switcher */}
              {hasMultipleOrgs && (
                <div className="pt-2 border-t border-border/50">
                  <label className="text-xs text-muted-foreground mb-1.5 block">
                    Switch Organization
                  </label>
                  <Select
                    value={currentOrg.id}
                    onValueChange={handleOrgSwitch}
                    disabled={switchOrg.isPending}
                  >
                    <SelectTrigger className="w-full h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {overview?.organizations?.map((org: any) => (
                        <SelectItem key={org.id} value={org.id}>
                          <span className="flex items-center gap-2">
                            <span>{org.name}</span>
                            <span className="text-muted-foreground">
                              ({org.role})
                            </span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              You are not part of any organization yet.
            </p>
          )}
        </div>
      </div>

      {/* === Section 2: Credits Overview === */}
      <div className="bg-background rounded-lg border border-border overflow-hidden">
        <div className="p-4">
          <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-3">
            Credits
          </h4>

          {overviewLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-32" />
              <Skeleton className="h-2 w-full" />
              <Skeleton className="h-4 w-48" />
            </div>
          ) : (
            <div className="space-y-3">
              {/* Credits number */}
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-foreground tabular-nums">
                  {remaining.toLocaleString()}
                </span>
                <span className="text-sm text-muted-foreground">
                  credits remaining
                </span>
              </div>

              {/* Progress bar (only if org has maxCredits) */}
              {maxCredits > 0 && (
                <div className="space-y-1">
                  <Progress value={usagePercent} className="h-2" />
                  <div className="flex justify-between text-[10px] text-muted-foreground">
                    <span>
                      {remaining.toLocaleString()} / {maxCredits.toLocaleString()}
                    </span>
                    <span>{usagePercent.toFixed(0)}%</span>
                  </div>
                </div>
              )}

              {/* Plan & Status */}
              <div className="flex items-center gap-4 pt-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Plan:</span>
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 capitalize">
                    {overview?.plan || "free"}
                  </Badge>
                </div>
                {overview?.status && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      Status:
                    </span>
                    <Badge
                      variant={
                        overview.status === "active" ? "default" : "secondary"
                      }
                      className="text-[10px] px-1.5 py-0 capitalize"
                    >
                      {overview.status}
                    </Badge>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* === Section 3: Credit History === */}
      <div className="bg-background rounded-lg border border-border overflow-hidden">
        <div className="p-4">
          <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-3">
            Workspace Quota
          </h4>

          {workspaceSummaryLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-4 w-56" />
            </div>
          ) : workspaceSummary ? (
            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 capitalize">
                  {workspaceSummary.policy}
                </Badge>
                <span className="text-muted-foreground">
                  {workspaceSummary.canCreate ? "Can create workspace" : "Quota reached"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded border border-border/60 px-2 py-1.5">
                  <div className="text-muted-foreground">Member</div>
                  <div className="font-medium">
                    {workspaceSummary.memberUsed}
                    {" / "}
                    {workspaceSummary.memberLimit ?? "∞"}
                  </div>
                </div>
                <div className="rounded border border-border/60 px-2 py-1.5">
                  <div className="text-muted-foreground">Organization</div>
                  <div className="font-medium">
                    {workspaceSummary.orgUsed}
                    {" / "}
                    {workspaceSummary.orgPoolLimit ?? "∞"}
                  </div>
                </div>
              </div>
              <div className="text-muted-foreground">
                Remaining: {workspaceSummary.remaining ?? "∞"}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Workspace quota data is unavailable.
            </p>
          )}
        </div>
      </div>

      {/* === Section 4: Credit History === */}
      <div className="bg-background rounded-lg border border-border overflow-hidden">
        <div className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Credit History
            </h4>
            {totalRecords > 0 && (
              <span className="text-[10px] text-muted-foreground">
                {totalRecords} total
              </span>
            )}
          </div>

          {historyLoading && historyPage === 1 ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          ) : records.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">
              No credit transactions yet.
            </p>
          ) : (
            <div className="space-y-0">
              {/* Table header */}
              <div className="grid grid-cols-[1fr_80px_100px_80px] gap-2 pb-2 border-b border-border/50 text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                <span>Date</span>
                <span>Type</span>
                <span>Scene</span>
                <span className="text-right">Credits</span>
              </div>

              {/* Table rows */}
              {records.map((record: any) => (
                <div
                  key={record.id}
                  className="grid grid-cols-[1fr_80px_100px_80px] gap-2 py-2 border-b border-border/30 last:border-0 text-xs"
                >
                  <span className="text-muted-foreground tabular-nums">
                    {formatDate(record.createdAt)}
                  </span>
                  <span>
                    <Badge
                      variant={
                        record.transactionType === "grant"
                          ? "default"
                          : "secondary"
                      }
                      className="text-[10px] px-1.5 py-0"
                    >
                      {getTypeLabel(record.transactionType)}
                    </Badge>
                  </span>
                  <span className="text-muted-foreground truncate">
                    {getSceneLabel(record.transactionScene)}
                  </span>
                  <span
                    className={cn(
                      "text-right font-medium tabular-nums",
                      record.credits > 0
                        ? "text-green-500"
                        : record.credits < 0
                          ? "text-red-400"
                          : "text-foreground"
                    )}
                  >
                    {formatCredits(record.credits)}
                  </span>
                </div>
              ))}

              {/* Load more */}
              {hasMore && (
                <div className="pt-3 flex justify-center">
                  <button
                    onClick={handleLoadMore}
                    disabled={historyLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground border border-border rounded-md hover:bg-foreground/5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {historyLoading ? (
                      <IconSpinner className="h-3 w-3" />
                    ) : null}
                    Load More
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
