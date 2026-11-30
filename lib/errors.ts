export class UserInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserInputError";
  }
}

export class RateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RateLimitError";
  }
}

export class BudgetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BudgetError";
  }
}

export function statusFor(error: unknown): number {
  if (error instanceof UserInputError) return 400;
  if (error instanceof BudgetError) return 402;
  if (error instanceof RateLimitError) return 429;
  return 500;
}
