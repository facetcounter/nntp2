# Explainers in the app

Show the explanations of the cryptography beside the feature they are about
in the app, such as behind a "How does this work?" link. The site has them:
[encryption-explainers](../done/encryption-explainers.md). The app has none.

## Open questions

1. Whether the app shows them from the same source as the site's,
   `site/contexts.ts`.
2. Who checks them against the code when the code changes. A wrong
   explainer is worse than none, because the user decides what to trust
   from it.
3. Whether they are translated with the rest of the app:
   [localization](localization.md).
