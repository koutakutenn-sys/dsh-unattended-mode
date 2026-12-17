window.__ModuleLoader__.load({
  id: 'dsh-unattended-mode',
  factory(require) {
    const React = require('react');
    const { createPortal } = require('react-dom');
    const h = React.createElement;
    const { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } = React;

    const NS = 'unattended-mode';
    const SETTINGS_NS = 'dsh-unattended-mode';
    const MAX_PROMPT_LENGTH = 20000;

    const zh = {
      'toggle.label': '无人值守',
      'toggle.enable.title': '启用无人值守模式：Auto Review 的拒绝立即生效（AUTO_REVIEW_DENIED），并在下一轮注入自定义 Prompt',
      'toggle.disable.title': '无人值守模式已开启 — 点击关闭，并在下一轮通知模型',
      'toggle.enable.aria': '启用无人值守模式',
      'toggle.disable.aria': '关闭无人值守模式',
      'edit.title': '编辑无人值守 Prompt',
      'edit.aria': '编辑无人值守 Prompt',
      'error.generic': '无人值守模式操作失败。',
      'panel.title': '无人值守 Prompt',
      'panel.desc': '开启时在下一轮注入模型；关闭时向模型注入无人值守模式已关闭的状态。',
      'panel.loading': '正在读取 Prompt…',
      'panel.promptLabel': 'Prompt 内容',
      'panel.placeholder': '填写无人值守模式下希望模型遵循的提示词…',
      'panel.save': '保存',
      'panel.saving': '保存中…',
      'panel.saved': '已保存',
      'panel.cancel': '取消',
      'panel.close': '关闭',
      'panel.readonly': '当前配置不可写。',
      'panel.retry': '重试',
      'panel.loadError': '无法读取 Prompt。',
      'panel.saveError': '保存 Prompt 失败。',
      'defaultPrompt': '你正在无人值守模式下工作。请直接持续推进当前任务，直到完成或确实被阻塞；不要等待用户确认。严格遵循当前审批策略：Auto Review 拒绝的工具调用不会执行，也不要尝试绕过拒绝。结束前给出已完成内容、验证结果和任何未解决事项。',
    };

    const en = {
      'toggle.label': 'Unattended',
      'toggle.enable.title': 'Enable unattended mode: Auto Review denials become final (AUTO_REVIEW_DENIED) and your prompt is injected on the next step',
      'toggle.disable.title': 'Unattended mode is on — click to turn it off and tell the model on the next step',
      'toggle.enable.aria': 'Enable unattended mode',
      'toggle.disable.aria': 'Disable unattended mode',
      'edit.title': 'Edit unattended prompt',
      'edit.aria': 'Edit unattended prompt',
      'error.generic': 'Unattended mode action failed.',
      'panel.title': 'Unattended prompt',
      'panel.desc': 'Injected on the next step when enabled; disabling injects a notice that unattended mode is off.',
      'panel.loading': 'Loading prompt…',
      'panel.promptLabel': 'Prompt',
      'panel.placeholder': 'Write the instructions the model should follow in unattended mode…',
      'panel.save': 'Save',
      'panel.saving': 'Saving…',
      'panel.saved': 'Saved',
      'panel.cancel': 'Cancel',
      'panel.close': 'Close',
      'panel.readonly': 'Configuration is currently read-only.',
      'panel.retry': 'Retry',
      'panel.loadError': 'Could not load the prompt.',
      'panel.saveError': 'Could not save the prompt.',
      'defaultPrompt': '你正在无人值守模式下工作。请直接持续推进当前任务，直到完成或确实被阻塞；不要等待用户确认。严格遵循当前审批策略：Auto Review 拒绝的工具调用不会执行，也不要尝试绕过拒绝。结束前给出已完成内容、验证结果和任何未解决事项。',
    };

    const STYLES = [
      '.dsh-um-wrap{display:inline-flex;align-items:center;gap:2px;min-width:0}',
      '.dsh-um-chip{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 8px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:20px;font-weight:500;white-space:nowrap;cursor:pointer}',
      '@media (hover:hover){.dsh-um-chip:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}',
      '.dsh-um-chip[data-active="true"]{background:var(--dsw-alias-state-business-tertiary);color:var(--dsw-alias-state-business-primary)}',
      '@media (hover:hover){.dsh-um-chip[data-active="true"]:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-business-tertiary),var(--dsw-alias-state-business-primary) 6%)}}',
      '.dsh-um-chip:focus-visible,.dsh-um-edit:focus-visible,.dsh-um-btn:focus-visible,.dsh-um-close:focus-visible{outline:none;box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}',
      '.dsh-um-chip:disabled,.dsh-um-edit:disabled{opacity:.55;cursor:default}',
      '.dsh-um-glyph{display:inline-flex;align-items:center;justify-content:center;flex:none;width:14px;height:14px}',
      '.dsh-um-label-text{min-width:0;overflow:hidden;text-overflow:ellipsis}',
      '.dsh-um-edit{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:28px;padding:0;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}',
      '@media (hover:hover){.dsh-um-edit:hover:not(:disabled),.dsh-um-close:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}',
      '.dsh-um-error{max-width:180px;margin-left:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}',
      '@container (max-width:460px){.dsh-um-chip{padding:0 6px}.dsh-um-chip .dsh-um-label-text{display:none}.dsh-um-edit{width:22px}}',
      '.dsh-um-panel{position:fixed;z-index:1400;box-sizing:border-box;max-width:calc(100vw - 24px);padding:14px;border:0;border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-3));--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family);text-align:left}',
      '.dsh-um-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}',
      '.dsh-um-panel-title{font-size:14px;line-height:22px;font-weight:600;color:var(--dsw-alias-label-primary)}',
      '.dsh-um-close{display:inline-flex;align-items:center;justify-content:center;flex:none;width:26px;height:26px;padding:0;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font-size:20px;line-height:1;cursor:pointer}',
      '.dsh-um-panel-desc{margin:0 0 10px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.dsh-um-label{display:block;margin:0 0 4px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-weight:500}',
      '.dsh-um-textarea{box-sizing:border-box;display:block;width:100%;min-height:140px;max-height:42vh;resize:vertical;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);outline:none;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px}',
      '.dsh-um-textarea:focus{border-color:var(--dsw-alias-state-business-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-state-business-primary) 22%,transparent)}',
      '.dsh-um-textarea::placeholder{color:var(--dsw-alias-label-quaternary)}',
      '.dsh-um-textarea:disabled{opacity:.65;cursor:default}',
      '.dsh-um-panel-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px}',
      '.dsh-um-count{color:var(--dsw-alias-label-quaternary);font-size:11px;line-height:16px;white-space:nowrap}',
      '.dsh-um-count[data-saved="true"]{color:var(--dsw-alias-state-success-primary)}',
      '.dsh-um-actions{display:flex;align-items:center;gap:6px;margin-left:auto}',
      '.dsh-um-btn{height:28px;padding:0 10px;border:none;border-radius:var(--dsw-radius-sm);font:inherit;font-size:13px;line-height:20px;font-weight:500;white-space:nowrap;cursor:pointer}',
      '.dsh-um-btn:disabled{cursor:default}',
      '.dsh-um-btn-secondary{background:transparent;color:var(--dsw-alias-label-secondary)}',
      '.dsh-um-btn-secondary:disabled{color:var(--dsw-alias-label-quaternary)}',
      '@media (hover:hover){.dsh-um-btn-secondary:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}',
      '.dsh-um-btn-primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-on-color,var(--dsw-alias-label-primary-inverted))}',
      '.dsh-um-btn-primary:disabled{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-quaternary)}',
      '@media (hover:hover){.dsh-um-btn-primary:hover:not(:disabled){filter:brightness(1.08)}}',
      '.dsh-um-loading{padding:24px 0;color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:20px;text-align:center}',
      '.dsh-um-panel-error{margin:0 0 8px;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px;word-break:break-word}',
      '.dsh-um-hint{margin:6px 0 0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}',
    ].join('');

    function ClockIcon() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, h('circle', { cx: 8, cy: 8, r: 6.25 }), h('path', { d: 'M8 4.5V8l2.35 1.45' }));
    }

    function EditIcon() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, h('path', { d: 'M3.1 12.9l.7-2.8L10.5 3.4a1.2 1.2 0 0 1 1.7 0l.4.4a1.2 1.2 0 0 1 0 1.7l-6.7 6.7-2.8.7z' }), h('path', { d: 'M9.7 4.2l2.1 2.1' }));
    }

    function PromptEditor({ anchorRef, onClose, loadPrompt, savePrompt, t }) {
      const [status, setStatus] = useState('loading');
      const [prompt, setPrompt] = useState('');
      const [savedPrompt, setSavedPrompt] = useState('');
      const [writable, setWritable] = useState(true);
      const [error, setError] = useState(null);
      const [saved, setSaved] = useState(false);
      const [position, setPosition] = useState({ left: -9999, top: -9999, width: 380 });
      const panelRef = useRef(null);
      const textareaRef = useRef(null);
      const aliveRef = useRef(true);
      const inputId = useId();

      useEffect(() => {
        aliveRef.current = true;
        return () => { aliveRef.current = false; };
      }, []);

      const applyLoad = useCallback((res) => {
        if (!res || !res.ok) {
          setStatus('error');
          setError((res && res.error) || t('panel.loadError'));
          return;
        }
        const value = typeof res.prompt === 'string' ? res.prompt : t('defaultPrompt');
        setPrompt(value);
        setSavedPrompt(value);
        setWritable(res.writable !== false);
        setStatus('ready');
        setError(null);
        setSaved(false);
      }, [t]);

      const load = useCallback(() => {
        setStatus('loading');
        setError(null);
        setSaved(false);
        Promise.resolve().then(() => loadPrompt()).then((res) => {
          if (aliveRef.current) applyLoad(res);
        }, (reason) => {
          if (!aliveRef.current) return;
          setStatus('error');
          setError(reason instanceof Error ? reason.message : String(reason));
        });
      }, [applyLoad, loadPrompt]);

      useEffect(() => { load(); }, [load]);

      useEffect(() => {
        if (status !== 'ready' || !textareaRef.current) return;
        const node = textareaRef.current;
        const end = node.value.length;
        try { node.focus({ preventScroll: true }); node.setSelectionRange(end, end); } catch (_) {}
      }, [status]);

      const updatePosition = useCallback(() => {
        const anchor = anchorRef.current;
        if (!anchor || typeof window === 'undefined') return;
        const rect = anchor.getBoundingClientRect();
        const width = Math.min(380, Math.max(240, window.innerWidth - 24));
        const panel = panelRef.current;
        const height = panel ? panel.offsetHeight : 320;
        const left = Math.min(Math.max(12, rect.right - width), Math.max(12, window.innerWidth - width - 12));
        let top = rect.top - height - 8;
        if (top < 12) top = rect.bottom + 8;
        if (top + height > window.innerHeight - 12) top = Math.max(12, window.innerHeight - height - 12);
        setPosition((before) => {
          if (before.left === left && before.top === top && before.width === width) return before;
          return { left, top, width };
        });
      }, [anchorRef]);

      useLayoutEffect(() => { updatePosition(); }, [status, saved, error, updatePosition]);

      useEffect(() => {
        const onReposition = () => { updatePosition(); };
        window.addEventListener('resize', onReposition);
        window.addEventListener('scroll', onReposition, true);
        return () => {
          window.removeEventListener('resize', onReposition);
          window.removeEventListener('scroll', onReposition, true);
        };
      }, [updatePosition]);

      useEffect(() => {
        const onPointerDown = (event) => {
          const target = event.target;
          if (panelRef.current && panelRef.current.contains(target)) return;
          if (anchorRef.current && anchorRef.current.contains(target)) return;
          onClose();
        };
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          onClose();
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown, true);
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true);
          document.removeEventListener('keydown', onKeyDown, true);
        };
      }, [anchorRef, onClose]);

      const onSave = () => {
        if (status !== 'ready' || !writable || prompt === savedPrompt) return;
        setStatus('saving');
        setError(null);
        setSaved(false);
        Promise.resolve().then(() => savePrompt(prompt)).then((res) => {
          if (!aliveRef.current) return;
          if (!res || !res.ok) {
            setStatus('ready');
            setError((res && res.error) || t('panel.saveError'));
            return;
          }
          const value = typeof res.prompt === 'string' ? res.prompt : prompt;
          setPrompt(value);
          setSavedPrompt(value);
          setStatus('ready');
          setSaved(true);
          setError(null);
        }, (reason) => {
          if (!aliveRef.current) return;
          setStatus('ready');
          setError(reason instanceof Error ? reason.message : String(reason));
        });
      };

      const close = h('button', {
        type: 'button', className: 'dsh-um-close', 'aria-label': t('panel.close'), title: t('panel.close'), onClick: onClose,
      }, h('span', { 'aria-hidden': true }, '×'));

      let body;
      if (status === 'loading') {
        body = h('div', { className: 'dsh-um-loading', role: 'status' }, t('panel.loading'));
      } else if (status === 'error') {
        body = h(React.Fragment, null,
          h('div', { className: 'dsh-um-panel-error', role: 'alert' }, error || t('panel.loadError')),
          h('div', { className: 'dsh-um-actions' },
            h('button', { type: 'button', className: 'dsh-um-btn dsh-um-btn-secondary', onClick: onClose }, t('panel.cancel')),
            h('button', { type: 'button', className: 'dsh-um-btn dsh-um-btn-primary', onClick: load }, t('panel.retry')),
          ),
        );
      } else {
        const saving = status === 'saving';
        body = h(React.Fragment, null,
          error !== null && h('div', { className: 'dsh-um-panel-error', role: 'alert' }, error),
          h('label', { className: 'dsh-um-label', htmlFor: inputId }, t('panel.promptLabel')),
          h('textarea', {
            id: inputId, ref: textareaRef, className: 'dsh-um-textarea', rows: 7,
            maxLength: MAX_PROMPT_LENGTH, value: prompt, disabled: saving || !writable,
            placeholder: t('panel.placeholder'),
            onChange: (event) => { setPrompt(event.target.value); setSaved(false); setError(null); },
          }),
          !writable && h('p', { className: 'dsh-um-hint' }, t('panel.readonly')),
          h('div', { className: 'dsh-um-panel-foot' },
            h('span', { className: 'dsh-um-count', 'data-saved': saved ? 'true' : undefined, 'aria-live': 'polite' },
              saved ? t('panel.saved') : prompt.length + ' / ' + MAX_PROMPT_LENGTH),
            h('div', { className: 'dsh-um-actions' },
              h('button', { type: 'button', className: 'dsh-um-btn dsh-um-btn-secondary', disabled: saving, onClick: onClose }, t('panel.cancel')),
              h('button', {
                type: 'button', className: 'dsh-um-btn dsh-um-btn-primary',
                disabled: saving || !writable || prompt === savedPrompt, onClick: onSave,
              }, saving ? t('panel.saving') : t('panel.save')),
            ),
          ),
        );
      }

      return createPortal(h(React.Fragment, null,
        h('style', null, STYLES),
        h('div', {
          ref: panelRef, className: 'dsh-um-panel', role: 'dialog', 'aria-modal': 'false', 'aria-label': t('panel.title'),
          style: { left: position.left + 'px', top: position.top + 'px', width: position.width + 'px' },
        },
        h('div', { className: 'dsh-um-panel-head' },
          h('div', { className: 'dsh-um-panel-title' }, t('panel.title')),
          close,
        ),
        h('p', { className: 'dsh-um-panel-desc' }, t('panel.desc')),
        body),
      ), document.body);
    }

    function UnattendedControl({ useProjection, t, toggle, loadPrompt, savePrompt }) {
      const permissions = useProjection('permissions');
      const mode = useProjection('unattendedMode');
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(null);
      const [editorOpen, setEditorOpen] = useState(false);
      const aliveRef = useRef(true);
      const editRef = useRef(null);
      const autoActive = permissions !== undefined && permissions !== null && permissions.currentValue === 'auto';
      const enabled = mode !== undefined && mode !== null && mode.enabled === true;

      useEffect(() => {
        aliveRef.current = true;
        return () => { aliveRef.current = false; };
      }, []);

      useEffect(() => {
        if (!autoActive) {
          setEditorOpen(false);
          setError(null);
        }
      }, [autoActive]);

      const closeEditor = useCallback(() => {
        setEditorOpen(false);
        requestAnimationFrame(() => { if (editRef.current) editRef.current.focus(); });
      }, []);

      if (!autoActive) return null;

      const onToggle = () => {
        if (busy) return;
        setBusy(true);
        setError(null);
        Promise.resolve().then(() => toggle(!enabled)).then((res) => {
          if (!aliveRef.current) return;
          setBusy(false);
          if (!res || !res.ok) setError((res && res.error) || t('error.generic'));
        }, (reason) => {
          if (!aliveRef.current) return;
          setBusy(false);
          setError(reason instanceof Error ? reason.message : String(reason));
        });
      };

      return h(React.Fragment, null,
        h('span', { className: 'dsh-um-wrap', 'data-dsh-unattended-mode': '' },
          h('style', null, STYLES),
          h('button', {
            type: 'button', className: 'dsh-um-chip', 'data-active': enabled ? 'true' : 'false',
            'aria-pressed': enabled, 'aria-label': t(enabled ? 'toggle.disable.aria' : 'toggle.enable.aria'),
            title: t(enabled ? 'toggle.disable.title' : 'toggle.enable.title'),
            disabled: busy, onClick: onToggle,
          },
          h('span', { className: 'dsh-um-glyph', 'aria-hidden': true }, h(ClockIcon)),
          h('span', { className: 'dsh-um-label-text' }, t('toggle.label'))),
          h('button', {
            type: 'button', ref: editRef, className: 'dsh-um-edit',
            'aria-label': t('edit.aria'), title: t('edit.title'),
            'aria-haspopup': 'dialog', 'aria-expanded': editorOpen,
            disabled: busy, onClick: () => { setEditorOpen((open) => !open); },
          }, h(EditIcon)),
          error !== null && h('span', { className: 'dsh-um-error', role: 'alert', title: error }, t('error.generic')),
        ),
        editorOpen && h(PromptEditor, {
          anchorRef: editRef, onClose: closeEditor, loadPrompt, savePrompt, t,
        }),
      );
    }

    async function executeCommand(ctx, sessionId, line) {
      try {
        const result = await ctx.remote.commands.execute(sessionId, line, []);
        if (!result.ok) return { ok: false, error: result.error.message || result.error.code || 'command failed' };
        if (!result.value) return { ok: false, error: 'The unattended-mode command is unavailable.' };
        if (result.value.result.kind !== 'success') {
          return { ok: false, error: result.value.result.text || 'command failed' };
        }
        return { ok: true, text: result.value.result.text };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    }

    async function loadPrompt(ctx) {
      try {
        const result = await ctx.remote.settings.describe();
        if (!result.ok) return { ok: false, error: result.error.message || result.error.code || 'settings description failed' };
        const namespace = result.value.namespaces.find((entry) => entry.ns === SETTINGS_NS);
        if (!namespace) return { ok: false, error: 'Settings namespace "' + SETTINGS_NS + '" is unavailable.' };
        const value = namespace.value && typeof namespace.value === 'object' ? namespace.value.prompt : undefined;
        return { ok: true, prompt: typeof value === 'string' ? value : null, writable: result.value.writable };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    }

    async function savePrompt(ctx, prompt) {
      try {
        const described = await ctx.remote.settings.describe();
        if (!described.ok) return { ok: false, error: described.error.message || described.error.code || 'settings description failed' };
        const namespace = described.value.namespaces.find((entry) => entry.ns === SETTINGS_NS);
        if (!namespace) return { ok: false, error: 'Settings namespace "' + SETTINGS_NS + '" is unavailable.' };
        if (!described.value.writable) return { ok: false, error: 'Settings are read-only.' };
        const result = await ctx.remote.settings.mutate(
          SETTINGS_NS,
          [{ op: 'set', path: ['prompt'], value: prompt }],
          namespace.revision,
        );
        if (!result.ok) return { ok: false, error: result.error.message || result.error.code || 'settings update failed' };
        const value = result.value && result.value.value && typeof result.value.value === 'object'
          ? result.value.value.prompt : undefined;
        return { ok: true, prompt: typeof value === 'string' ? value : prompt };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.commands', 'remote.settings'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-unattended-mode: dictionaries');
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'dsh-unattended-mode',
          order: 20,
          locale: NS,
          inject: (sessionId) => ({
            toggle: (enabled) => executeCommand(ctx, sessionId, '/unattended-mode ' + (enabled ? 'on' : 'off')),
            loadPrompt: () => loadPrompt(ctx),
            savePrompt: (prompt) => savePrompt(ctx, prompt),
          }),
        }, UnattendedControl));
      },
    };
  },
});
