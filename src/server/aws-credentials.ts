import { awsCredentialsProvider } from "@vercel/oidc-aws-credentials-provider";

/**
 * On Vercel: short-lived credentials from the project's OIDC token (AWS_ROLE_ARN), no stored keys.
 * Elsewhere: the default AWS chain (env keys, a CLI profile, or the fake S3 locally).
 */
export function awsCredentials() {
  const roleArn = process.env.AWS_ROLE_ARN;
  return roleArn ? awsCredentialsProvider({ roleArn }) : undefined;
}
