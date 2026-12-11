import { AIChatPanel } from '../components/ai/AIChatPanel.tsx';

export function AIChatPage({ initialPrompt }: { initialPrompt?: string | null } = {}) {
  return <AIChatPanel {...(initialPrompt ? { initialPrompt } : {})} />;
}
