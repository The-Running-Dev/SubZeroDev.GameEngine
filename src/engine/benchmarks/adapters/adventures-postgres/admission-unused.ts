// The fence is off for this measurement (postgres-persistence.ts), so none of these is called.
const unused = (): never => { throw new Error("admission is fenced off for the GE-05 measurement"); };
export const admits = unused, dependenciesOf = unused, lineageOf = unused, recordDependencies = unused, undeleted = unused;
