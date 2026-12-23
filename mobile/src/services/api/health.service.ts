import { apiRequest } from './client';

interface HealthResponse {
  status: string;
  message: string;
  timestamp: string;
}

export const healthService = {
  check: () => apiRequest<HealthResponse>('/health'),
};
