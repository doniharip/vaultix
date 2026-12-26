import sdk from "../../sdk/package.json";

const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
/** The address of the website in examples. Pages are built once, so it cannot come from the request. */
export const SITE = host ? `https://${host}` : "http://localhost:3000";
/** Made by `npm run build`, see scripts in package.json. */
export const SDK_PACKAGE = `${SITE}/vaultix-sdk-${sdk.version}.tgz`;
