// Reference solution — Module 6: Sign-up Validation

export class AppError extends Error {
  constructor(message, { code, cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = new.target.name;
    this.code = code;
  }
}

export class ValidationError extends AppError {
  constructor(fields) {
    super("Invalid input", { code: "VALIDATION" });
    this.fields = fields;
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateSignup(form) {
  const fields = {};
  const name = String(form.name ?? "").trim();
  const email = String(form.email ?? "").trim().toLowerCase();
  const password = String(form.password ?? "");
  const ageText = String(form.age ?? "").trim();
  const age = ageText === "" ? NaN : Number(ageText);

  if (!name) fields.name = "is required";
  if (!EMAIL.test(email)) fields.email = "is invalid";
  if (password.length < 8) fields.password = "must be at least 8 characters";
  else if (!/\d/.test(password)) fields.password = "must contain a number";
  if (!Number.isInteger(age) || age < 13 || age > 120) fields.age = "must be a whole number from 13 to 120";

  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { name, email, age };
}

export function checkSignup(form) {
  try {
    return { ok: true, value: validateSignup(form) };
  } catch (err) {
    if (err instanceof ValidationError) return { ok: false, errors: err.fields };
    throw err;
  }
}

export function parseSettings(text) {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new AppError("Settings are corrupted", { code: "BAD_SETTINGS", cause: err });
  }
}
