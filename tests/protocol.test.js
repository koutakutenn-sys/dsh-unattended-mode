import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PROMPT,
  COMMAND_NAME,
  SOURCE_KIND,
  parseModeAction,
  createProjectionDefinition,
  buildStatusNotice,
  createInjectedMessage,
} from '../lib/protocol.js';

function event(seq, type, data) {
  return { seq, time: seq + 1, type, data };
}

test('parseModeAction accepts on/off aliases and rejects malformed input', () => {
  assert.equal(parseModeAction(' on '), 'on');
  assert.equal(parseModeAction('enable'), 'on');
  assert.equal(parseModeAction('off'), 'off');
  assert.equal(parseModeAction('STOP'), 'off');
  assert.equal(parseModeAction(''), 'unknown');
  assert.equal(parseModeAction('prompt hello'), 'unknown');
});

test('projection only changes on completed unattended commands and keeps failed/dirty commands inert', () => {
  const { init, apply, wire } = createProjectionDefinition();
  const start = init();
  assert.deepEqual(wire.view(start), { enabled: false });

  const running = apply(start, event(1, 'command/run', { commandId: 'c1', name: COMMAND_NAME, args: ' on', source: { kind: 'user' } }));
  assert.equal(running.enabled, false);
  assert.equal(wire.view(running), wire.view(start), 'pending work must not publish a changed wire view');

  const foreignDone = apply(running, event(2, 'command/done', { commandId: 'other', kind: 'success', text: 'ok' }));
  assert.equal(foreignDone, running, 'unrelated command settlement must keep the state reference');

  const failed = apply(running, event(3, 'command/done', { commandId: 'c1', kind: 'error', text: 'denied' }));
  assert.equal(failed.enabled, false);

  const enabledRun = apply(failed, event(4, 'command/run', { commandId: 'c2', name: COMMAND_NAME, args: 'on', source: { kind: 'user' } }));
  const enabled = apply(enabledRun, event(5, 'command/done', { commandId: 'c2', kind: 'success', text: 'enabled' }));
  assert.deepEqual(wire.view(enabled), { enabled: true });

  const disabledRun = apply(enabled, event(6, 'command/run', { commandId: 'c3', name: COMMAND_NAME, args: 'off', source: { kind: 'user' } }));
  const disabled = apply(disabledRun, event(7, 'command/done', { commandId: 'c3', kind: 'success', text: 'disabled' }));
  assert.deepEqual(wire.view(disabled), { enabled: false });
});

test('leaving Auto review or changing the approval policy back to ask disables the projected mode', () => {
  const { init, apply, wire } = createProjectionDefinition();
  let state = init();
  state = apply(state, event(1, 'command/run', { commandId: 'on-1', name: COMMAND_NAME, args: 'on', source: { kind: 'user' } }));
  state = apply(state, event(2, 'command/done', { commandId: 'on-1', kind: 'success', text: 'enabled' }));
  assert.equal(wire.view(state).enabled, true);

  const sameAuto = apply(state, event(3, 'permission/preset', { preset: 'auto' }));
  assert.equal(sameAuto, state);
  const retriedNever = apply(state, event(4, 'approval/policy', { policy: 'never' }));
  assert.equal(retriedNever, state);

  const askDrift = apply(state, event(5, 'approval/policy', { policy: 'ask' }));
  assert.deepEqual(wire.view(askDrift), { enabled: false });

  const leftAuto = apply(state, event(6, 'permission/preset', { preset: 'workspace-write' }));
  assert.deepEqual(wire.view(leftAuto), { enabled: false });
});

test('state schema rejects corrupt persisted state', () => {
  const { stateSchema } = createProjectionDefinition();
  assert.throws(() => stateSchema.parse({ enabled: 'yes' }));
  const valid = createProjectionDefinition().init();
  assert.equal(stateSchema.parse(valid), valid);
});

test('status notices explicitly distinguish enabled and disabled and include the configured prompt only while enabled', () => {
  const custom = '第一行\n第二行 <tag> & "quotes"';
  const enabled = buildStatusNotice(true, custom);
  assert.match(enabled, /无人值守模式：已开启/);
  assert.match(enabled, /AUTO_REVIEW_DENIED/);
  assert.ok(enabled.includes(custom), 'configured prompt must be injected verbatim');
  const disabled = buildStatusNotice(false, custom);
  assert.match(disabled, /无人值守模式：已关闭/);
  assert.ok(!disabled.includes(custom), 'disabled notice must not re-inject the custom prompt');
  assert.match(buildStatusNotice(true, ''), /未填写自定义 Prompt/);
  assert.ok(DEFAULT_PROMPT.length > 0);
});

test('injected messages are user-role context with a dedicated source kind', () => {
  const message = createInjectedMessage('hello', 'fixed-id');
  assert.equal(message.id, 'fixed-id');
  assert.equal(message.role, 'user');
  assert.deepEqual(message.content, [{ type: 'text', text: 'hello' }]);
  assert.deepEqual(message.source, { kind: SOURCE_KIND });
  assert.ok(Object.isFrozen(message));
});
