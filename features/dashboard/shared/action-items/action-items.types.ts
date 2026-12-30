/**
 * Client-side action item shape. Mirrors the API model with dates serialized
 * as ISO strings by JSON.
 */
export type ActionItem = {
  id: string;
  teamId: string;
  teamKey: string;
  teamName: string;
  ruleKey: string;
  applicationRow?: number;
  message: string;
  priority: "high" | "medium" | "low";
  reason: string;
  detectedAt: string;
  lastDetectedAt: string;
  notificationCount: number;
  createdAt: string;
  updatedAt: string;
};

type ActionItemsSyncSummary = {
  detectedCount: number;
  createdCount: number;
  updatedCount: number;
  deletedCount: number;
  currentCount: number;
  syncedAt: string;
};

export type ActionItemsResponse = {
  items: ActionItem[];
  sync?: ActionItemsSyncSummary;
  generatedAt: string;
};
