import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, tokenize, incidentId, complete } from '../src/engine/cli.js';
import { toCsv, sanitizeCell } from '../src/engine/csv.js';

test('incident ids are accepted in any form', () => {
  assert.deepEqual(['2291', 'inc-2291', 'INC2291'].map(incidentId), Array(3).fill('INC-2291'));
  assert.equal(incidentId('payments'), null);
  assert.equal(incidentId(undefined), null);
});

test('commands parse into actions', () => {
  assert.deepEqual(parseCommand('ACK 2291'), { cmd: 'ack', args: ['INC-2291'], flags: {} });
  assert.deepEqual(parseCommand('sev inc-2291 SEV-3 --reason="internal only"').args, ['INC-2291', 3]);
  assert.deepEqual(parseCommand('postmortem generate INC-2290 --format=markdown'), { cmd: 'postmortem', args: ['INC-2290'], flags: { format: 'markdown' } });
  assert.deepEqual(parseCommand('note 2291 pool raised to 80').args, ['INC-2291', 'pool raised to 80']);
  assert.deepEqual(parseCommand('open 2291').args, ['INC-2291']);
  assert.deepEqual(tokenize('a "b c" d'), ['a', 'b c', 'd']);
  assert.deepEqual(tokenize('say "open'), ['say', 'open']);
});

test('a flag value in quotes keeps its spaces', () => {
  assert.equal(parseCommand('sev 2291 3 --reason="internal users only"').flags.reason, 'internal users only');
});

test('mistakes explain themselves', () => {
  const error = (s) => parseCommand(s).error;
  assert.deepEqual(['', 'ack', 'sev 2291', 'sev 2291 9', 'note 2291', 'blast', 'open', 'postmortem'].map(error), ['empty', 'need_incident', 'need_severity', 'need_severity', 'need_text', 'need_service', 'need_target', 'need_incident']);
  assert.equal(parseCommand('hlep').suggestion, 'help');
  assert.equal(parseCommand('xyzzyx').suggestion, null);
  assert.equal(error('constructor'), 'unknown');
});

test('tab completes to the longest common prefix', () => {
  const ctx = { incidents: ['INC-2291', 'INC-2290'], services: ['payments-api', 'payments-db'], pages: ['deck'] };
  assert.equal(complete('postm', ctx).value, 'postmortem ');
  assert.equal(complete('blast pay', ctx).value, 'blast payments-');
  assert.equal(complete('ack inc', ctx).value, 'ack INC-229');
  assert.equal(complete('open de', ctx).value, 'open deck ');
  assert.equal(complete('postmortem g', ctx).value, 'postmortem generate ');
  assert.equal(complete('ls a', ctx).value, 'ls alerts ');
  assert.equal(complete('ack zzz', ctx).value, 'ack zzz');
});

test('CSV neutralises formulas and escapes quotes', () => {
  assert.equal(sanitizeCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.deepEqual(['+1', '-1', '@a', '\tb'].map((v) => sanitizeCell(v)[0]), Array(4).fill("'"));
  assert.equal(sanitizeCell(-5), '-5');
  assert.equal(sanitizeCell(null), '');
  assert.equal(sanitizeCell(NaN), '');
  assert.equal(toCsv(['a', 'b'], [[1, 'x,y']]), 'a,b\r\n1,"x,y"');
});
