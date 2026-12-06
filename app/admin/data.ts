import { cache } from "react";
import { getAdminStats } from "@/app/actions";
import { getFeatureFlagDashboard } from "@/app/feature-flags-actions";
import { getAiSpendDashboard } from "@/app/ai-spend-actions";
import { loadFunnel } from "@/lib/analytics/funnel";

/** One fetch per request, shared by the layout (sidebar, stat strip) and pages. */
export const getAdminStatsCached = cache(() => getAdminStats());
export const getFlagDashboardCached = cache(() => getFeatureFlagDashboard());
export const getAiSpendDashboardCached = cache(() => getAiSpendDashboard());
export const getFunnelCached = cache(() => loadFunnel());
