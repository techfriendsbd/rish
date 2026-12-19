import { z } from "zod";

const rate = z.number().int().min(0).max(10_000);
export const financeSettingsSchema = z.object({
  defaultCommissionBps: rate,
  categoryCommissionBps: z.record(z.uuid(), rate),
  shopCommissionBps: z.record(z.uuid(), rate),
  // A draft estimate until actual processor settlement fees are available.
  onlineProcessingFeeBps: rate,
  // Sunday = 0. Draft preparation uses Dhaka midnight on the selected day.
  payoutWeekday: z.number().int().min(0).max(6)
}).strict();
export type FinanceSettings = z.infer<typeof financeSettingsSchema>;
export const draftFinanceSettings: FinanceSettings = {
  defaultCommissionBps: 1000,
  categoryCommissionBps: {},
  shopCommissionBps: {},
  onlineProcessingFeeBps: 0,
  payoutWeekday: 4
};

export function getFinanceSettings() {
  return financeSettingsSchema.parse({ ...draftFinanceSettings,
    ...(process.env.RISH_FINANCE_SETTINGS ? JSON.parse(process.env.RISH_FINANCE_SETTINGS) : {}) });
}
