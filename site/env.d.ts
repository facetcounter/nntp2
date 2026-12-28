/** The plans in `docs/plans/`, read by `scripts/site.ts` when the site is served or built. */
declare module "virtual:plans" {
  const plans: readonly import("./roadmap.ts").Plan[];
  export default plans;
}

declare module "*.css";
