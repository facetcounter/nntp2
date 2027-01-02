/**
 * The verbs page: everything a user can do. `test/site.test.ts` checks that
 * this list names the verbs in `src/verbs/`, which a browser cannot load.
 */

export interface Verb {
  /** `<thing> <action>`, which after `nntp2` is its command. */
  readonly name: string;
  /** Whether it changes something, or only reads. */
  readonly changes: boolean;
  /** What it does for the user, in a sentence or two. */
  readonly does: string;
  /** The id in `site/contexts.ts` of what the cryptography page says about it. */
  readonly context?: string;
}

/** The thing a verb acts on: the first word of its name. */
export function thingOf(verb: Verb): string {
  return verb.name.split(" ")[0]!;
}

export const VERBS: readonly Verb[] = [
  {
    name: "identity create",
    changes: true,
    context: "identity",
    does: "Makes your key pair and writes the private key to one file on your machine. It never overwrites a key that is there, and makes none for a repository that holds an identity already.",
  },
  {
    name: "identity show",
    changes: false,
    does: "Shows your public key, your handle and what you say about yourself.",
  },
  {
    name: "identity set",
    changes: true,
    context: "signing",
    does: "Changes your handle or your bio, signs your profile again and publishes it. The first time, it asks before your public key becomes public.",
  },
  {
    name: "repository create",
    changes: true,
    does: "Makes a public repository for your content in your GitHub account, unless it is there already, and clones it to your machine. When it holds an identity whose key is not on this machine, it asks before it goes on.",
  },
  {
    name: "repository init",
    changes: true,
    does: "Clones a content repository that you made yourself, on any git host, and makes git ignore the key file. The address people read you at and the one you push to can differ. It can also set up a folder, an S3 bucket, a web server with SFTP or Firebase Hosting to publish your files to, with no git host.",
  },
  {
    name: "repository verify",
    changes: false,
    context: "reading",
    does: "Checks every file in your tree and in each connection's copy, and lists each one that fails and why.",
  },
  {
    name: "repository test",
    changes: false,
    does: "Tests the place you publish to: whether anyone can read it, whether this computer may write to it, and whether something newer is there. It says what to do about what is wrong, and leaves nothing there.",
  },
  {
    name: "repository changes",
    changes: false,
    does: "Lists what is saved on your machine and not published yet: each file, and whether it is new, changed or removed.",
  },
  {
    name: "repository upgrade",
    changes: true,
    context: "signing",
    does: "Signs your older files again in the newest version of the format, when it has changed. Your posts keep their ids, versions and times.",
  },
  {
    name: "repository publish",
    changes: true,
    context: "publishing",
    does: "Verifies your tree, then commits and pushes it. It asks first, because publishing is permanent, unless you publish everything at once, as you do from the start. Your profile needs no asking again: it goes out by itself each time you change it.",
  },
  {
    name: "repository discard",
    changes: true,
    does: "Puts your content back to what you last published: new posts go, edits are undone, and what you removed is back. It asks first, because there is no undo.",
  },
  {
    name: "repository set",
    changes: true,
    context: "publishing",
    does: "Chooses when what you write is published: at once, as you write it, which is how you start, or when you say so. Going back to at once asks one time, because it is a yes to every publish after it, and because anyone can then see when you do each thing. It also chooses how large an image in a private post may be: a larger one is made smaller. Both hold on all your computers, and only you can read them. Going back to when you say so tells your other computers straight away.",
  },
  {
    name: "repository move",
    changes: true,
    context: "publishing",
    does: "Copies what you have published to another place, of any kind, and signs its address into your profile, so that people can follow you. What you publish goes to both places until you end the move.",
  },
  {
    name: "repository connect",
    changes: true,
    context: "publishing",
    does: "Makes a bucket in an account that you have at Amazon S3, Gcore or DigitalOcean, lets anyone read it, tests it, and publishes there. It asks before it makes a bucket at Amazon public, and never deletes anything there.",
  },
  {
    name: "repository join",
    changes: true,
    context: "publishing",
    does: "Publishes in a place that someone you know shares, with the code they gave you and no account of your own. It asks for the code without showing it. If you publish somewhere already, it is a move.",
  },
  {
    name: "guest create",
    changes: true,
    does: "Lets someone you know publish in a folder of your bucket at Amazon S3 or Backblaze B2, and shows the code to send them, once. At Backblaze it works in the bucket that hosting create made, and asks for nothing. At Amazon it asks for a key of your account, uses it for this alone and keeps none, or gives you the commands to run yourself instead. For a Backblaze account that you use for other things, it gives you the values to make a key there by hand.",
  },
  {
    name: "guest list",
    changes: true,
    does: "Lists who may publish in your bucket and the public keys that have files there, and how much each keeps when you ask for sizes. The host is the record of it. Your private memory keeps the labels and folders, for the app to show before you sign in.",
  },
  {
    name: "guest stop",
    changes: true,
    does: "Ends a code, by deleting its key at the host. The files stay, and people go on reading them.",
  },
  {
    name: "guest remove",
    changes: true,
    does: "Deletes what a guest whose code has ended left in your bucket, or the files of one public key that you did not invite. It asks first.",
  },
  {
    name: "guest code",
    changes: false,
    does: "Makes the code from a key that you made at the host yourself. It first checks that the key can list its folder and no more, and that people can read the bucket.",
  },
  {
    name: "bucket list",
    changes: false,
    does: "Lists the buckets in your account at Amazon S3, where you could host guests, with the region of each. It asks for a key of your account, uses it for this alone and keeps none.",
  },
  {
    name: "hosting create",
    changes: true,
    does: "Sets up hosting for guests at Backblaze B2: makes a public bucket, and a key that nntp2 keeps in a file in your home directory. It asks for the master application key of an account made for this alone, and does not keep that one.",
  },
  {
    name: "hosting show",
    changes: false,
    does: "Says which bucket guests are hosted in at Backblaze, and which key nntp2 keeps on this computer. It shows no part of the key, and asks no host.",
  },
  {
    name: "hosting remove",
    changes: true,
    does: "Deletes the key that nntp2 keeps for Backblaze, there and on this computer. The bucket, what your guests published and their codes stay.",
  },
  {
    name: "sign-in set",
    changes: true,
    does: "Keeps the token for a git host, the key for a bucket, or the path of a key file for Firebase Hosting, in a file on your machine, so that you can publish there. It asks for it without showing it, and refuses your private key.",
  },
  {
    name: "sign-in list",
    changes: false,
    does: "Lists the tokens and keys that nntp2 has, by the name of the host or the key, and shows no part of any of them.",
  },
  {
    name: "sign-in find",
    changes: false,
    does: "Lists the profiles that Amazon's command-line tool has on your machine, by name, with those that nntp2 cannot use and why.",
  },
  {
    name: "connection list",
    changes: false,
    does: "Lists your connections, each with their verified profile, when their copy was fetched, and any warning.",
  },
  {
    name: "connection show",
    changes: false,
    does: "Says since when you and one connection have followed each other, how well each says they know the other, and how often each answered. It reads only what is on disk.",
  },
  {
    name: "connection find",
    changes: false,
    does: "Looks through someone's GitHub account, or at an address, and shows whose verified profile is there. It adds nothing.",
  },
  {
    name: "connection create",
    changes: true,
    context: "connecting",
    does: "Adds a connection from the line someone gave you, and copies their repository. It shows their public key for you to check, and publishes your profile.",
  },
  {
    name: "connection edit",
    changes: true,
    context: "connecting",
    does: "Says in your profile how well you know a connection, on a scale of five steps, or takes that out, and publishes your profile. Anyone can read it, and so can they.",
  },
  {
    name: "connection remove",
    changes: true,
    does: "Takes a connection out of your profile, publishes that, and deletes its copy. The line was public while it was there.",
  },
  {
    name: "connection pull",
    changes: true,
    context: "reading",
    does: "Fetches every connection, so that each copy is what that person publishes now, edits and removals included.",
  },
  {
    name: "connection move",
    changes: true,
    context: "connecting",
    does: "Reads a connection at another address from now on, such as the one their profile says they moved to. It first checks that what is there is signed by the same key and is not older.",
  },
  {
    name: "connection troubleshoot",
    changes: false,
    does: "Tests what fetching a connection needs, from the network to the profile in their repository, and says what to do about what is wrong.",
  },
  {
    name: "feed show",
    changes: false,
    context: "reading",
    does: "Builds your feed from your own tree and your connections' copies: threads, the latest activity first, with reactions counted. With a tag, it gives only the threads, photos, offers and events that have it, and how many messages do. Photos are in a list of their own, the latest first.",
  },
  {
    name: "feed search",
    changes: false,
    context: "reading",
    does: "Finds what you and your connections wrote by its words, also in the private posts and messages that you can open, the latest first. It keeps no index.",
  },
  {
    name: "tag list",
    changes: false,
    context: "reading",
    does: "Lists the tags in your feed, and in your messages, each with how many threads, photos, offers, events and messages have it and how many people used it, those that the most people use first.",
  },
  {
    name: "ghost list",
    changes: false,
    context: "connecting",
    does: "Lists the ghosts of one connection: the people they answer or follow, and you do not, with what their profile calls each, how well they know them and since when.",
  },
  {
    name: "ghost preview",
    changes: true,
    context: "reading",
    does: "Copies a ghost's public repository, checks it, and shows their posts. They stay out of your feed.",
  },
  {
    name: "ghost check",
    changes: true,
    context: "reading",
    does: "Looks for replies to a connection's post from the people its author follows, and you do not, and shows them in the thread.",
  },
  {
    name: "ghost find",
    changes: true,
    context: "reading",
    does: "Reads a missing post or reply by someone you do not follow, which stands in a thread, and each missing one above it, from their repositories.",
  },
  {
    name: "group list",
    changes: false,
    context: "reading",
    does: "Shows your messages, by the people they are between. With one other person a group is a chat.",
  },
  {
    name: "group pull",
    changes: true,
    context: "reading",
    does: "Fetches the people in your groups and private events whom you do not follow, so that you read everyone. They stay out of your feed.",
  },
  {
    name: "group set",
    changes: true,
    context: "private",
    does: "Gives a group a title, with a sealed and signed message to everyone in it. Anyone in the group can, and the latest title holds.",
  },
  {
    name: "group stop",
    changes: true,
    does: "Stops reading a group. Its messages are hidden, and the others are not told.",
  },
  {
    name: "group resume",
    changes: true,
    does: "Reads a group again that you stopped reading. The next fetch brings what you missed.",
  },
  {
    name: "message create",
    changes: true,
    context: "private",
    does: "Seals and signs a message to exactly the people you name. The first one starts the group.",
  },
  {
    name: "post create",
    changes: true,
    context: "signing",
    does: "Signs a new post, with a title if you like and up to four images. For one connection or a few, or for you alone, the post and its images are encrypted, and anyone can still see that they are there and roughly how large. Nothing is published until you publish, unless you chose to publish at once.",
  },
  {
    name: "photo create",
    changes: true,
    context: "signing",
    does: "Signs a photo: one square picture of at most 1080 pixels on a side, with a short caption. It shows among the photos and not among the posts, and the only answer to it is a heart.",
  },
  {
    name: "offer create",
    changes: true,
    context: "signing",
    does: "Signs an offer: a thing to give away or to lend, help, or something to teach. It needs a title, and can have a last day. It shows among the offers and not among the posts.",
  },
  {
    name: "offer edit",
    changes: true,
    context: "signing",
    does: "Signs the next version of your offer, with whether it is available or its last day changed, and everything else as it was.",
  },
  {
    name: "offer list",
    changes: false,
    context: "reading",
    does: "Lists the offers of you and your connections, the latest first, with who is interested and the next event of each that has any. You can ask for one kind or one tag, and for those that have ended.",
  },
  {
    name: "event create",
    changes: true,
    context: "signing",
    does: "Signs an event: a title, when it starts, and an end if you like. It asks who is coming. It shows among the events and not among the posts. It can be attached to your own offer to teach, which then shows it too, or be private, for connections you choose.",
  },
  {
    name: "event cancel",
    changes: true,
    context: "signing",
    does: "Signs the next version of your event, which says that it is called off. It stays in the list as cancelled until its date has passed, and nothing takes that back.",
  },
  {
    name: "event list",
    changes: false,
    context: "reading",
    does: "Lists the events of you and your connections, the soonest first, with how many answered yes, maybe and no. A private one also says who has not answered. You can ask for one tag, and for those that are past.",
  },
  {
    name: "answer create",
    changes: true,
    context: "signing",
    does: "Signs that you are interested in an offer to help or to teach, or that you come to an event, maybe come or do not. Everyone who reads you can see it, and the author sees it only if they read you. An answer to a private event is private, for everyone invited.",
  },
  {
    name: "answer remove",
    changes: true,
    context: "removing",
    does: "Takes your answer back by deleting your file. It says whether it was ever published: then copies may remain.",
  },
  {
    name: "reply create",
    changes: true,
    context: "signing",
    does: "Signs a reply to an item that is on your computer, for the people who can read that item. The reply is a file in your own repository that names what it answers.",
  },
  {
    name: "reaction create",
    changes: true,
    context: "signing",
    does: "Signs one emoji as your reaction to content that is on your computer. Readers count each person once for each emoji.",
  },
  {
    name: "reaction remove",
    changes: true,
    context: "removing",
    does: "Takes your emoji back by deleting your file. It says whether it was ever published: then copies may remain.",
  },
  {
    name: "acknowledgement create",
    changes: true,
    context: "signing",
    does: "Tells the author, and everyone who follows you, that you read one version of their item: it signs the hash of that file's exact bytes. Given an acknowledgement of your own item, it confirms it, with a signed copy.",
  },
  {
    name: "acknowledgement remove",
    changes: true,
    context: "removing",
    does: "Takes your acknowledgement or your confirmation back by deleting your file. A confirmation of yours that someone else holds keeps its copy.",
  },
  {
    name: "trustmark create",
    changes: true,
    context: "signing",
    does: "Says, to everyone who follows you, that you believe what one version of someone's post or reply says: it signs a hash of that text. If the author changes the text, your mark does not carry over.",
  },
  {
    name: "trustmark remove",
    changes: true,
    context: "removing",
    does: "Takes your mark back by deleting your file, whichever version it is for. It says whether it was ever published: then copies may remain.",
  },
  {
    name: "motion create",
    changes: true,
    context: "signing",
    does: "Starts a vote: a question with options, the people who may vote, and when it closes. They have to be connections who added you.",
  },
  {
    name: "motion list",
    changes: false,
    context: "reading",
    does: "Lists the votes you can see, counted from what you have: those that wait for you first.",
  },
  {
    name: "motion pull",
    changes: true,
    context: "reading",
    does: "Reads the voters you do not follow, for the votes you are in, until the result is final. For a vote you are not in, it asks first, as their hosts can see who reads them.",
  },
  {
    name: "vote create",
    changes: true,
    context: "signing",
    does: "Signs your vote, once. After it is published you cannot change it or take it back, and the others keep proof of it.",
  },
  {
    name: "result create",
    changes: true,
    context: "signing",
    does: "Signs the whole result of a vote that is over, after showing it. More than half of the voters signing the same one makes it final.",
  },
  {
    name: "item edit",
    changes: true,
    context: "removing",
    does: "Signs the next version of your own post or reply. Earlier versions stay valid wherever a copy is.",
  },
  {
    name: "item remove",
    changes: true,
    context: "removing",
    does: "Deletes your own content from your tree, every version or one. It says whether it was ever published: then copies may remain.",
  },
  {
    name: "item find",
    changes: false,
    context: "reading",
    does: "Reads one item that a link names and you do not have from its author's repository, after you ask, and checks it. It keeps no copy.",
  },
  {
    name: "file get",
    changes: false,
    context: "reading",
    does: "Reads an image from someone's tree, after checking that it is the file its author's post names. An image in a private post opens only if you can open that post, so it needs to know which post shows it.",
  },
  {
    name: "file remove",
    changes: true,
    context: "removing",
    does: "Deletes an image, or an encrypted file, from your tree that no post of yours uses, such as one left by a save that was cut short.",
  },
  {
    name: "memory show",
    changes: false,
    context: "private",
    does: "Shows what nntp2 remembers about you, such as your preferences and the groups you stopped reading. It is in your content repository, sealed so that only you can open it.",
  },
  {
    name: "memory set",
    changes: true,
    context: "private",
    does: "Changes one part of what nntp2 remembers about you, and seals it anew. It goes with your next publish, and starts none.",
  },
  {
    name: "app show",
    changes: false,
    does: "Shows which version of nntp2 you run, and what is new in the one you could have, as far as the last check knows.",
  },
  {
    name: "app check",
    changes: true,
    does: "Asks the place you got nntp2 from whether there is a new version. It changes none of your files.",
  },
  {
    name: "app update",
    changes: true,
    does: "Gets the new version after showing you what changed, and nothing newer than what you saw. Your content and your key are not touched.",
  },
];
