/**
 * Who runs the service, for the privacy policy and the terms. The operator
 * pastes these in the hosting settings; nothing here is secret.
 */
export interface OperatorDetails {
  name: string | null;
  address: string | null;
  email: string | null;
  /** Optional: a phone number for the Impressum (quick contact, § 5 DDG). */
  phone?: string | null;
  /** Optional: VAT ID (USt-IdNr.), only when the business has one. */
  vatId?: string | null;
}

export const OPERATOR_ENV = ["OPERATOR_NAME", "OPERATOR_ADDRESS", "OPERATOR_EMAIL"] as const;
/** Shown in the Impressum when set; the legal pages work without them. */
export const OPERATOR_OPTIONAL_ENV = ["OPERATOR_PHONE", "OPERATOR_VAT_ID"] as const;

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
    phone: value(env, "OPERATOR_PHONE"),
    vatId: value(env, "OPERATOR_VAT_ID"),
  };
}

export function operatorComplete(details: OperatorDetails): boolean {
  return Boolean(details.name && details.address && details.email);
}
