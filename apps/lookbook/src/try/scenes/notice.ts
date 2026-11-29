import type {StageArtProblem} from '@spearwolf/twopoint5d';

// whether a reason names `name` already: the library quotes a name as a JSON string does (describeValue())
const names = (reason: string, name: string | undefined): boolean => name !== undefined && reason.includes(JSON.stringify(name));

/**
 * The problems of a `StageArt` as one line for the visitor, `undefined` where there are none. A problem
 * is prefixed with its file, or else with its layer, where its reason does not name either already; a
 * problem of the source as a whole is its reason alone.
 */
export function artNotice(problems: readonly StageArtProblem[]): string | undefined {
  if (problems.length === 0) return undefined;
  const items = problems.map(({layer, reason, url}) => {
    if (names(reason, url) || names(reason, layer)) return reason;
    const where = url ?? layer;
    return where === undefined ? reason : `${where}: ${reason}`;
  });
  const what = problems.length === 1 ? 'one thing' : `${problems.length} things`;
  return `The page draws what it could read of the layers and leaves out ${what} — ${items.join('; ')}.`;
}
