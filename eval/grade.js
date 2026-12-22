const compact = (text) => text.toLowerCase().replace(/[\s×·]+/g, (gap) => (gap.trim() ? '*' : ''));

/**
 * Grades one explanation against its known answer.
 * @returns {string[]} What was wrong, or an empty list
 */
export function grade(testCase, result) {
  const text = result.sentences.map((sentence) => sentence.text).join(' ');
  const failures = [];
  for (const pattern of testCase.mustSay) {
    if (!pattern.test(text)) failures.push(`did not say ${pattern}`);
  }
  for (const pattern of testCase.mustNotSay ?? []) {
    if (pattern.test(text)) failures.push(`said ${pattern}`);
  }
  if (!testCase.time.map(compact).includes(compact(result.complexity.time))) {
    failures.push(`time was ${result.complexity.time}, expected ${testCase.time[0]}`);
  }
  if (testCase.needsLimitation && !result.limitation) {
    failures.push('did not say what it could not see');
  }
  if (result.status !== 'checked') failures.push('names or lines failed the check');
  return failures;
}
