// Your error classes.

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
