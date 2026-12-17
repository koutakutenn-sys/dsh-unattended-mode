import { randomUUID } from 'node:crypto';

/** Canonical command name and wire identifiers. */
export const COMMAND_NAME = 'unattended-mode';
export const SOURCE_KIND = 'unattended-mode';
export const DEFAULT_PROMPT = '你正在无人值守模式下工作。请直接持续推进当前任务，直到完成或确实被阻塞；不要等待用户确认。严格遵循当前审批策略：Auto Review 拒绝的工具调用不会执行，也不要尝试绕过拒绝。结束前给出已完成内容、验证结果和任何未解决事项。';

const ACTIONS = new Map([
  ['on', 'on'], ['enable', 'on'], ['start', 'on'],
  ['off', 'off'], ['disable', 'off'], ['stop', 'off'],
]);

/**
 * Parse the first verb of the plugin command's raw input.
 * @param {unknown} rawInput text after the command name.
 * @returns {'on' | 'off' | 'unknown'} normalized action.
 */
export function parseModeAction(rawInput) {
  if (typeof rawInput !== 'string') return 'unknown';
  const first = rawInput.trim().split(/\s+/u, 1)[0]?.toLowerCase() ?? '';
  return ACTIONS.get(first) ?? 'unknown';
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function viewOf(enabled) {
  return Object.freeze({ enabled });
}

const stateSchema = {
  parse(value) {
    if (!isRecord(value) || typeof value.enabled !== 'boolean' || !Array.isArray(value.pending)
      || !isRecord(value.view) || value.view.enabled !== value.enabled) {
      throw new TypeError('invalid unattendedMode projection state');
    }
    for (const entry of value.pending) {
      if (!isRecord(entry) || typeof entry.commandId !== 'string'
        || (entry.action !== 'on' && entry.action !== 'off')) {
        throw new TypeError('invalid unattendedMode pending command');
      }
    }
    return value;
  },
};

const viewSchema = {
  parse(value) {
    if (!isRecord(value) || typeof value.enabled !== 'boolean') {
      throw new TypeError('invalid unattendedMode projection view');
    }
    return value;
  },
};

/** Fold one completed command into the enabled bit. */
function settle(state, commandId, kind) {
  const index = state.pending.findIndex(entry => entry.commandId === commandId);
  if (index < 0) return state;
  const entry = state.pending[index];
  const pending = state.pending.filter((_, at) => at !== index);
  if (kind !== 'success') {
    return { enabled: state.enabled, pending, view: state.view };
  }
  const enabled = entry.action === 'on';
  return {
    enabled,
    pending,
    view: enabled === state.enabled ? state.view : viewOf(enabled),
  };
}

/**
 * Create the client-visible, log-derived unattended-mode projection.
 * It only trusts completed commands of this plugin and existing policy events.
 */
export function createProjectionDefinition() {
  return {
    key: 'unattendedMode',
    stateVersion: 1,
    stateSchema,
    init: () => ({ enabled: false, pending: [], view: viewOf(false) }),
    apply(state, event) {
      switch (event.type) {
        case 'command/run': {
          if (event.data?.name !== COMMAND_NAME) return state;
          const action = parseModeAction(event.data.args ?? '');
          if (action !== 'on' && action !== 'off') return state;
          if (typeof event.data.commandId !== 'string') return state;
          return {
            enabled: state.enabled,
            pending: [...state.pending, { commandId: event.data.commandId, action }],
            view: state.view,
          };
        }
        case 'command/done':
          if (typeof event.data?.commandId !== 'string') return state;
          return settle(state, event.data.commandId, event.data.kind);
        case 'permission/preset':
          if (event.data?.preset === 'auto' || !state.enabled) return state;
          return { enabled: false, pending: state.pending, view: viewOf(false) };
        case 'approval/policy':
          if (event.data?.policy !== 'ask' || !state.enabled) return state;
          return { enabled: false, pending: state.pending, view: viewOf(false) };
        default:
          return state;
      }
    },
    wire: { view: state => state.view, viewSchema, summary: false },
  };
}

/**
 * Build the model-visible status notice. While enabled it carries the configured
 * prompt verbatim; while disabled it explicitly withdraws that prompt.
 * @param {boolean} enabled current mode state.
 * @param {string | undefined} prompt user-configured prompt.
 * @returns plain text for the injected user-role message.
 */
export function buildStatusNotice(enabled, prompt) {
  if (enabled) {
    const body = typeof prompt === 'string' && prompt.trim() !== '' ? prompt : '（未填写自定义 Prompt）';
    return [
      '[无人值守模式：已开启 / Unattended mode: ENABLED]',
      '用户已为当前会话开启无人值守模式。Auto Review 的审批策略已设为 "never"：被审核拒绝的工具调用会立即被拒绝且不会询问用户，并以 AUTO_REVIEW_DENIED 返回。请遵循当前审批策略，不要等待用户确认，也不要尝试绕过拒绝。',
      '',
      '用户配置的无人值守 Prompt：',
      body,
    ].join('\n');
  }
  return [
    '[无人值守模式：已关闭 / Unattended mode: DISABLED]',
    '用户已关闭当前会话的无人值守模式。此前注入的无人值守 Prompt 不再适用。请继续遵循当前会话的审批策略和其他仍然有效的用户指令。',
  ].join('\n');
}

/**
 * Create one identified, frozen user-role context message. A dedicated source
 * kind keeps these notices distinguishable from direct human instructions.
 * @param {string} text notice body.
 * @param {string} [id] stable message id, primarily for tests.
 */
export function createInjectedMessage(text, id = randomUUID()) {
  return Object.freeze({
    id,
    role: 'user',
    content: Object.freeze([Object.freeze({ type: 'text', text })]),
    source: Object.freeze({ kind: SOURCE_KIND }),
  });
}
