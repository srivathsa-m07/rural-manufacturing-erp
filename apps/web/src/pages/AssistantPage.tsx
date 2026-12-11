import { AIChatPage } from './AIChatPage.tsx';

export function AssistantPage({ initialPrompt }: { initialPrompt?: string | null } = {}) {
  return <AIChatPage {...(initialPrompt ? { initialPrompt } : {})} />;
}
