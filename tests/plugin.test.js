import test from 'node:test';
import assert from 'node:assert/strict';
import { apply as applyPlugin, Config } from '../index.js';
import { COMMAND_NAME, SOURCE_KIND } from '../lib/protocol.js';

function createHarness(options = {}) {
  const initialPreset = options.preset ?? 'auto';
  const autoLive = options.autoLive ?? true;
  const configApproval = options.configApproval ?? 'ask';
  const promptBox = { value: options.prompt ?? '默认测试 Prompt' };
  const events = new Map();
  const cleanups = [];
  let projection;
  let command;
  let commandSeq = 0;
  const sessions = new Map();
  const agents = new Map();
  const presetBySession = new Map();
  const approvalBySession = new Map();

  const ctx = {
    logger: { warn() {}, info() {}, error() {} },
    approval: {
      config: { policy: configApproval },
      overrideOf(session) {
        return approvalBySession.get(session.id);
      },
      setPolicy(agent, policy) {
        const previous = this.overrideOf(agent.session) ?? configApproval;
        if (previous === policy) return;
        approvalBySession.set(agent.session.id, policy);
        agent.session.append('approval/policy', { policy });
        agent.inject({
          id: 'policy-' + agent.session.log.length,
          role: 'user',
          content: [{ type: 'text', text: 'approval ' + previous + ' -> ' + policy }],
          source: { kind: 'user-approval' },
        });
      },
    },
    permissionPresets: {
      get names() { return ['workspace-write', 'danger-full-access', ...(autoLive ? ['auto'] : [])]; },
      current(session) { return presetBySession.get(session.id) ?? initialPreset; },
    },
    sessionProjections: {
      async register(definition) {
        projection = definition;
        return { stateOf(session) { return session.state; }, async dispose() {} };
      },
    },
    commands: {
      register(definition) { command = definition; return () => {}; },
      async execute(agent, line, _attachments, _signal) {
        if (line !== '/unattended-mode off') throw new Error('unexpected cleanup command ' + line);
        return executeCommand(agent, line);
      },
    },
    agents: {
      list() { return [...agents.values()]; },
      get(id) { return agents.get(id); },
    },
    on(type, handler) {
      if (!events.has(type)) events.set(type, []);
      events.get(type).push(handler);
      return () => {};
    },
    effect(fn) {
      const dispose = fn();
      if (typeof dispose === 'function') cleanups.push(dispose);
      return () => {};
    },
  };

  function makeAgent(id) {
    const session = {
      id,
      log: [],
      get state() { return this._state ?? (this._state = projection.init()); },
      append(type, data) {
        if (type === 'approval/policy') approvalBySession.set(this.id, data.policy);
        const seq = this.log.length;
        const ev = { seq, time: seq + 1, type, data };
        this.log.push(ev);
        this._state = projection.apply(this.state, ev);
        for (const handler of events.get('session/event') ?? []) handler(this, ev);
      },
    };
    const agent = {
      id,
      session,
      injections: [],
      inject(message) { this.injections.push(message); },
    };
    sessions.set(id, session);
    agents.set(id, agent);
    return agent;
  }

  async function executeCommand(agent, line) {
    const raw = line.slice('/unattended-mode'.length);
    const commandId = 'cmd-' + (++commandSeq);
    agent.session.append('command/run', { commandId, name: COMMAND_NAME, args: raw, source: { kind: 'user' } });
    const result = await command.handler({ commandId, agent, rawInput: raw, attachments: [], signal: new AbortController().signal });
    agent.session.append('command/done', {
      commandId,
      kind: result.kind,
      ...(result.text === undefined ? {} : { text: result.text }),
    });
    return { commandId, result };
  }

  return {
    ctx, promptBox, makeAgent, executeCommand,
    setPreset(agent, preset) {
      presetBySession.set(agent.session.id, preset);
      agent.session.append('permission/preset', { preset });
    },
    disposeAgent(agent) {
      agents.delete(agent.session.id);
      for (const handler of events.get('agent/disposed') ?? []) handler({ agent });
    },
    ownInjections(agent) { return agent.injections.filter(message => message.source.kind === SOURCE_KIND); },
    async init() {
      const config = { prompt: { get: () => promptBox.value } };
      await applyPlugin(ctx, config);
      return { command, projection };
    },
    async dispose() {
      for (const cleanup of cleanups.reverse()) await cleanup();
    },
  };
}

test('Config exposes a volatile prompt field with the default and enforces the 20000 character limit', () => {
  const config = Config({});
  assert.equal(typeof config.prompt.get(), 'string');
  assert.ok(config.prompt.get().length > 0);
  assert.equal(Config({ prompt: 'x'.repeat(20000) }).prompt.get().length, 20000);
  assert.throws(() => Config({ prompt: 'x'.repeat(20001) }));
});

test('enable injects enabled status + latest custom prompt and forces approval policy to never; disable restores ask and injects disabled status', async () => {
  const h = createHarness({ prompt: '初始 Prompt' });
  await h.init();
  const agent = h.makeAgent('s1');

  h.promptBox.value = '请自动推进\n完成全部检查';
  const on = await h.executeCommand(agent, '/unattended-mode on');
  assert.equal(on.result.kind, 'success');
  assert.equal(h.ctx.approval.overrideOf(agent.session), 'never');
  const enabledNotes = h.ownInjections(agent);
  assert.equal(enabledNotes.length, 1);
  assert.match(enabledNotes[0].content[0].text, /无人值守模式：已开启/);
  assert.match(enabledNotes[0].content[0].text, /请自动推进\n完成全部检查/);
  assert.equal(agent.session.state.view.enabled, true);

  const off = await h.executeCommand(agent, '/unattended-mode off');
  assert.equal(off.result.kind, 'success');
  assert.equal(h.ctx.approval.overrideOf(agent.session), 'ask');
  const notes = h.ownInjections(agent);
  assert.equal(notes.length, 2);
  assert.match(notes[1].content[0].text, /无人值守模式：已关闭/);
  assert.equal(agent.session.state.view.enabled, false);
});

test('enable refuses non-Auto sessions without side effects', async () => {
  const h = createHarness({ preset: 'workspace-write' });
  await h.init();
  const agent = h.makeAgent('s1');
  const result = await h.executeCommand(agent, '/unattended-mode on');
  assert.equal(result.result.kind, 'error');
  assert.equal(h.ctx.approval.overrideOf(agent.session), undefined);
  assert.equal(h.ownInjections(agent).length, 0);
});

test('commands are idempotent and malformed commands fail closed', async () => {
  const h = createHarness();
  await h.init();
  const agent = h.makeAgent('s1');
  const bad = await h.executeCommand(agent, '/unattended-mode dance');
  assert.equal(bad.result.kind, 'error');
  await h.executeCommand(agent, '/unattended-mode on');
  await h.executeCommand(agent, '/unattended-mode on');
  assert.equal(h.ownInjections(agent).length, 1);
  await h.executeCommand(agent, '/unattended-mode off');
  await h.executeCommand(agent, '/unattended-mode off');
  assert.equal(h.ownInjections(agent).length, 2);
});

test('leaving Auto review automatically disables unattended mode and injects the disabled status once', async () => {
  const h = createHarness();
  await h.init();
  const agent = h.makeAgent('s1');
  await h.executeCommand(agent, '/unattended-mode on');
  h.setPreset(agent, 'workspace-write');
  assert.equal(agent.session.state.view.enabled, false);
  assert.equal(h.ownInjections(agent).length, 2);
  assert.match(h.ownInjections(agent)[1].content[0].text, /无人值守模式：已关闭/);
  h.setPreset(agent, 'workspace-write');
  assert.equal(h.ownInjections(agent).length, 2);
});

test('an external approval policy drift to ask turns the mode off and notifies the model', async () => {
  const h = createHarness();
  await h.init();
  const agent = h.makeAgent('s1');
  await h.executeCommand(agent, '/unattended-mode on');
  h.ctx.approval.setPolicy(agent, 'ask');
  assert.equal(agent.session.state.view.enabled, false);
  assert.equal(h.ownInjections(agent).length, 2);
  assert.match(h.ownInjections(agent)[1].content[0].text, /无人值守模式：已关闭/);
});

test('plugin teardown turns an active mode off, clears projected state, and restores ask', async () => {
  const h = createHarness();
  await h.init();
  const agent = h.makeAgent('s1');
  await h.executeCommand(agent, '/unattended-mode on');
  assert.equal(agent.session.state.view.enabled, true);
  await h.dispose();
  assert.equal(agent.session.state.view.enabled, false);
  assert.equal(h.ctx.approval.overrideOf(agent.session), 'ask');
  assert.match(h.ownInjections(agent).at(-1).content[0].text, /无人值守模式：已关闭/);
});

test('disabling restores ask even when the effective policy before enabling was already never', async () => {
  const h = createHarness({ configApproval: 'never' });
  await h.init();
  const agent = h.makeAgent('s1');
  assert.equal(h.ctx.approval.overrideOf(agent.session), undefined);
  const on = await h.executeCommand(agent, '/unattended-mode on');
  assert.equal(on.result.kind, 'success');
  assert.equal(h.ctx.approval.overrideOf(agent.session), 'never', 'never must be a durable override, not only a configured default');
  const off = await h.executeCommand(agent, '/unattended-mode off');
  assert.equal(off.result.kind, 'success');
  assert.equal(h.ctx.approval.overrideOf(agent.session), 'ask');
  assert.deepEqual(agent.session.state.view, { enabled: false });
});

test('agent disposal ends unattended mode durably so dormant sessions cannot remain stuck at never', async () => {
  const h = createHarness();
  await h.init();
  const agent = h.makeAgent('s1');
  await h.executeCommand(agent, '/unattended-mode on');
  assert.equal(agent.session.state.view.enabled, true);
  h.disposeAgent(agent);
  assert.deepEqual(agent.session.state.view, { enabled: false });
  assert.equal(h.ctx.approval.overrideOf(agent.session), 'ask');
  const injections = h.ownInjections(agent).length;
  await h.dispose();
  assert.equal(h.ownInjections(agent).length, injections, 'teardown must not touch an already-cleaned session');
});
