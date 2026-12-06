// A typed pipeline.

export class Pipeline<In, Out> {
  private constructor(private readonly steps: ReadonlyArray<(value: unknown) => unknown>) {}

  static start<T>(): Pipeline<T, T> {
    return new Pipeline<T, T>([]);
  }

  pipe<Next>(fn: (value: Out) => Next): Pipeline<In, Next> {
    return new Pipeline<In, Next>([...this.steps, fn as (value: unknown) => unknown]);
  }

  run(input: In): Out {
    return this.steps.reduce<unknown>((acc, step) => step(acc), input) as Out;
  }
}
