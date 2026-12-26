/** Small portable story-graph documents for the checker's and the command's tests. */

interface Options {
  /** Module ids this campaign includes. */
  readonly includes?: readonly string[];
  /** A choice label key with no string behind it. */
  readonly missingKey?: string;
  readonly strings?: Readonly<Record<string, string>>;
  /** Adds a node nothing reaches, which story-graph validation warns about. */
  readonly orphan?: boolean;
  /** Adds a choice that counts up without limit, so the search cannot finish. */
  readonly counter?: boolean;
}

export function storyDocument(id: string, options: Options = {}): unknown {
  const includes = options.includes ?? [];
  const document = {
    formatVersion: 2,
    catalog: { title: id, description: id, duration: "short", contentNotice: "none", featured: false },
    campaign: {
      id,
      kindId: "story-graph",
      version: "1.0.0",
      titleKey: `${id}.title`,
      content: {
        descriptionKey: `${id}.desc`,
        variables: options.counter ? { n: { type: "int", initial: 0 } } : {},
        startNodeId: "start",
        achievements: [],
        module: { inputs: [], outputs: [] },
        nodes: {
          start: { id: "start", kind: "choice", textKey: `${id}.start`, choices: [
            { id: "go", labelKey: options.missingKey ?? `${id}.go`, goto: "end" },
            ...(options.counter ? [{ id: "more", labelKey: `${id}.go`, effects: [{ op: "increment", var: "n", by: 1 }], goto: "start" }] : []),
          ] },
          end: { id: "end", kind: "ending", textKey: `${id}.end`, endingId: "done" },
          ...(options.orphan ? { orphan: { id: "orphan", kind: "ending", textKey: `${id}.end`, endingId: "never" } } : {}),
        },
      },
      ...(includes.length === 0
        ? {}
        : { includes: includes.map((target) => ({ alias: target, ref: { id: target, version: "1.0.0" }, binding: { exits: { done: "end" } } })) }),
    },
    strings: {
      [`${id}.title`]: id,
      [`${id}.desc`]: id,
      [`${id}.start`]: id,
      [`${id}.go`]: id,
      [`${id}.end`]: id,
      ...options.strings,
    },
  };
  return document;
}

