/**
 * The hosts that nntp2 can make a bucket at, in an account that the user has:
 * what the command and the page say of each. What is asked of each is in a
 * file of its own beside this one. Runs in a browser.
 */
export const CONNECT_HOSTS = ["aws", "gcore", "digitalocean"] as const;
export type ConnectHost = (typeof CONNECT_HOSTS)[number];

export const isConnectHost = (host: string): host is ConnectHost => (CONNECT_HOSTS as readonly string[]).includes(host);

export interface AboutHost {
  /** What people call it. */
  readonly name: string;
  /** What the user pastes: a key id with its secret, or one token. */
  readonly signsInWith: "key" | "token";
  /** Whether a sign-in of the host's own tool can be on this computer. */
  readonly finds: boolean;
  /** What the sign-in is called in `.env`. A second one gets a number after it. */
  readonly signIn: string;
  /** The page of the host that makes a key or a token. */
  readonly page: string;
  /** What to allow there. */
  readonly allow: string;
  /** Some regions of the host. It may have others. */
  readonly regions: readonly string[];
}

export const ABOUT_HOST: Readonly<Record<ConnectHost, AboutHost>> = {
  aws: {
    name: "Amazon S3",
    signsInWith: "key",
    finds: true,
    signIn: "AWS",
    page: "https://console.aws.amazon.com/iam/home#/users",
    allow:
      'Make a user there with an access key, and no more than the README lists under "Amazon S3": it may make buckets ' +
      "whose name starts with nntp2-, make them public, and list, read, write and delete in them.",
    regions: ["us-east-1", "us-west-2", "ca-central-1", "eu-west-1", "eu-central-1", "ap-southeast-2", "sa-east-1"],
  },
  gcore: {
    name: "Gcore",
    signsInWith: "token",
    finds: false,
    signIn: "GCORE",
    page: "https://portal.gcore.com/accounts/profile/api-tokens",
    allow:
      "Make a token there that may change your storage, and let it end soon. It makes the bucket and a key for it. " +
      "nntp2 keeps the key and not the token.",
    regions: ["s-ed1", "s-scl2"],
  },
  digitalocean: {
    name: "DigitalOcean Spaces",
    signsInWith: "key",
    finds: false,
    signIn: "DIGITALOCEAN",
    page: "https://cloud.digitalocean.com/spaces/access_keys",
    allow: "Make a key there with full access. One for a single bucket cannot make a new one.",
    regions: ["nyc3", "sfo3", "tor1", "ams3", "fra1", "lon1", "sgp1", "blr1", "syd1"],
  },
};

/** The name of a region goes in the address that the key signs in to, so nothing in it may end that part of the address. */
export const REGION = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** What the user says yes to before nntp2 makes a bucket at Amazon public. */
export const unusedNote = (buckets: readonly string[]): string =>
  `nntp2 made these in an earlier try, and nothing uses them. Delete them there yourself: ${buckets.join(", ")}`;

export const BLOCK_QUESTION =
  'Amazon S3 has a switch called "Block public access". It is on for every new bucket, and stops anyone from reading ' +
  "what is in it. nntp2 will make one new bucket for your posts, turn off for that bucket the part of the switch that " +
  "is about policies, and let anyone read each file in it whose address they know. Your other buckets, and the switch " +
  "for your whole account, stay as they are. Go on?";
