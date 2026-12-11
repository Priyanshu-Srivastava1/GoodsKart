import { HttpClient, type ApiClientConfig } from './http';
import { createEndpoints, type GoodsKartApi } from './endpoints';

export { ApiError, HttpClient, type ApiClientConfig } from './http';
export * from './endpoints';

/** Create the typed GoodsKart API client. Every screen reads data through this, never through hardcoded records. */
export function createApiClient(config: ApiClientConfig): GoodsKartApi {
  return createEndpoints(new HttpClient(config));
}
