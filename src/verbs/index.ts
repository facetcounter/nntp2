/** Every verb: the whole of what nntp2 does for a user. */
import { appCheck, appShow, appUpdate } from "./app.ts";
import {
  connectionCreate,
  connectionFind,
  connectionList,
  connectionMove,
  connectionPull,
  connectionRemove,
  connectionTroubleshoot,
} from "./connection.ts";
import { feedShow } from "./feed.ts";
import { fileGet, fileRemove } from "./file.ts";
import { ghostCheck, ghostFind, ghostList, ghostPreview } from "./ghost.ts";
import { groupList, groupPull, groupResume, groupStop } from "./group.ts";
import { identityCreate, identitySet, identityShow } from "./identity.ts";
import { itemEdit, itemRemove } from "./item.ts";
import { messageCreate } from "./message.ts";
import { postCreate } from "./post.ts";
import { reactionCreate, reactionRemove } from "./reaction.ts";
import { acknowledgementCreate, acknowledgementRemove } from "./acknowledgement.ts";
import { replyCreate } from "./reply.ts";
import {
  repositoryChanges,
  repositoryCreate,
  repositoryDiscard,
  repositoryInit,
  repositoryMove,
  repositoryPublish,
  repositorySet,
  repositoryUpgrade,
  repositoryVerify,
} from "./repository.ts";
import type { Verb } from "./verb.ts";

export const VERBS: readonly Verb[] = [
  identityCreate,
  identityShow,
  identitySet,
  repositoryCreate,
  repositoryInit,
  repositoryVerify,
  repositoryChanges,
  repositoryUpgrade,
  repositoryPublish,
  repositoryDiscard,
  repositorySet,
  repositoryMove,
  connectionList,
  connectionFind,
  connectionCreate,
  connectionRemove,
  connectionPull,
  connectionMove,
  connectionTroubleshoot,
  feedShow,
  ghostList,
  ghostPreview,
  ghostCheck,
  ghostFind,
  groupList,
  groupPull,
  groupStop,
  groupResume,
  messageCreate,
  postCreate,
  replyCreate,
  reactionCreate,
  reactionRemove,
  acknowledgementCreate,
  acknowledgementRemove,
  itemEdit,
  itemRemove,
  fileGet,
  fileRemove,
  appShow,
  appCheck,
  appUpdate,
];
