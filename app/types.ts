/**
 * The JSON the local app's API returns. Shared by the server and the front
 * end, so it imports types only, never Node code.
 */
import type { Connections, ConnectionView, Feed, ItemView, PublishState, Status } from "../src/views.ts";

export type { Connections, ConnectionView, Feed, ItemView, PublishState, Status };

export interface ApiError {
  readonly error: string;
}
