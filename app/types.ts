/**
 * The JSON the local app's API returns. Shared by the server and the front
 * end, so it imports types only, never Node code.
 */
import type {
  Connections,
  ConnectionView,
  Feed,
  ItemView,
  MissingView,
  PublishState,
  ReactionView,
  Status,
  ThreadView,
} from "../src/views.ts";

export type { Connections, ConnectionView, Feed, ItemView, MissingView, PublishState, ReactionView, Status, ThreadView };

export interface ApiError {
  readonly error: string;
}
