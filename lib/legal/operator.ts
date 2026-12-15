/**
 * Who runs the service, for the privacy policy and the terms. The operator
 * pastes these in the hosting settings; nothing here is secret.
 */
export interface OperatorDetails {
  name: string | null;
  address: string | null;
  email: string | null;
}

export const OPERATOR_ENV = ["OPERATOR_NAME", "OPERATOR_ADDRESS", "OPERATOR_EMAIL"] as const;

type Env = Record<string, string | undefined>;

function value(env: Env, key: string): string | null {
  const text = env[key]?.trim();
  return text ? text : null;
}

export function operatorDetails(env: Env = process.env): OperatorDetails {
  const email = value(env, "OPERATOR_EMAIL");
  return {
    name: value(env, "OPERATOR_NAME"),
    address: value(env, "OPERATOR_ADDRESS"),
    // A value without "@" is a typo, not an address people can write to.
    email: email && email.includes("@") ? email : null,
  };
}

export function operatorComplete(details: OperatorDetails): boolean {
  return Boolean(details.name && details.address && details.email);
}
