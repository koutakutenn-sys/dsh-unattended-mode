import z from '@deepseek-ai/schemastery';
import {
  COMMAND_NAME,
  DEFAULT_PROMPT,
  parseModeAction,
  createProjectionDefinition,
  buildStatusNotice,
  createInjectedMessage,
} from './lib/protocol.js';

export const name = 'dsh-unattended-mode';
export const inject = ['approval', 'permissionPresets', 'commands', 'sessionProjections', 'agents'];

/** The prompt is volatile so the UI can edit and persist it without reloading the plugin. */
export const Config = z.object({
  prompt: z.string().max(20000).default(DEFAULT_PROMPT).volatile(),
});

function readPrompt(config) {
  const value = config?.prompt;
  const prompt = value !== null && typeof value === 'object' && typeof value.get === 'function'
    ? value.get()
    : value;
  return typeof prompt === 'string' ? prompt : DEFAULT_PROMPT;
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Host side of dsh-unattended-mode.
 *
 * Per-session mode state is folded from successful command events by the
 * unattendedMode projection. This runtime only tracks live sessions whose
 * approval policy must be restored, and it injects model-facing context through
 * the official Agent inbox API.
 */
export async function apply(ctx, config = {}) {
  const projection = createProjectionDefinition();
  const projectionHandle = await ctx.sessionProjections.register(projection);
  /** @type {Map<string, { agent: any }>} */
  const active = new Map();
  const getPrompt = () => readPrompt(config);

  const isAuto = (agent) => {
    try {
      return ctx.permissionPresets.names.includes('auto')
        && ctx.permissionPresets.current(agent.session) === 'auto';
    } catch {
      return false;
    }
  };

  const effectivePolicy = (session) => ctx.approval.overrideOf(session) ?? ctx.approval.config?.policy ?? 'ask';

  const ensureNever = (agent) => {
    if (ctx.approval.overrideOf(agent.session) === 'never') return;
    ctx.approval.setPolicy(agent, 'never');
    // Auto review checks the durable override, not only the effective policy.
    // Keep that override present even when the configured default was already never.
    if (ctx.approval.overrideOf(agent.session) !== 'never') {
      agent.session.append('approval/policy', { policy: 'never' });
    }
  };

  const notify = (agent, enabled) => {
    agent.inject(createInjectedMessage(buildStatusNotice(enabled, enabled ? getPrompt() : undefined)));
  };

  const notifyBestEffort = (agent, enabled) => {
    try {
      notify(agent, enabled);
    } catch (error) {
      ctx.logger?.warn?.('dsh-unattended-mode: failed to inject mode status: %o', error);
    }
  };

  const enable = (agent) => {
    const sessionId = agent.session.id;
    if (!isAuto(agent)) {
      return {
        kind: 'error',
        text: 'Unattended mode requires the official Auto review preset on this session.',
      };
    }
    if (active.has(sessionId)) {
      return { kind: 'success', text: 'Unattended mode is already on.' };
    }
    const previousPolicy = effectivePolicy(agent.session);
    try {
      ensureNever(agent);
      active.set(sessionId, { agent });
      notify(agent, true);
    } catch (error) {
      active.delete(sessionId);
      try {
        if (previousPolicy !== 'never' && isAuto(agent) && ctx.approval.overrideOf(agent.session) === 'never') {
          ctx.approval.setPolicy(agent, previousPolicy);
        }
      } catch (rollbackError) {
        ctx.logger?.warn?.('dsh-unattended-mode: failed to roll back approval policy: %o', rollbackError);
      }
      return { kind: 'error', text: 'Failed to enable unattended mode: ' + errorText(error) };
    }
    return {
      kind: 'success',
      text: 'Unattended mode on. Auto Review denials are final; the enabled status and prompt will be injected on the next model step.',
    };
  };

  // Turning unattended mode off restores Auto review's normal ask policy.
  // If official controls already left Auto, their chosen policy stays untouched.
  const restorePolicy = (agent) => {
    if (!isAuto(agent)) return;
    if (ctx.approval.overrideOf(agent.session) !== 'never') return;
    ctx.approval.setPolicy(agent, 'ask');
  };

  const disable = (agent) => {
    const sessionId = agent.session.id;
    const entry = active.get(sessionId);
    if (entry === undefined) {
      return { kind: 'success', text: 'Unattended mode is already off.' };
    }
    // Remove first: restoring ask emits approval/policy, which must not look
    // like an external policy drift and inject a second disabled notice.
    active.delete(sessionId);
    try {
      restorePolicy(agent);
    } catch (error) {
      return { kind: 'error', text: 'Failed to restore approval policy: ' + errorText(error) };
    }
    notifyBestEffort(agent, false);
    return {
      kind: 'success',
      text: 'Unattended mode off. The disabled status will be injected on the next model step.',
    };
  };

  const syncAgent = (agent) => {
    let enabled = false;
    try {
      enabled = projectionHandle.stateOf(agent.session).view.enabled === true;
    } catch (error) {
      ctx.logger?.warn?.('dsh-unattended-mode: failed to read projection for session %s: %o', agent.session.id, error);
      return;
    }
    if (enabled) {
      // A resumed session with an enabled record re-enters unattended mode and
      // reasserts the durable never override Auto review expects here.
      active.set(agent.session.id, { agent });
      try {
        ensureNever(agent);
      } catch (error) {
        ctx.logger?.warn?.('dsh-unattended-mode: failed to reassert approval policy: %o', error);
      }
    } else {
      active.delete(agent.session.id);
    }
  };

  ctx.on('agent/created', ({ agent }) => { syncAgent(agent); });
  // An agent can be disposed before the plugin unloads (closing a session or
  // restarting the app). Write the safe policy back to its durable log so a
  // dormant session never remains in unattended mode without its UI/owner.
  ctx.on('agent/disposed', ({ agent }) => {
    if (!active.delete(agent.session.id)) return;
    try {
      if (isAuto(agent) && ctx.approval.overrideOf(agent.session) === 'never') {
        agent.session.append('approval/policy', { policy: 'ask' });
      }
    } catch (error) {
      ctx.logger?.warn?.('dsh-unattended-mode: failed to restore policy on agent disposal: %o', error);
    }
  });

  // Warn/disable when another official control changes the knobs that define
  // the mode. Externally setting approval ask or selecting a non-Auto preset
  // both end unattended mode and tell the model on its next step.
  ctx.on('session/event', (session, event) => {
    const entry = active.get(session.id);
    if (entry === undefined) return;
    const leftAuto = event.type === 'permission/preset' && event.data?.preset !== 'auto';
    const approvalReset = event.type === 'approval/policy' && event.data?.policy === 'ask';
    if (!leftAuto && !approvalReset) return;
    active.delete(session.id);
    notifyBestEffort(entry.agent, false);
  });

  ctx.commands.register({
    name: COMMAND_NAME,
    description: 'Enable or disable unattended mode for this session (requires Auto review)',
    input: { hint: '[on|off|status]' },
    handler: ({ agent, rawInput }) => {
      const verb = rawInput.trim().toLowerCase();
      if (verb === 'status') {
        return {
          kind: 'success',
          text: 'Unattended mode is ' + (active.has(agent.session.id) ? 'on' : 'off') + '.',
        };
      }
      const action = parseModeAction(rawInput);
      if (action === 'on') return enable(agent);
      if (action === 'off') return disable(agent);
      return { kind: 'error', text: 'Usage: /unattended-mode on|off|status' };
    },
  });

  for (const agent of ctx.agents.list()) syncAgent(agent);

  // Registered last so this cleanup owns first refusal during unload/reload.
  // Going through the normal command records a durable off transition; the
  // fallback still restores the policy if the command registry is already gone.
  ctx.effect(() => async () => {
    for (const [sessionId, entry] of [...active.entries()]) {
      let handled = false;
      try {
        const execution = await ctx.commands.execute(
          entry.agent,
          '/' + COMMAND_NAME + ' off',
          [],
          AbortSignal.timeout(2000),
        );
        handled = execution?.result?.kind === 'success';
      } catch (error) {
        ctx.logger?.warn?.('dsh-unattended-mode: off command during unload failed: %o', error);
      }
      if (handled) continue;
      const pending = active.get(sessionId);
      if (pending === undefined) continue;
      active.delete(sessionId);
      try {
        restorePolicy(pending.agent);
      } catch (error) {
        ctx.logger?.warn?.('dsh-unattended-mode: failed to restore approval policy during unload: %o', error);
      }
      notifyBestEffort(pending.agent, false);
    }
  }, 'dsh-unattended-mode: clean up active sessions on unload');
}
