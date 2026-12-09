export interface AiQueryRequest {
  question: string;
}

export interface AiQueryResponse {
  answer: string;
  intent: string;
  providerConfigured: boolean;
  verifiedData: readonly string[];
  calculatedMetrics: readonly string[];
  missingInformation: readonly string[];
  disclaimer: string;
}
