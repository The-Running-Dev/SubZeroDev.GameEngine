// The fence is off for this measurement (factory.ts), so the copied adapter calls none of these.
const unused = (): never => { throw new Error("admission is fenced off for the GE-05 measurement"); };
export const admits = unused, dependenciesOf = unused, lineageOf = unused, recordDependencies = unused, undeleted = unused;
