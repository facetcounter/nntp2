/** Every verb: the whole of what nntp2 does for a user. */
import { answerCreate, answerRemove } from "./answer.ts";
import { appCheck, appShow, appUpdate } from "./app.ts";
import { bucketList } from "./bucket.ts";
import {
  connectionCreate,
  connectionEdit,
  connectionFind,
  connectionList,
  connectionMove,
  connectionPull,
  connectionRemove,
  connectionShow,
  connectionTroubleshoot,
} from "./connection.ts";
import { repositoryConnect } from "./connect.ts";
import { eventCancel, eventCreate, eventList } from "./event.ts";
import { feedSearch, feedShow } from "./feed.ts";
import { fileGet, fileRemove } from "./file.ts";
import { ghostCheck, ghostFind, ghostList, ghostPreview } from "./ghost.ts";
import { groupList, groupPull, groupResume, groupSet, groupStop } from "./group.ts";
import { hostingCreate, hostingRemove, hostingShow } from "./hosting.ts";
import { guestCode, guestCreate, guestList, guestRemove, guestStop } from "./guest.ts";
import { identityCreate, identitySet, identityShow } from "./identity.ts";
import { itemEdit, itemFind, itemRemove } from "./item.ts";
import { repositoryJoin } from "./join.ts";
import { memorySet, memoryShow } from "./memory.ts";
import { messageCreate } from "./message.ts";
import { motionCreate, motionList, motionPull } from "./motion.ts";
import { offerCreate, offerEdit, offerList } from "./offer.ts";
import { photoCreate } from "./photo.ts";
import { postCreate } from "./post.ts";
import { reactionCreate, reactionRemove } from "./reaction.ts";
import { acknowledgementCreate, acknowledgementRemove } from "./acknowledgement.ts";
import { trustmarkCreate, trustmarkRemove } from "./trustmark.ts";
import { replyCreate } from "./reply.ts";
import { resultCreate } from "./result.ts";
import {
  repositoryChanges,
  repositoryCreate,
  repositoryDiscard,
  repositoryInit,
  repositoryMove,
  repositoryPublish,
  repositorySet,
  repositoryTest,
  repositoryUpgrade,
  repositoryVerify,
} from "./repository.ts";
import { signInFind, signInList, signInSet } from "./signin.ts";
import { tagList } from "./tag.ts";
import type { Verb } from "./verb.ts";
import { voteCreate } from "./vote.ts";

export const VERBS: readonly Verb[] = [
  identityCreate,
  identityShow,
  identitySet,
  repositoryCreate,
  repositoryInit,
  repositoryVerify,
  repositoryTest,
  repositoryChanges,
  repositoryUpgrade,
  repositoryPublish,
  repositoryDiscard,
  repositorySet,
  repositoryMove,
  repositoryConnect,
  repositoryJoin,
  guestCreate,
  guestList,
  guestStop,
  guestRemove,
  guestCode,
  bucketList,
  hostingCreate,
  hostingShow,
  hostingRemove,
  signInSet,
  signInList,
  signInFind,
  connectionList,
  connectionShow,
  connectionFind,
  connectionCreate,
  connectionEdit,
  connectionRemove,
  connectionPull,
  connectionMove,
  connectionTroubleshoot,
  feedShow,
  feedSearch,
  tagList,
  ghostList,
  ghostPreview,
  ghostCheck,
  ghostFind,
  groupList,
  groupPull,
  groupSet,
  groupStop,
  groupResume,
  messageCreate,
  postCreate,
  photoCreate,
  offerCreate,
  offerEdit,
  offerList,
  eventCreate,
  eventCancel,
  eventList,
  answerCreate,
  answerRemove,
  replyCreate,
  reactionCreate,
  reactionRemove,
  acknowledgementCreate,
  acknowledgementRemove,
  trustmarkCreate,
  trustmarkRemove,
  motionCreate,
  motionList,
  motionPull,
  voteCreate,
  resultCreate,
  itemEdit,
  itemRemove,
  itemFind,
  fileGet,
  fileRemove,
  memoryShow,
  memorySet,
  appShow,
  appCheck,
  appUpdate,
];
