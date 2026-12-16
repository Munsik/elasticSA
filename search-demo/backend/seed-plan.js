export const index = 'enterprise-knowledge';
const owner = 'es-hybrid-search-lab/search-demo';

export function parseArgs(args) {
  const flags = new Set();
  let count = 100_000;
  for (const arg of args) {
    const flag = arg.split('=')[0];
    if (flags.has(flag)) throw new Error(`Duplicate flag: ${flag}`);
    flags.add(flag);
    if (/^--count=[1-9]\d*$/.test(arg)) {
      count = Number(arg.slice(8));
      if (!Number.isSafeInteger(count)) throw new Error('Invalid count');
    } else if (!['--dry-run', '--append', '--force'].includes(arg)) {
      throw new Error('Use --count=<positive integer>, --dry-run, --append or --force');
    }
  }
  const append = flags.has('--append');
  const force = flags.has('--force');
  if (append && force) throw new Error('Choose either --append or --force');
  return { count, append, force, dryRun: flags.has('--dry-run') };
}

async function inspect(es) {
  const mappings = await es.indices.getMapping({ index });
  if (Object.keys(mappings).length !== 1 || mappings[index]?.mappings?._meta?.seedOwner !== owner) {
    throw new Error('Unmarked index or alias. Use a separate demo deployment. No changes made.');
  }
}

// Return true only when the caller may start bulk indexing.
export async function prepare(es, mapping, options, confirm, log = console.log) {
  const info = await es.info();
  const exists = await es.indices.exists({ index });
  const target = `${info.cluster_name} / ${info.cluster_uuid} / ${index}`;
  log(`Elasticsearch ${info.version.number} · ${target} · ${options.count} docs`);
  if (exists) {
    await inspect(es);
    if (!options.force && !options.append) throw new Error('Index exists. Choose --append or --force.');
  } else if (options.append) {
    throw new Error('Cannot append to a missing index');
  }
  const recreate = exists && options.force;
  log((options.dryRun ? '[dry-run] ' : '') + (recreate ? 'DELETE and recreate' : exists ? 'Append' : 'Create'));
  if (options.dryRun) return false;
  if (recreate) {
    const uuid = info.cluster_uuid;
    if (!uuid || uuid === '_na_' || !await confirm(`${uuid}/${index}`)) {
      throw new Error('Deletion cancelled');
    }
    await inspect(es);
    await es.indices.delete({ index });
  }
  if (!exists || recreate) {
    await es.indices.create({
      ...mapping, index,
      mappings: { ...mapping.mappings, _meta: { ...mapping.mappings._meta, seedOwner: owner } },
    });
  }
  return true;
}
