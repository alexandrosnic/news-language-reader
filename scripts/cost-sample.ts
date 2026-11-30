import 'dotenv/config';
import { getSource } from '@/feeds/sources';
import { readFeed } from '@/feeds/read';
import { callModel } from '@/translate/translate';
import { formatTables, parseArgs, runSample, writeRecords } from '@/translate/costSample';

// Owner's evaluation tool: translates up to N current feed items with each model for each target, prints
// tokens and cost, and saves the records under work/cost-sample/. Makes live (paid) API calls.
// Nothing is written to the database, and the source does not need to be approved.
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY is not set. Put it in .env (see .env.example); this script calls the paid API.');
  }
  const source = getSource(args.source);
  if (!source) throw new Error(`Unknown source "${args.source}"`);
  if (!/^https?:\/\//.test(source.feedUrl)) {
    throw new Error(`Source ${source.id} has no confirmed feed address (feedUrl is "${source.feedUrl}")`);
  }

  const res = await fetch(source.feedUrl);
  if (!res.ok) throw new Error(`Feed ${source.feedUrl} returned ${res.status}`);
  const { entries } = await readFeed(source, await res.text());
  const items = entries.slice(0, args.items);
  console.log(
    `${source.id}: ${items.length} items (asked for ${args.items}), ${args.models.length} models x ${args.targets.length} targets = ${items.length * args.models.length * args.targets.length} calls`,
  );

  const cells = await runSample({
    items,
    home: source.homeLang,
    models: args.models,
    targets: args.targets,
    call: ({ model, ...rest }) => callModel(model, rest),
  });
  console.log(formatTables(cells));
  writeRecords('work/cost-sample', cells);
  console.log('Records written under work/cost-sample/<model>/<target>/');
}

main().catch((err) => {
  console.error(`cost-sample: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
