export interface SuggestedPrompt {
  label: string;
  prompt: string;
  requiredPermission?: string;
}

export const WELCOME_MESSAGE = `Hello! I'm Kottravai AI, your ERP operational assistant.

I can help you understand orders, inventory, production, quality, procurement and other authorised business information.

What would you like to know today?`;

const ALL_SUGGESTED_PROMPTS: readonly SuggestedPrompt[] = [
  {
    label: 'Pending orders & risks',
    prompt: 'Show pending sales orders and highlight any overdue or undispatched risks.',
    requiredPermission: 'orders:read',
  },
  {
    label: 'Materials below reorder level',
    prompt: 'How many materials are below their configured reorder thresholds?',
    requiredPermission: 'inventory:read',
  },
  {
    label: 'Open purchase orders',
    prompt: 'Summarize our open purchase orders and any overdue deliveries.',
    requiredPermission: 'procurement:read',
  },
  {
    label: 'Active production batches',
    prompt: 'What is the status of active and planned production batches?',
    requiredPermission: 'production:read',
  },
  {
    label: 'Quality inspection summary',
    prompt: 'Summarize pending, failed, and rework quality inspections.',
    requiredPermission: 'quality:read',
  },
  {
    label: 'Artisan work summary',
    prompt: 'Show recent artisan attendance and completed work summary.',
    requiredPermission: 'artisans:read',
  },
  {
    label: 'Unpaid earnings & payments',
    prompt: 'Summarize unpaid artisan earnings and recent payments.',
    requiredPermission: 'payments:read',
  },
];

export function getSuggestedPrompts(
  hasPermission: (permission: string) => boolean,
): readonly SuggestedPrompt[] {
  return ALL_SUGGESTED_PROMPTS.filter(
    (item) => !item.requiredPermission || hasPermission(item.requiredPermission),
  );
}
