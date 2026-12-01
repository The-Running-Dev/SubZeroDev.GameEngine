/** S150.4: a factory whose result has sessions but no saves. */
export default () => ({ sessions: { get: async () => undefined, put: async () => undefined } });
