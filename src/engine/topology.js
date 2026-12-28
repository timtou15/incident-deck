/**
 * Service graph. `deps` point from a caller to what it calls, so a failure
 * travels the other way: from a dependency to everything that depends on it.
 */
export function createTopology(services) {
  const byId = new Map(services.map((x) => [x.id, x]));
  const callers = new Map(services.map((x) => [x.id, []]));
  for (const x of services) for (const d of x.deps) {
    if (!byId.has(d)) throw new Error(`${x.id} depends on unknown service ${d}`);
    callers.get(d).push(x.id);
  }

  const walk = (start, next) => {
    const hops = new Map([[start, 0]]);
    const queue = [start];
    while (queue.length) {
      const id = queue.shift();
      for (const n of next(id)) if (!hops.has(n)) { hops.set(n, hops.get(id) + 1); queue.push(n); }
    }
    return hops;
  };
  const known = (id) => byId.has(id);
  const upstream = new Map();
  /** Everything `id` needs to work → hops. */
  const dependencies = (id) => {
    if (!upstream.has(id)) upstream.set(id, known(id) ? walk(id, (x) => byId.get(x).deps) : new Map());
    return upstream.get(id);
  };
  /** Everything that breaks if `id` breaks → hops. This is the blast radius. */
  const blastRadius = (id) => (known(id) ? walk(id, (x) => callers.get(x)) : new Map());

  /**
   * Hops between two services when one needs the other, or Infinity. Two services
   * that merely share a dependency are not related: that would merge everything
   * that uses the message bus into a single incident.
   */
  const distance = (a, b) => Math.min(dependencies(a).get(b) ?? Infinity, dependencies(b).get(a) ?? Infinity);

  /**
   * Probable origin of a set of failing services: the one that explains most of the
   * others by depending on nothing that is also failing. `explains` lists the failing
   * services that need it, directly or not.
   */
  function probableOrigin(ids) {
    const failing = [...new Set(ids)].filter(known);
    const ranked = failing.map((id) => ({
      id,
      explains: failing.filter((x) => x !== id && dependencies(x).has(id)),
      failingDeps: failing.filter((x) => x !== id && dependencies(id).has(x)).length,
    })).sort((a, b) => b.explains.length - a.explains.length || a.failingDeps - b.failingDeps || a.id.localeCompare(b.id));
    return ranked[0] ?? null;
  }

  return { dependencies, blastRadius, distance, probableOrigin, callersOf: (id) => callers.get(id) ?? [] };
}
